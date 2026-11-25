import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { tx, one, q, maybeOne, Db } from "../db";
import type { Actor } from "../auth";
import { AppError, conflict, forbidden, invalid, notFound, parse } from "../errors";
import {
  applyReviewImpact,
  assertAssignable,
  assertWritable,
  captureSnapshot,
  checkVersion,
  diff,
  engineerIds,
  evaluateReadiness,
  invalidateSnapshot,
  lockMilestone,
  lockProject,
  lockTask,
  logActivity,
  nextPosition,
  notify,
  ownerIds,
  recomputeMilestone,
  taskEngineers,
  type TaskRow,
} from "../core";
import {
  bulkTasksSchema,
  reorderSchema,
  stageChangeSchema,
  taskAttachProjectSchema,
  taskCreateSchema,
  taskMoveSchema,
  taskUpdateSchema,
} from "../../shared/validation";
import { REVIEWED_STAGES, STAGE_LABELS, TRANSITIONS, type Stage } from "../../shared/constants";
import { listTasks } from "../readmodels";
import { postCommentTx } from "./comments";

export async function getTaskItem(db: Db, actor: Actor, id: string) {
  const r = await listTasks(db, actor, { ids: id, archived: "include", limit: "1" });
  if (!r.items[0]) throw notFound("Task");
  return r.items[0];
}

/** Replace collaborator set. Never includes the primary assignee. */
async function syncCollaborators(
  c: PoolClient,
  actor: Actor,
  taskId: string,
  assigneeId: string | null | undefined,
  ids: string[] | undefined,
  scope: { projectId?: string | null },
) {
  if (ids === undefined) return;
  const unique = [...new Set(ids.filter((id) => id && id !== assigneeId))];
  for (const mid of unique) {
    await assertAssignable(c, actor.workspaceId, mid, scope.projectId ? { projectId: scope.projectId } : {});
  }
  await c.query(`delete from task_collaborators where task_id=$1`, [taskId]);
  for (const mid of unique) {
    await c.query(`insert into task_collaborators (task_id, member_id) values ($1,$2) on conflict do nothing`, [
      taskId,
      mid,
    ]);
  }
  // Keep assignee out if they were previously a collaborator.
  if (assigneeId) {
    await c.query(`delete from task_collaborators where task_id=$1 and member_id=$2`, [taskId, assigneeId]);
  }
}

async function assertParentTask(c: PoolClient, actor: Actor, parentId: string | null | undefined, childProjectId: string | null, childSprintId: string | null) {
  if (!parentId) return;
  const parent = await maybeOne(
    c,
    `select id, project_id, sprint_id, deleted_at from tasks where id=$1 and workspace_id=$2`,
    [parentId, actor.workspaceId],
  );
  if (!parent || parent.deleted_at) throw invalid("Parent task was not found.", { fields: { parent_task_id: "Unknown" } });
  if (childProjectId && parent.project_id && parent.project_id !== childProjectId) {
    throw invalid("Parent task must be in the same project.", { fields: { parent_task_id: "Different project" } });
  }
  if (!childProjectId && childSprintId && parent.sprint_id && parent.sprint_id !== childSprintId) {
    throw invalid("Parent task must be in the same sprint.", { fields: { parent_task_id: "Different sprint" } });
  }
}

async function ensureMilestone(c: PoolClient, actor: Actor, projectId: string, milestoneId?: string | null) {
  if (milestoneId) {
    const ms = await lockMilestone(c, actor, milestoneId);
    if (ms.project_id !== projectId) {
      throw invalid("That milestone does not belong to the selected project.", { fields: { milestone_id: "Milestone is not in this project" } });
    }
    return ms;
  }
  const existing = await maybeOne(
    c,
    `select * from milestones where project_id=$1 and workspace_id=$2 and deleted_at is null order by position, created_at limit 1 for update`,
    [projectId, actor.workspaceId],
  );
  if (existing) return existing;
  return one(
    c,
    `insert into milestones (workspace_id, project_id, title, position, created_by)
     values ($1,$2,'General',0,$3) returning *`,
    [actor.workspaceId, projectId, actor.id],
  );
}

// ------------------------------------------------------------------ create
export async function createTaskTx(c: PoolClient, actor: Actor, d: ReturnType<typeof taskCreateSchema.parse>, opts: { sample?: boolean; at?: Date } = {}) {
  const { requireProjectMember, assertProjectSprintOpen, requireSprintMember, assertSprintOpen } = await import("../authz");

  let project: any = null;
  let ms: any = null;
  let sprintId: string | null = null;
  let seq: number;
  let key: string;
  let pos: number;

  if (d.project_id) {
    project = await lockProject(c, actor, d.project_id);
    await requireProjectMember(c, actor, project.id);
    await assertProjectSprintOpen(c, project.id);
    ms = await ensureMilestone(c, actor, project.id, d.milestone_id);
    sprintId = project.sprint_id as string;
    await assertAssignable(c, actor.workspaceId, d.assignee_id, { projectId: project.id });
    await assertParentTask(c, actor, d.parent_task_id, project.id, sprintId);
    const counter = await one(c, `update projects set task_counter = task_counter + 1 where id=$1 returning task_counter`, [project.id]);
    seq = counter.task_counter as number;
    key = `${project.key_prefix}-${String(seq).padStart(3, "0")}`;
    pos = await nextPosition(c, "tasks", "milestone_id", ms.id);
  } else {
    if (!d.sprint_id) throw invalid("Choose a project or a sprint.", { fields: { sprint_id: "Required" } });
    sprintId = d.sprint_id;
    await requireSprintMember(c, actor, sprintId);
    await assertSprintOpen(c, sprintId);
    await assertAssignable(c, actor.workspaceId, d.assignee_id, {});
    await assertParentTask(c, actor, d.parent_task_id, null, sprintId);
    const counter = await one(
      c,
      `update sprints set task_counter = task_counter + 1 where id=$1 and workspace_id=$2 returning task_counter, key_prefix`,
      [sprintId, actor.workspaceId],
    );
    seq = counter.task_counter as number;
    key = `${counter.key_prefix || "SP"}-${String(seq).padStart(3, "0")}`;
    const maxPos = await one(
      c,
      `select coalesce(max(position), -1) + 1 as n from tasks where sprint_id=$1 and project_id is null and deleted_at is null`,
      [sprintId],
    );
    pos = maxPos.n as number;
  }

  const t = await one(
    c,
    `insert into tasks (workspace_id, project_id, milestone_id, sprint_id, seq, key, title, description, expected_result, classification, assignee_id, assigned_by, priority, due_date, stage, position, details, is_sample, created_by, estimate_minutes, parent_task_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'todo',$15,$16,$17,$18,$19,$20) returning *`,
    [
      actor.workspaceId,
      project?.id ?? null,
      ms?.id ?? null,
      sprintId,
      seq,
      key,
      d.title,
      d.description ?? "",
      d.expected_result ?? "",
      d.classification ?? null,
      d.assignee_id ?? null,
      d.assignee_id ? actor.id : null,
      d.priority ?? 3,
      d.due_date ?? null,
      pos,
      JSON.stringify(d.details ?? {}),
      !!opts.sample,
      actor.id,
      d.estimate_minutes ?? null,
      d.parent_task_id ?? null,
    ],
  );
  if (t.assignee_id) {
    await c.query(`insert into task_assignees (task_id, member_id) values ($1,$2) on conflict do nothing`, [t.id, t.assignee_id]);
  }
  await syncCollaborators(c, actor, t.id, t.assignee_id, d.collaborator_ids, { projectId: project?.id });
  let cpos = 0;
  if (d.use_expected_as_check && d.expected_result) {
    await c.query(`insert into checks (workspace_id, task_id, condition, position) values ($1,$2,$3,$4)`, [actor.workspaceId, t.id, d.expected_result, cpos++]);
  }
  for (const cond of d.conditions ?? []) {
    await c.query(`insert into checks (workspace_id, task_id, condition, position) values ($1,$2,$3,$4)`, [actor.workspaceId, t.id, cond, cpos++]);
  }
  let spos = 0;
  for (const s of d.subtasks ?? []) {
    if (project) await assertAssignable(c, actor.workspaceId, s.assignee_id, { projectId: project.id });
    else await assertAssignable(c, actor.workspaceId, s.assignee_id, {});
    await c.query(`insert into subtasks (workspace_id, task_id, title, assignee_id, position) values ($1,$2,$3,$4,$5)`, [actor.workspaceId, t.id, s.title, s.assignee_id ?? d.assignee_id ?? null, spos++]);
  }
  for (const l of d.links ?? []) {
    await c.query(`insert into task_links (workspace_id, task_id, kind, label, url, created_by) values ($1,$2,$3,$4,$5,$6)`, [actor.workspaceId, t.id, l.kind ?? "review", l.label, l.url, actor.id]);
  }
  if (ms) await recomputeMilestone(c, actor.workspaceId, ms.id);
  await logActivity(c, actor, {
    action: "task.created",
    entityType: "task",
    entityId: t.id,
    projectId: project?.id ?? null,
    milestoneId: ms?.id ?? null,
    taskId: t.id,
    newValues: { key, title: t.title, stage: "todo", assignee_id: t.assignee_id, sprint_id: sprintId, standalone: !project },
  });
  if (t.assignee_id) {
    await notify(c, { workspaceId: actor.workspaceId, actorId: actor.id, recipients: [t.assignee_id], kind: "assigned", taskId: t.id, title: `${key} was assigned to you: ${t.title}`, dedupe: `assigned:${t.id}:${t.assignee_id}:1` });
  }
  return t as TaskRow;
}

export async function createTask(actor: Actor, input: unknown, opts: { sample?: boolean } = {}) {
  const d = parse(taskCreateSchema, input);
  const t = await tx((c) => createTaskTx(c, actor, d, opts));
  return t;
}

// ------------------------------------------------------------------ update
const MATERIAL_FIELDS = ["title", "description", "expected_result", "details", "tested_build"] as const;

export async function updateTaskTx(c: PoolClient, actor: Actor, id: string, d: ReturnType<typeof taskUpdateSchema.parse>) {
  let t = await lockTask(c, actor, id);
  assertWritable(t);
  checkVersion(t.version, d.expected_version, "task");
  if (d.assignee_id !== undefined) {
    await assertAssignable(c, actor.workspaceId, d.assignee_id, t.project_id ? { projectId: t.project_id } : {});
  }
  if (d.parent_task_id !== undefined) {
    await assertParentTask(c, actor, d.parent_task_id, t.project_id, t.sprint_id ?? null);
  }
  const { expected_version: _v, confirm_reopen, collaborator_ids, ...fields } = d;
  const df = diff(t, fields);
  const collabChanged = collaborator_ids !== undefined;
  if (!df.changed && !collabChanged) return t;
  // Planning fields: full project admin, or collaborating/owning dept admin for their own people.
  // Estimate is a planning hint anyone who can edit the task may set (Notion-style hours capsule).
  const planningKeys = ["assignee_id", "priority", "due_date", "planned_start_on", "estimate_minutes"] as const;
  if (planningKeys.some((k) => k in df.newValues) || collabChanged) {
    const isPrimaryAssignee = t.assignee_id === actor.id;
    // Assignee owns planning on their task (urgency, collaborators, due, estimate, reassignment).
    if (!isPrimaryAssignee) {
      if (t.project_id) {
        const { isProjectAdministrator, canManageDeptMemberTasks } = await import("../authz");
        if (!(await isProjectAdministrator(c, actor, t.project_id))) {
          const nextAssignee = "assignee_id" in df.newValues ? (fields.assignee_id as string | null) : (t.assignee_id as string | null);
          const currentOk = await canManageDeptMemberTasks(c, actor, t.project_id, t.assignee_id);
          const nextOk =
            !("assignee_id" in df.newValues) ||
            nextAssignee == null ||
            (await canManageDeptMemberTasks(c, actor, t.project_id, nextAssignee));
          const mayTouch = t.assignee_id ? currentOk : nextOk;
          if (!mayTouch || !nextOk) {
            throw forbidden(
              "Only the assignee — or a project / department administrator — can change assignee, urgency, collaborators, due date, or estimate.",
              "assignee_or_admin_only",
            );
          }
        }
      } else if (t.sprint_id) {
        const { requireSprintMember, isSprintAdmin } = await import("../authz");
        await requireSprintMember(c, actor, t.sprint_id);
        if (t.assignee_id && !(await isSprintAdmin(c, actor, t.sprint_id))) {
          throw forbidden("Only the assignee can change these fields.", "assignee_only");
        }
      }
    }
  }
  const material = MATERIAL_FIELDS.some((k) => k in df.newValues);
  // Explain-before-saving: reviewed work needs an explicit confirmation of the consequence.
  if (material && REVIEWED_STAGES.includes(t.stage as Stage) && !confirm_reopen) {
    throw new AppError(409, "reopen_confirmation_required", `Saving this change returns the task to In Progress and invalidates the current review (${STAGE_LABELS[t.stage as Stage]}).`, { stage: t.stage, fields: Object.keys(df.newValues) });
  }
  if (df.changed) {
    const dbVals: Record<string, any> = { ...fields };
    if (fields.details !== undefined) dbVals.details = JSON.stringify(fields.details);
    if (fields.notes_doc !== undefined) dbVals.notes_doc = JSON.stringify(fields.notes_doc);
    if ("assignee_id" in df.newValues) {
      dbVals.assigned_by = fields.assignee_id ? actor.id : null;
    }
    const keys = Object.keys(dbVals);
    t = (await one(c, `update tasks set ${keys.map((k, i) => `${k}=$${i + 2}`).join(",")}, version=version+1, updated_at=now() where id=$1 returning *, ${t.project_archived} as project_archived`, [id, ...Object.values(dbVals)])) as TaskRow;
    await logActivity(c, actor, { action: "task.updated", entityType: "task", entityId: id, projectId: t.project_id, milestoneId: t.milestone_id, taskId: id, oldValues: df.oldValues, newValues: df.newValues });
    if (material) {
      t = await applyReviewImpact(c, actor, t, { material: true, reason: `Task edited (${Object.keys(df.newValues).filter((k) => (MATERIAL_FIELDS as readonly string[]).includes(k)).join(", ")})`, confirm: confirm_reopen });
    }
    if ("assignee_id" in df.newValues && fields.assignee_id) {
      await notify(c, { workspaceId: actor.workspaceId, actorId: actor.id, recipients: [fields.assignee_id], kind: "assigned", taskId: id, title: `${t.key} was assigned to you: ${t.title}`, dedupe: `assigned:${id}:${fields.assignee_id}:${t.version}` });
    }
  }
  if (collabChanged) {
    const nextAssignee =
      "assignee_id" in df.newValues ? (fields.assignee_id as string | null) : (t.assignee_id as string | null);
    await syncCollaborators(c, actor, id, nextAssignee, collaborator_ids, { projectId: t.project_id });
    if (!df.changed) {
      t = (await one(
        c,
        `update tasks set version=version+1, updated_at=now() where id=$1 returning *, ${t.project_archived} as project_archived`,
        [id],
      )) as TaskRow;
      await logActivity(c, actor, {
        action: "task.updated",
        entityType: "task",
        entityId: id,
        projectId: t.project_id,
        milestoneId: t.milestone_id,
        taskId: id,
        newValues: { collaborator_ids },
      });
    }
  }
  return t;
}

export async function updateTask(actor: Actor, id: string, input: unknown) {
  const d = parse(taskUpdateSchema, input);
  return tx((c) => updateTaskTx(c, actor, id, d));
}

// ------------------------------------------------------------------ move / delete / duplicate
export async function moveTaskTx(c: PoolClient, actor: Actor, id: string, d: ReturnType<typeof taskMoveSchema.parse>) {
  let t = await lockTask(c, actor, id);
  assertWritable(t);
  checkVersion(t.version, d.expected_version, "task");
  if (t.milestone_id === d.milestone_id) return t;
  const target = await lockMilestone(c, actor, d.milestone_id);
  const sameProject = target.project_id === t.project_id;
  const reviewed = REVIEWED_STAGES.includes(t.stage as Stage);
  if (!sameProject && reviewed && !d.confirm_reopen)
    throw new AppError(409, "reopen_confirmation_required", "Moving this task to another project changes its review context. It will return to In Progress and the current review will be invalidated.", { stage: t.stage });
  const pos = await nextPosition(c, "tasks", "milestone_id", target.id);
  const oldMilestone = t.milestone_id;
  const oldProject = t.project_id;
  t = (await one(c, `update tasks set milestone_id=$2, project_id=$3, position=$4, version=version+1, updated_at=now() where id=$1 returning *, ${t.project_archived} as project_archived`, [id, target.id, target.project_id, pos])) as TaskRow;
  if (!sameProject) {
    t = await applyReviewImpact(c, actor, t, { integrity: true, reason: "Moved to another project", confirm: d.confirm_reopen });
  }
  if (oldMilestone) await recomputeMilestone(c, actor.workspaceId, oldMilestone);
  await recomputeMilestone(c, actor.workspaceId, target.id);
  await logActivity(c, actor, { action: "task.moved", entityType: "task", entityId: id, projectId: target.project_id, milestoneId: target.id, taskId: id, oldValues: { milestone_id: oldMilestone, project_id: oldProject }, newValues: { milestone_id: target.id, project_id: target.project_id } });
  return t;
}

export async function moveTask(actor: Actor, id: string, input: unknown) {
  const d = parse(taskMoveSchema, input);
  return tx((c) => moveTaskTx(c, actor, id, d));
}

export async function deleteTaskTx(c: PoolClient, actor: Actor, id: string, confirm?: boolean) {
  const t = await lockTask(c, actor, id);
  assertWritable(t);
  const subs = await one(c, `select count(*)::int as n from subtasks where task_id=$1 and deleted_at is null`, [id]);
  if (subs.n && !confirm)
    throw conflict(`Deleting ${t.key} also deletes its ${subs.n} subtask(s). You can restore it from Deleted items.`, "confirmation_required", { impact: { subtasks: subs.n } });
  const batch = crypto.randomUUID();
  await c.query(`update subtasks set deleted_at=now(), deleted_by=$2, delete_batch=$3 where task_id=$1 and deleted_at is null`, [id, actor.id, batch]);
  await c.query(`update tasks set deleted_at=now(), deleted_by=$2, delete_batch=$3, version=version+1 where id=$1`, [id, actor.id, batch]);
  await invalidateSnapshot(c, id, "Task deleted");
  if (t.milestone_id) await recomputeMilestone(c, actor.workspaceId, t.milestone_id);
  await logActivity(c, actor, { action: "task.deleted", entityType: "task", entityId: id, projectId: t.project_id, milestoneId: t.milestone_id, taskId: id, oldValues: { key: t.key, title: t.title, stage: t.stage } });
}

export async function deleteTask(actor: Actor, id: string, confirm?: boolean) {
  return tx(async (c) => {
    await deleteTaskTx(c, actor, id, confirm);
    return { ok: true };
  });
}

/** A copy starts in To Do, with no approval, review snapshot, comments or read receipts. */
export async function duplicateTask(actor: Actor, id: string) {
  return tx(async (c) => {
    const t = await lockTask(c, actor, id);
    assertWritable(t);
    const subs = await q(c, `select title, assignee_id from subtasks where task_id=$1 and deleted_at is null order by position`, [id]);
    const checks = await q(c, `select condition from checks where task_id=$1 and deleted_at is null order by position`, [id]);
    const links = await q(c, `select kind, label, url from task_links where task_id=$1 and deleted_at is null`, [id]);
    const copy = await createTaskTx(
      c,
      actor,
      {
        project_id: t.project_id ?? undefined,
        milestone_id: t.milestone_id ?? undefined,
        sprint_id: t.project_id ? undefined : (t.sprint_id ?? undefined),
        title: `${t.title} (copy)`.slice(0, 160),
        description: t.description,
        expected_result: t.expected_result,
        classification: t.classification as any,
        assignee_id: t.assignee_id,
        priority: t.priority as any,
        due_date: t.due_date,
        estimate_minutes: t.estimate_minutes ?? undefined,
        parent_task_id: t.parent_task_id ?? undefined,
        conditions: checks.map((x) => x.condition),
        subtasks: subs.map((s) => ({ title: s.title, assignee_id: s.assignee_id })),
        links: links as any,
        details: t.details as any,
      },
    );
    await logActivity(c, actor, { action: "task.duplicated", entityType: "task", entityId: copy.id, projectId: copy.project_id, milestoneId: copy.milestone_id, taskId: copy.id, note: `Duplicated from ${t.key}` });
    return copy;
  });
}

export async function reorderTasks(actor: Actor, milestoneId: string, input: unknown) {
  const { ids } = parse(reorderSchema, input);
  return tx(async (c) => {
    await lockMilestone(c, actor, milestoneId);
    const have = (await q(c, `select id from tasks where milestone_id=$1 and deleted_at is null`, [milestoneId])).map((r) => r.id as string);
    if (!ids.every((i) => have.includes(i))) throw invalid("The task list is out of date. Reload and try again.");
    // Only the listed tasks change relative order; they keep the earliest positions they occupied.
    const slots = (await q(c, `select position from tasks where id = any($1::uuid[]) order by position`, [ids])).map((r) => r.position as number);
    for (let i = 0; i < ids.length; i++) await c.query(`update tasks set position=$2 where id=$1`, [ids[i], slots[i]]);
    return { ok: true };
  });
}

// ------------------------------------------------------------------ bulk (atomic)
export async function bulkTasks(actor: Actor, input: unknown) {
  const d = parse(bulkTasksSchema, input);
  return tx(async (c) => {
    // One invalid or stale item throws, rolling back the whole batch.
    if (d.action === "assign" && d.assignee_id === undefined) throw invalid("Choose an assignee (or unassigned).");
    if (d.action === "priority" && !d.priority) throw invalid("Choose a priority.");
    if (d.action === "move" && !d.milestone_id) throw invalid("Choose a destination milestone.");
    const seen = new Set<string>();
    for (const it of d.items) {
      if (seen.has(it.id)) throw invalid("The same task appears twice in the batch.");
      seen.add(it.id);
    }
    const results: string[] = [];
    for (const it of d.items) {
      if (d.action === "assign") await updateTaskTx(c, actor, it.id, { expected_version: it.expected_version, assignee_id: d.assignee_id ?? null });
      else if (d.action === "priority") await updateTaskTx(c, actor, it.id, { expected_version: it.expected_version, priority: d.priority });
      else if (d.action === "move") await moveTaskTx(c, actor, it.id, { expected_version: it.expected_version, milestone_id: d.milestone_id!, confirm_reopen: d.confirm_reopen });
      else {
        const t = await lockTask(c, actor, it.id);
        checkVersion(t.version, it.expected_version, "task");
        await deleteTaskTx(c, actor, it.id, d.confirm_reopen);
      }
      results.push(it.id);
    }
    return { ok: true, count: results.length };
  });
}

// ------------------------------------------------------------------ Stage changes (the one shared service)
export async function changeStage(actor: Actor, id: string, input: unknown) {
  const d = parse(stageChangeSchema, input);
  return tx(async (c) => {
    const {
      assertProjectSprintOpen,
      assertSprintOpen,
      isProjectAdministrator,
      isProjectMember,
      isSprintAdmin,
      requireSprintMember,
    } = await import("../authz");
    const t = await lockTask(c, actor, id);
    assertWritable(t);
    checkVersion(t.version, d.expected_version, "task");
    const standalone = !t.project_id;
    if (standalone) {
      if (!t.sprint_id) throw invalid("This task is missing a sprint.");
      await requireSprintMember(c, actor, t.sprint_id);
      await assertSprintOpen(c, t.sprint_id);
    } else {
      await assertProjectSprintOpen(c, t.project_id!);
      if (!(await isProjectMember(c, actor, t.project_id!))) throw forbidden("You do not have access to this project.", "project_forbidden");
    }

    const from = t.stage as Stage;
    const to = d.to;
    if (from === to) throw invalid(`The task is already ${STAGE_LABELS[to]}.`, undefined, "no_change");
    // Prefer explicit workflow edges; fall back to simplified board moves (Todo / In progress / Completed).
    let rule = TRANSITIONS[from]?.[to];
    if (!rule && (to === "todo" || to === "in_progress" || to === "successfully_done")) {
      rule = { adminOnly: false, reopen: from === "successfully_done" };
    }
    if (!rule) throw invalid(`${STAGE_LABELS[from]} cannot move directly to ${STAGE_LABELS[to]}.`, { from, to }, "invalid_transition");

    const isAdmin = standalone
      ? await isSprintAdmin(c, actor, t.sprint_id!)
      : await isProjectAdministrator(c, actor, t.project_id!);
    const isPrimaryAssignee = t.assignee_id === actor.id;
    const coAssignee = !isPrimaryAssignee
      ? await maybeOne(c, `select 1 as ok from task_assignees where task_id=$1 and member_id=$2 limit 1`, [id, actor.id])
      : null;
    const isAssignee = isPrimaryAssignee || !!coAssignee;
    // Collaborators help finish work but cannot change status — only an assignee can.
    if (t.assignee_id) {
      if (!isAssignee) {
        throw forbidden("Only the assignee can change the status of this task.", "assignee_only_status");
      }
    } else if (!isAdmin) {
      throw forbidden(
        standalone
          ? "Assign someone first, or ask a sprint administrator to change status."
          : "Assign someone first, or ask a project administrator to change status.",
        "assignee_required_for_status",
      );
    }

    // Completing from the simplified board (todo / in_progress → done) is allowed for assignee.
    // Review-pipeline completion still blocks self-approval.
    if (to === "successfully_done") {
      const fromReview = from === "ready_for_review" || from === "in_review";
      if (fromReview && isAssignee)
        throw forbidden("You cannot approve work you performed or were assigned.", "self_approval");
      const unfinished = await one(
        c,
        `select count(*)::int as n from subtasks where task_id=$1 and deleted_at is null and status <> 'done'`,
        [id],
      );
      if (unfinished.n > 0) throw invalid("Complete or remove unfinished subtasks before marking Successfully Done.");
      const openChildren = await one(
        c,
        `select count(*)::int as n from tasks where parent_task_id=$1 and deleted_at is null and stage <> 'successfully_done'`,
        [id],
      );
      if (openChildren.n > 0) throw invalid("Complete or remove unfinished sub-tasks before marking Successfully Done.");
    }

    // Review-pipeline stages still require an administrator even when the actor is the assignee.
    if (rule.adminOnly && !isAdmin)
      throw forbidden(
        standalone
          ? `Only a sprint administrator can move work to ${STAGE_LABELS[to]}.`
          : `Only a project administrator can move work to ${STAGE_LABELS[to]}.`,
        standalone ? "sprint_admin_only" : "project_admin_only",
        { to },
      );
    if (rule.reopen && !d.note?.trim()) throw invalid("A reopening reason is required.");

    // Mutations only in Current sprints for execution transitions
    const sprint = standalone
      ? await one(c, `select status from sprints where id=$1`, [t.sprint_id])
      : await one(c, `select s.status from projects p join sprints s on s.id=p.sprint_id where p.id=$1`, [t.project_id]);
    if (sprint.status !== "current" && ["in_progress", "ready_for_review", "in_review", "needs_changes", "successfully_done"].includes(to)) {
      if (!(from === "todo" && to === "in_progress" && sprint.status === "planning")) {
        // Allow planning prep assignment but block review completion outside Current
        if (["ready_for_review", "in_review", "needs_changes", "successfully_done"].includes(to))
          throw invalid("Review transitions are only allowed in Current sprints.");
      }
    }

    const project = standalone
      ? null
      : await one(c, `select id, status, context_revision, sprint_id from projects where id=$1`, [t.project_id]);
    const contextRevision = project?.context_revision ?? 0;
    let sets = "stage=$2";
    const log: Record<string, any> = {};
    const notifyLater: Array<() => Promise<void>> = [];

    if (to === "in_progress" && !t.work_started_at) {
      sets += ", work_started_at=coalesce(work_started_at, now())";
    }

    if (to === "ready_for_review") {
      const r = await evaluateReadiness(c, t);
      if (!r.ready) throw new AppError(422, "not_ready_for_review", "This task is not ready for review yet.", { issues: r.issues });
      const snap = await captureSnapshot(c, actor, t, contextRevision);
      // Re-submit after Needs Changes: clear prior return marker and start a fresh ready cycle.
      sets += ", ready_at=now(), ready_by=$3, returned_at=null";
      log.snapshot_seq = snap.seq;
      if (from === "needs_changes") log.resubmitted_after_changes = true;
      const recipients = standalone
        ? (await q(c, `select member_id from sprint_admins where sprint_id=$1`, [t.sprint_id])).map((o) => o.member_id as string)
        : (await q(c, `select member_id from project_members where project_id=$1 and role='owner'`, [t.project_id])).map(
            (o) => o.member_id as string,
          );
      notifyLater.push(async () =>
        notify(c, {
          workspaceId: t.workspace_id,
          actorId: actor.id,
          recipients,
          kind: "ready_for_review",
          taskId: id,
          title: `${t.key} is ready for review: ${t.title}`,
          dedupe: `ready:${id}:${snap.seq}`,
        }),
      );
    } else if (to === "successfully_done") {
      // Simplified board / checklist complete (To-do or In Progress → Done) skips the review snapshot.
      const boardComplete = from === "todo" || from === "in_progress";
      if (boardComplete) {
        sets += ", approved_at=now(), approved_by=$3, reviewer_id=$3";
        notifyLater.push(async () =>
          notify(c, {
            workspaceId: t.workspace_id,
            actorId: actor.id,
            recipients: await taskEngineers(c, t as any),
            kind: "successfully_done",
            taskId: id,
            title: `${t.key} was marked Successfully Done`,
            dedupe: `done:${id}:board:${t.version}`,
          }),
        );
      } else {
        const snap = await maybeOne(c, `select * from review_snapshots where task_id=$1 and valid and decision is null order by seq desc limit 1`, [id]);
        if (!snap || snap.content_revision !== t.content_revision || snap.review_version !== t.review_version)
          throw conflict("The work changed after it was submitted. Review the latest version before approving.", "stale_review");
        if (d.expected_review_version !== undefined && d.expected_review_version !== t.review_version)
          throw conflict("The work changed while you were reviewing it. Reload and review the latest version.", "stale_review");
        const r = await evaluateReadiness(c, t);
        if (!r.ready) throw new AppError(409, "stale_review", "The task no longer meets the review requirements.", { issues: r.issues });
        sets += ", approved_at=now(), approved_by=$3, reviewer_id=$3";
        await c.query(`update review_snapshots set decision='approved', decided_by=$2, decided_at=now() where id=$1`, [snap.id, actor.id]);
        log.snapshot_seq = snap.seq;
        notifyLater.push(async () =>
          notify(c, {
            workspaceId: t.workspace_id,
            actorId: actor.id,
            recipients: await taskEngineers(c, t as any),
            kind: "successfully_done",
            taskId: id,
            title: `${t.key} was marked Successfully Done`,
            dedupe: `done:${id}:${snap.seq}`,
          }),
        );
      }
    } else if (to === "needs_changes") {
      if (from === "successfully_done") {
        await invalidateSnapshot(c, id, "Administrator reopened completed work");
        sets += ", approved_at=null, approved_by=null, reviewer_id=null";
      } else {
        await c.query(
          `update review_snapshots set decision='needs_changes', decided_by=$2, decided_at=now()
            where id=(select id from review_snapshots where task_id=$1 and valid and decision is null order by seq desc limit 1)`,
          [id, actor.id],
        );
      }
      sets += ", returned_at=now()";
      const seqRow = await maybeOne(c, `select coalesce(max(seq),0) as s from review_snapshots where task_id=$1`, [id]);
      notifyLater.push(async () =>
        notify(c, {
          workspaceId: t.workspace_id,
          actorId: actor.id,
          recipients: await taskEngineers(c, t as any),
          kind: "needs_changes",
          taskId: id,
          title: `${t.key} needs changes`,
          dedupe: `returned:${id}:${seqRow?.s}:${t.version}`,
        }),
      );
    } else if (to === "in_progress") {
      if (from === "ready_for_review" || from === "in_review") {
        await invalidateSnapshot(c, id, "Returned to In Progress");
        sets += ", ready_at=null, ready_by=null, reviewer_id=null";
      }
      if (from === "successfully_done") {
        await invalidateSnapshot(c, id, d.note || "Reopened");
        sets += ", approved_at=null, approved_by=null, reviewer_id=null";
      }
      if (project?.status === "planned") {
        await c.query(`update projects set status='active', version=version+1 where id=$1`, [project.id]);
        log.project_activated = true;
      }
    } else if (to === "in_review") {
      sets += ", reviewer_id=$3";
    }

    const row = (await one(
      c,
      `update tasks set ${sets}, version=version+1, updated_at=now() where id=$1 and $3::uuid is not null returning *`,
      [id, to, actor.id],
    )) as TaskRow;
    await c.query(
      `insert into task_status_history (workspace_id, task_id, from_status, to_status, actor_id, note) values ($1,$2,$3,$4,$5,$6)`,
      [actor.workspaceId, id, from, to, actor.id, d.note ?? null],
    );
    if (t.milestone_id) await recomputeMilestone(c, t.workspace_id, t.milestone_id);
    await logActivity(c, actor, {
      action: "task.stage_changed",
      entityType: "task",
      entityId: id,
      projectId: t.project_id,
      milestoneId: t.milestone_id,
      taskId: id,
      oldValues: { stage: from },
      newValues: { stage: to, ...log },
    });
    for (const n of notifyLater) await n();
    if (d.note && (to === "needs_changes" || to === "successfully_done" || to === "in_review" || rule.reopen)) {
      await postCommentTx(c, actor, { ...t, ...row, project_archived: false } as TaskRow, { body: d.note });
    }
    return row;
  });
}

/** Attach a standalone sprint task to a project in the same sprint. */
export async function attachTaskToProject(actor: Actor, id: string, input: unknown) {
  const d = parse(taskAttachProjectSchema, input);
  return tx(async (c) => {
    const { requireProjectMember, assertProjectSprintOpen } = await import("../authz");
    let t = await lockTask(c, actor, id);
    assertWritable(t);
    checkVersion(t.version, d.expected_version, "task");
    if (t.project_id) throw conflict("This task already belongs to a project.", "already_attached");
    if (!t.sprint_id) throw invalid("Only sprint tasks can be attached this way.");
    const project = await lockProject(c, actor, d.project_id);
    if (project.sprint_id !== t.sprint_id) {
      throw invalid("Choose a project in the same sprint.", { fields: { project_id: "Different sprint" } });
    }
    await requireProjectMember(c, actor, project.id);
    await assertProjectSprintOpen(c, project.id);
    const ms = await ensureMilestone(c, actor, project.id, d.milestone_id);
    const pos = await nextPosition(c, "tasks", "milestone_id", ms.id);
    t = (await one(
      c,
      `update tasks
          set project_id=$2, milestone_id=$3, position=$4, version=version+1, updated_at=now()
        where id=$1
        returning *, false as project_archived, false as sprint_closed`,
      [id, project.id, ms.id, pos],
    )) as TaskRow;
    await recomputeMilestone(c, actor.workspaceId, ms.id);
    await logActivity(c, actor, {
      action: "task.attached_project",
      entityType: "task",
      entityId: id,
      projectId: project.id,
      milestoneId: ms.id,
      taskId: id,
      newValues: { project_id: project.id, milestone_id: ms.id },
    });
    return t;
  });
}

/** Suggest projects (and matching tasks) when creating from a sprint board. */
export async function suggestProjectsForTask(db: Db, actor: Actor, opts: { q?: string; sprint_id?: string }) {
  const qText = (opts.q ?? "").trim().slice(0, 100);
  if (!qText || qText.length < 2) return { projects: [] as any[], tasks: [] as any[] };
  const { visibleProjectsSql, visibleSprintsSql } = await import("../authz");
  const like = `%${qText.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const params: unknown[] = [actor.workspaceId, like];
  let sprintFilter = "";
  if (opts.sprint_id) {
    params.push(opts.sprint_id);
    sprintFilter = ` and p.sprint_id = $${params.length}`;
  }
  const vis = visibleProjectsSql(actor, params.length + 1);
  params.push(...vis.params);
  const projects = await q(
    db,
    `select p.id, p.name, p.key_prefix, p.sprint_id,
            (select s.name from sprints s where s.id = p.sprint_id) as sprint_name,
            (select m.id from milestones m where m.project_id = p.id and m.deleted_at is null order by m.position, m.created_at limit 1) as default_milestone_id
       from projects p
      where p.workspace_id = $1 and p.deleted_at is null and p.archived_at is null
        and p.name ilike $2${sprintFilter}
        and (${vis.sql})
      order by p.name
      limit 8`,
    params,
  );

  const taskParams: unknown[] = [actor.workspaceId, like];
  let taskSprint = "";
  if (opts.sprint_id) {
    taskParams.push(opts.sprint_id);
    taskSprint = ` and coalesce(t.sprint_id, p.sprint_id) = $${taskParams.length}`;
  }
  const tasks = await q(
    db,
    `select t.id, t.key, t.title, t.project_id, p.name as project_name, t.sprint_id,
            (select s.name from sprints s where s.id = coalesce(t.sprint_id, p.sprint_id)) as sprint_name
       from tasks t
       left join projects p on p.id = t.project_id
      where t.workspace_id = $1 and t.deleted_at is null
        and (p.id is null or (p.deleted_at is null and p.archived_at is null))
        and t.title ilike $2${taskSprint}
      order by t.updated_at desc
      limit 8`,
    taskParams,
  );
  // Keep unused import path available for future sprint-scoped suggest.
  void visibleSprintsSql;
  return { projects, tasks };
}

// ------------------------------------------------------------------ brief
export async function taskBrief(db: Db, actor: Actor, id: string) {
  const t = await maybeOne(
    db,
    `select t.*, p.name as project_name, p.context, p.context_revision, m.title as milestone_title, m.outcome, a.display_name as assignee_name
       from tasks t
       left join projects p on p.id=t.project_id
       left join milestones m on m.id=t.milestone_id
       left join members a on a.id=t.assignee_id
      where t.id=$1 and t.workspace_id=$2`,
    [id, actor.workspaceId],
  );
  if (!t) throw notFound("Task");
  const checks = await q(db, `select condition from checks where task_id=$1 and deleted_at is null order by position, created_at`, [id]);
  const subs = await q(db, `select title, status from subtasks where task_id=$1 and deleted_at is null order by position, created_at`, [id]);
  const links = await q(db, `select label, url from task_links where task_id=$1 and deleted_at is null order by created_at`, [id]);
  const lines: string[] = [];
  lines.push(`# ${t.key}: ${t.title}`);
  lines.push(`Project: ${t.project_name ?? "Standalone"}  |  Milestone: ${t.milestone_title ?? "—"}  |  Stage: ${STAGE_LABELS[t.stage as Stage]}  |  Priority: ${t.priority}`);
  lines.push(`Assignee: ${t.assignee_name ?? "Unassigned"}  |  Due: ${t.due_date ?? "No due date"}`);
  lines.push(`Revision: content r${t.content_revision} / review v${t.review_version}`);
  lines.push("", "## Outcome", t.expected_result || "(not set)");
  if (t.description) lines.push("", "## Description", t.description);
  lines.push("", "## Acceptance criteria");
  if (checks.length) checks.forEach((c, i) => lines.push(`${i + 1}. ${c.condition}`));
  else lines.push("(none recorded)");
  lines.push("", "## Subtasks");
  if (subs.length) subs.forEach((s) => lines.push(`- [${s.status === "done" ? "x" : " "}] ${s.title}`));
  else lines.push("(none)");
  const ctx = String(t.context ?? "").trim();
  if (ctx) lines.push("", `## Project context (revision ${t.context_revision})`, ctx.slice(0, 4000));
  if (links.length) {
    lines.push("", "## References");
    links.forEach((l) => lines.push(`- ${l.label}: ${l.url}`));
  }
  return { text: lines.join("\n") };
}

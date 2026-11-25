import type { PoolClient } from "pg";
import { Db, maybeOne, one, q } from "./db";
import type { Actor } from "./auth";
import { AppError, conflict, forbidden, invalid, notFound } from "./errors";
import { REVIEWED_STAGES, type NotificationKind } from "../shared/constants";

type C = PoolClient;

// ------------------------------------------------------------------ activity (append-only)
export async function logActivity(
  c: Db,
  actor: Pick<Actor, "id" | "workspaceId"> | null,
  p: {
    workspaceId?: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    projectId?: string | null;
    milestoneId?: string | null;
    taskId?: string | null;
    oldValues?: unknown;
    newValues?: unknown;
    note?: string | null;
  },
) {
  await c.query(
    `insert into activity (workspace_id, actor_id, action, entity_type, entity_id, project_id, milestone_id, task_id, old_values, new_values, note)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      p.workspaceId ?? actor?.workspaceId,
      actor?.id ?? null,
      p.action,
      p.entityType,
      p.entityId ?? null,
      p.projectId ?? null,
      p.milestoneId ?? null,
      p.taskId ?? null,
      p.oldValues === undefined ? null : JSON.stringify(p.oldValues),
      p.newValues === undefined ? null : JSON.stringify(p.newValues),
      p.note ?? null,
    ],
  );
}

/** Return only the keys of `after` whose value differs from `before`. */
export function diff(before: Record<string, any>, after: Record<string, any>) {
  const o: Record<string, any> = {};
  const n: Record<string, any> = {};
  for (const k of Object.keys(after)) {
    if (JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)) {
      o[k] = before[k] ?? null;
      n[k] = after[k] ?? null;
    }
  }
  return { oldValues: o, newValues: n, changed: Object.keys(n).length > 0 };
}

// ------------------------------------------------------------------ notifications
const PREF_FOR_KIND: Partial<Record<NotificationKind, "assigned" | "review" | "comments" | "blockers" | "events">> = {
  assigned: "assigned",
  ready_for_review: "review",
  needs_changes: "review",
  approved: "review",
  successfully_done: "review",
  review_invalidated: "review",
  comment: "comments",
  mention: "comments",
  blocker_resolved: "blockers",
  project_request: "review",
  project_request_decision: "review",
  sprint_assignment: "assigned",
  sprint_closed: "review",
  project_assignment: "assigned",
  rollover: "review",
  event_reminder: "events",
  event_changed: "events",
  password_reset_request: "review",
};

export async function activeMembers(c: Db, workspaceId: string) {
  return q(c, `select id, role, display_name, email, preferences, state from members where workspace_id=$1 and state in ('active','pending')`, [workspaceId]);
}

/** Notify recipients (never the actor). Deduplicated per recipient by dedupe key. */
export async function notify(
  c: Db,
  p: {
    workspaceId: string;
    actorId: string | null;
    recipients: string[];
    kind: NotificationKind;
    taskId?: string | null;
    commentId?: string | null;
    commentRevision?: number | null;
    title: string;
    payload?: Record<string, unknown>;
    dedupe: string;
  },
) {
  const ids = [...new Set(p.recipients)].filter((id) => id && id !== p.actorId);
  if (!ids.length) return;
  const rows = await q(c, `select id, preferences, state from members where id = any($1::uuid[]) and workspace_id=$2 and state <> 'inactive'`, [ids, p.workspaceId]);
  for (const r of rows) {
    const pref = (r.preferences?.notifications ?? {}) as Record<string, boolean>;
    const prefKey = PREF_FOR_KIND[p.kind];
    if (prefKey && pref[prefKey] === false) continue;
    await c.query(
      `insert into notifications (workspace_id, recipient_id, kind, task_id, comment_id, comment_revision, title, payload, dedupe_key, actor_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (recipient_id, dedupe_key) do nothing`,
      [
        p.workspaceId,
        r.id,
        p.kind,
        p.taskId ?? null,
        p.commentId ?? null,
        p.commentRevision ?? null,
        p.title,
        JSON.stringify(p.payload ?? {}),
        p.dedupe,
        p.actorId,
      ],
    );
  }
}

/** Reviewers: Super Admins and Managers (active). */
export async function ownerIds(c: Db, workspaceId: string) {
  return (
    await q(
      c,
      `select id from members where workspace_id=$1 and role = 'super_admin' and state='active'`,
      [workspaceId],
    )
  ).map((r) => r.id as string);
}
export async function engineerIds(c: Db, workspaceId: string) {
  return (
    await q(
      c,
      `select id from members where workspace_id=$1 and role='employee' and state in ('active','pending')`,
      [workspaceId],
    )
  ).map((r) => r.id as string);
}
/** Assignees for implementation work: the task assignee, else every employee. */
export async function taskEngineers(c: Db, task: { workspace_id: string; assignee_id: string | null }) {
  if (task.assignee_id) return [task.assignee_id];
  return engineerIds(c, task.workspace_id);
}

// ------------------------------------------------------------------ loaders & guards
export type TaskRow = {
  id: string;
  workspace_id: string;
  project_id: string | null;
  milestone_id: string | null;
  sprint_id?: string | null;
  seq: number;
  key: string;
  title: string;
  description: string;
  expected_result: string;
  classification: string | null;
  assignee_id: string | null;
  priority: string;
  due_date: string | null;
  stage: string;
  position: number;
  content_revision: number;
  review_version: number;
  version: number;
  details: Record<string, string>;
  tested_build: string | null;
  environment: string | null;
  ready_at: string | null;
  approved_at: string | null;
  deleted_at: string | null;
  project_archived: boolean;
  sprint_closed?: boolean;
  [k: string]: any;
};

/** Lock a (non-deleted) task row in the actor's workspace. */
export async function lockTask(c: Db, actor: Actor, taskId: string, opts: { allowDeleted?: boolean } = {}): Promise<TaskRow> {
  const row = await maybeOne(
    c,
    `select t.*,
            (p.archived_at is not null) as project_archived,
            (s.status = 'closed') as sprint_closed
       from tasks t
       left join projects p on p.id = t.project_id
       left join sprints s on s.id = coalesce(t.sprint_id, p.sprint_id)
      where t.id = $1 and t.workspace_id = $2
        ${opts.allowDeleted ? "" : "and t.deleted_at is null and (p.id is null or p.deleted_at is null)"}
      for update of t`,
    [taskId, actor.workspaceId],
  );
  if (!row) throw notFound("Task");
  return row as TaskRow;
}

export function assertWritable(task: { project_archived: boolean; sprint_closed?: boolean }) {
  if (task.project_archived) throw conflict("Archived work is read-only. Restore the project to edit it.", "project_archived");
  if (task.sprint_closed) throw conflict("This sprint is closed and read-only.", "sprint_closed");
}

export function checkVersion(current: number, expected: number | undefined, what = "record") {
  if (expected !== undefined && current !== expected)
    throw conflict(`This ${what} was changed by someone else. Reload to see the latest version; your unsaved text is kept.`, "conflict", {
      current_version: current,
    });
}

export async function lockProject(c: Db, actor: Actor, projectId: string, opts: { allowDeleted?: boolean; allowArchived?: boolean } = {}) {
  const p = await maybeOne(
    c,
    `select * from projects where id=$1 and workspace_id=$2 ${opts.allowDeleted ? "" : "and deleted_at is null"} for update`,
    [projectId, actor.workspaceId],
  );
  if (!p) throw notFound("Project");
  if (p.archived_at && !opts.allowArchived) throw conflict("Archived work is read-only. Restore the project to edit it.", "project_archived");
  return p;
}

export async function lockMilestone(c: Db, actor: Actor, id: string, opts: { allowDeleted?: boolean; allowArchived?: boolean } = {}) {
  const m = await maybeOne(
    c,
    `select m.*, (p.archived_at is not null) as project_archived
       from milestones m join projects p on p.id = m.project_id
      where m.id=$1 and m.workspace_id=$2 ${opts.allowDeleted ? "" : "and m.deleted_at is null and p.deleted_at is null"} for update of m`,
    [id, actor.workspaceId],
  );
  if (!m) throw notFound("Milestone");
  if (m.project_archived && !opts.allowArchived) throw conflict("Archived work is read-only. Restore the project to edit it.", "project_archived");
  if (m.archived_at && !opts.allowArchived) throw conflict("This milestone is archived. Restore it to edit.", "milestone_archived");
  return m;
}

/** Assignee must belong to this workspace and not be Inactive. When projectId is set, also must be in owning or collaborating department. */
export async function assertAssignable(
  c: Db,
  workspaceId: string,
  memberId: string | null | undefined,
  opts?: { projectId?: string },
) {
  if (!memberId) return;
  const m = await maybeOne(c, `select state from members where id=$1 and workspace_id=$2`, [memberId, workspaceId]);
  if (!m) throw invalid("That assignee does not exist in this workspace.", { fields: { assignee_id: "Unknown member" } });
  if (m.state === "inactive") throw invalid("Inactive members cannot be assigned work.", { fields: { assignee_id: "Member is inactive" } });
  if (opts?.projectId) {
    const inDept = await maybeOne(
      c,
      `select 1
         from projects p
         join department_members dm on dm.member_id = $2
        where p.id = $1 and p.workspace_id = $3 and (
          dm.department_id = p.department_id
          or exists (
            select 1 from project_participating_departments ppd
             where ppd.project_id = p.id and ppd.department_id = dm.department_id
          )
        )`,
      [opts.projectId, memberId, workspaceId],
    );
    if (!inDept) {
      throw invalid("Assignee must belong to the project's owning or collaborating department.", {
        fields: { assignee_id: "Not in project departments" },
      });
    }
  }
}

// ------------------------------------------------------------------ parent progress
/** Recalculate a milestone's completion, then its project's. Records completion events on change. */
export async function recomputeMilestone(c: Db, workspaceId: string, milestoneId: string) {
  const m = await maybeOne(c, `select id, project_id, completed_at, deleted_at from milestones where id=$1`, [milestoneId]);
  if (!m) return;
  if (!m.deleted_at) {
    const t = await one(
      c,
      `select count(*)::int as total, count(*) filter (where stage='successfully_done')::int as approved
         from tasks where milestone_id=$1 and deleted_at is null`,
      [milestoneId],
    );
    const complete = t.total > 0 && t.approved === t.total;
    if (complete && !m.completed_at) {
      await c.query(`update milestones set completed_at=now() where id=$1`, [milestoneId]);
      await c.query(`insert into completion_events (workspace_id, entity_type, entity_id, event) values ($1,'milestone',$2,'completed')`, [workspaceId, milestoneId]);
    } else if (!complete && m.completed_at) {
      await c.query(`update milestones set completed_at=null where id=$1`, [milestoneId]);
      await c.query(`insert into completion_events (workspace_id, entity_type, entity_id, event) values ($1,'milestone',$2,'reopened')`, [workspaceId, milestoneId]);
    }
  }
  await recomputeProject(c, workspaceId, m.project_id);
}

export async function recomputeProject(c: Db, workspaceId: string, projectId: string) {
  const p = await maybeOne(c, `select id, completed_at from projects where id=$1`, [projectId]);
  if (!p) return;
  const ms = await one(
    c,
    `select count(*)::int as total, count(*) filter (where completed_at is not null)::int as done
       from milestones where project_id=$1 and deleted_at is null`,
    [projectId],
  );
  const complete = ms.total > 0 && ms.done === ms.total;
  if (complete && !p.completed_at) {
    await c.query(`update projects set completed_at=now() where id=$1`, [projectId]);
    await c.query(`insert into completion_events (workspace_id, entity_type, entity_id, event) values ($1,'project',$2,'completed')`, [workspaceId, projectId]);
  } else if (!complete && p.completed_at) {
    await c.query(`update projects set completed_at=null where id=$1`, [projectId]);
    await c.query(`insert into completion_events (workspace_id, entity_type, entity_id, event) values ($1,'project',$2,'reopened')`, [workspaceId, projectId]);
  }
}

// ------------------------------------------------------------------ readiness
export type ReadinessIssue = {
  code: string;
  message: string;
  target?: { type: "task" | "subtask" | "check" | "blocker" | "field"; id?: string; field?: string };
};

export async function evaluateReadiness(c: Db, task: TaskRow): Promise<{ ready: boolean; issues: ReadinessIssue[] }> {
  const issues: ReadinessIssue[] = [];
  if (task.project_id && task.milestone_id) {
    const parents = await maybeOne(
      c,
      `select p.deleted_at as pd, m.deleted_at as md, m.project_id = $2 as same
         from milestones m join projects p on p.id = m.project_id where m.id = $1`,
      [task.milestone_id, task.project_id],
    );
    if (!parents || parents.pd || parents.md || !parents.same)
      issues.push({ code: "invalid_parents", message: "The Project or Milestone is missing or deleted.", target: { type: "field", field: "milestone_id" } });
  } else if (!task.sprint_id) {
    issues.push({ code: "invalid_parents", message: "The Project or Milestone is missing or deleted.", target: { type: "field", field: "milestone_id" } });
  }
  if (!task.title.trim()) issues.push({ code: "no_title", message: "Add a title.", target: { type: "field", field: "title" } });
  if (task.expected_result.trim().length < 8)
    issues.push({ code: "no_expected_result", message: "Describe the expected result (at least a short sentence).", target: { type: "field", field: "expected_result" } });
  if (!task.assignee_id) issues.push({ code: "no_assignee", message: "Assign the task to someone.", target: { type: "field", field: "assignee_id" } });

  const checks = await q(c, `select id, condition, required, status, na_reason, tested_content_revision from checks where task_id=$1 and deleted_at is null order by position, created_at`, [task.id]);
  if (checks.length === 0) {
    if (task.expected_result.trim().length >= 8)
      issues.push({ code: "verify_expected", message: "Verify the expected result (mark it Passed) so it counts as the acceptance condition.", target: { type: "field", field: "expected_result" } });
    else issues.push({ code: "no_criteria", message: "Add at least one acceptance condition.", target: { type: "field", field: "criteria" } });
  } else {
    let passed = 0;
    for (const ch of checks) {
      if (!ch.required) {
        if (ch.status === "passed" && ch.tested_content_revision === task.content_revision) passed++;
        continue;
      }
      if (ch.status === "not_applicable") {
        if (!ch.na_reason) issues.push({ code: "na_without_reason", message: `"${trunc(ch.condition)}" is Not applicable but has no reason.`, target: { type: "check", id: ch.id } });
        continue;
      }
      if (ch.status === "passed") {
        if (ch.tested_content_revision !== task.content_revision)
          issues.push({ code: "check_outdated", message: `"${trunc(ch.condition)}" was tested against an older version of the work. Run it again.`, target: { type: "check", id: ch.id } });
        else passed++;
        continue;
      }
      issues.push({
        code: ch.status === "failed" ? "check_failed" : "check_not_run",
        message: ch.status === "failed" ? `"${trunc(ch.condition)}" failed.` : `"${trunc(ch.condition)}" has not been run.`,
        target: { type: "check", id: ch.id },
      });
    }
    if (passed === 0 && !issues.some((i) => i.code.startsWith("check_")))
      issues.push({ code: "nothing_verified", message: "At least one acceptance condition must be Passed; Not applicable cannot waive every condition.", target: { type: "field", field: "criteria" } });
  }

  const subs = await q(c, `select id, title, status from subtasks where task_id=$1 and deleted_at is null and status <> 'done' order by position`, [task.id]);
  for (const s of subs) issues.push({ code: "subtask_open", message: `Subtask "${trunc(s.title)}" is not Done.`, target: { type: "subtask", id: s.id } });

  const blockers = await q(c, `select id, reason from blockers where task_id=$1 and deleted_at is null and resolved_at is null`, [task.id]);
  for (const b of blockers) issues.push({ code: "blocker_open", message: `Unresolved blocker: ${trunc(b.reason)}`, target: { type: "blocker", id: b.id } });

  return { ready: issues.length === 0, issues };
}
const trunc = (s: string, n = 60) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// ------------------------------------------------------------------ review snapshots & impact
export async function invalidateSnapshot(c: Db, taskId: string, reason: string) {
  await c.query(
    `update review_snapshots set valid=false, invalidated_at=now(), invalidated_reason=$2
      where task_id=$1 and valid`,
    [taskId, reason],
  );
}

export async function captureSnapshot(c: Db, actor: Actor, task: TaskRow, contextRevision: number) {
  const checks = await q(c, `select id, condition, status, na_reason, tested_by, tested_at, tested_content_revision, tested_build from checks where task_id=$1 and deleted_at is null order by position`, [task.id]);
  const files = await q(c, `select id, name, version, checksum, size from attachments where task_id=$1 and deleted_at is null and is_evidence`, [task.id]);
  const sub = await one(c, `select count(*)::int as total, count(*) filter (where status='done')::int as done from subtasks where task_id=$1 and deleted_at is null`, [task.id]);
  const seq = (await one(c, `select coalesce(max(seq),0)+1 as n from review_snapshots where task_id=$1`, [task.id])).n;
  await invalidateSnapshot(c, task.id, "superseded by a new submission");
  const s = await one(
    c,
    `insert into review_snapshots (workspace_id, task_id, seq, content_revision, review_version, context_revision, project_id, milestone_id, checks, files, subtasks_done, subtasks_total, actor_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
    [task.workspace_id, task.id, seq, task.content_revision, task.review_version, contextRevision, task.project_id, task.milestone_id,
      JSON.stringify(checks), JSON.stringify(files), sub.done, sub.total, actor.id],
  );
  return s;
}

export type ImpactOpts = {
  material?: boolean; // advances content revision (requested behaviour / criteria / tested build)
  integrity?: boolean; // advances review integrity only (results, evidence, forward child completion)
  reason: string;
  confirm?: boolean;
};

/**
 * Apply the revision rules to a task row that the caller has already locked.
 * - material: content_revision+1 and review_version+1 (old test results become outdated)
 * - integrity: review_version+1 only (tests against unchanged work stay valid)
 * If the task is Ready for Review / In Review / Approved it is atomically returned to In Progress,
 * its current review snapshot is invalidated, the other user is notified and parents are reopened.
 * The caller must pass confirm=true once the user has been told the consequence.
 */
export async function applyReviewImpact(c: C, actor: Actor, task: TaskRow, o: ImpactOpts): Promise<TaskRow> {
  if (!o.material && !o.integrity) return task;
  const reviewed = REVIEWED_STAGES.includes(task.stage as any);
  if (reviewed && !o.confirm) {
    throw new AppError(
      409,
      "reopen_confirmation_required",
      `This change affects work that is ${task.stage === "successfully_done" ? "Successfully Done" : task.stage === "in_review" ? "In Review" : "Ready for Review"}. Saving will return it to In Progress and invalidate the current review.`,
      { stage: task.stage, reason: o.reason },
    );
  }
  const row = await one(
    c,
    `update tasks set content_revision = content_revision + $2, review_version = review_version + 1,
            version = version + 1, updated_at = now()
            ${reviewed ? ", stage='in_progress', approved_at=null, approved_by=null, ready_at=null, ready_by=null" : ""}
      where id=$1 returning *, ${task.project_archived ? "true" : "false"} as project_archived`,
    [task.id, o.material ? 1 : 0],
  );
  if (reviewed) {
    await invalidateSnapshot(c, task.id, o.reason);
    await logActivity(c, actor, {
      action: "task.review_invalidated",
      entityType: "task",
      entityId: task.id,
      projectId: task.project_id,
      milestoneId: task.milestone_id,
      taskId: task.id,
      oldValues: { stage: task.stage },
      newValues: { stage: "in_progress" },
      note: o.reason,
    });
    const recipients =
      actor.role === "super_admin"
        ? await taskEngineers(c, task as any)
        : await ownerIds(c, task.workspace_id);
    await notify(c, {
      workspaceId: task.workspace_id,
      actorId: actor.id,
      recipients,
      kind: "review_invalidated",
      taskId: task.id,
      title: `${task.key} reopened: ${o.reason}`,
      payload: { reason: o.reason, from: task.stage },
      dedupe: `invalidated:${task.id}:${row.review_version}`,
    });
    if (task.milestone_id) await recomputeMilestone(c, task.workspace_id, task.milestone_id);
  }
  return row as TaskRow;
}

// ------------------------------------------------------------------ misc
export function assertOwnerOnly(actor: Actor, msg = "Only the Super Admin can do that.") {
  if (actor.role !== "super_admin") throw forbidden(msg, "owner_only");
}

export async function nextPosition(c: Db, table: "tasks" | "subtasks" | "milestones" | "checks", col: string, id: string) {
  const r = await one(c, `select coalesce(max(position), -1) + 1 as n from ${table} where ${col} = $1`, [id]);
  return r.n as number;
}

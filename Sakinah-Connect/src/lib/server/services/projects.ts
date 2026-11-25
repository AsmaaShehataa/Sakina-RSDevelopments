import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { tx, one, q, maybeOne } from "../db";
import type { Actor } from "../auth";
import { conflict, forbidden, invalid, notFound, parse } from "../errors";
import {
  assertAssignable,
  checkVersion,
  diff,
  invalidateSnapshot,
  lockMilestone,
  lockProject,
  logActivity,
  nextPosition,
  notify,
  recomputeMilestone,
  recomputeProject,
} from "../core";
import {
  decisionCreateSchema,
  milestoneCreateSchema,
  milestoneUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  reorderSchema,
} from "../../shared/validation";

// ------------------------------------------------------------------ projects
function derivePrefix(name: string): string {
  const caps = name.match(/\b[A-Z]{2,5}\b/g);
  if (caps?.length) return caps[caps.length - 1];
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length >= 2) return words.map((w) => w[0]).join("").slice(0, 4).toUpperCase().padEnd(2, "X");
  return (words[0] ?? "PRJ").slice(0, 3).toUpperCase().padEnd(2, "X");
}

async function uniquePrefix(c: PoolClient, workspaceId: string, wanted: string) {
  let candidate = wanted.replace(/[^A-Z0-9]/g, "").slice(0, 6) || "PRJ";
  if (!/^[A-Z]/.test(candidate)) candidate = "P" + candidate;
  let i = 2;
  const base = candidate;
  while (await maybeOne(c, `select 1 from projects where workspace_id=$1 and key_prefix=$2`, [workspaceId, candidate])) {
    candidate = (base.slice(0, 5) + i++).slice(0, 6);
  }
  return candidate;
}

async function assertDeptInSprint(c: PoolClient, sprintId: string, departmentId: string, field = "department_id") {
  const inSprint = await maybeOne(
    c,
    `select 1 from sprints s
      where s.id=$1 and (
        s.managing_department_id=$2
        or exists (
          select 1 from sprint_participating_departments spd
           where spd.sprint_id=s.id and spd.department_id=$2
        )
      )`,
    [sprintId, departmentId],
  );
  if (!inSprint) throw invalid("Choose a department included in this sprint.", { fields: { [field]: "Not in this sprint" } });
}

/** Normalize collaborating depts: unique, exclude owner, each must be on the sprint. */
async function resolveCollaboratingDepartments(
  c: PoolClient,
  sprintId: string,
  owningDepartmentId: string,
  rawIds: string[] | undefined,
): Promise<string[]> {
  const ids = [...new Set((rawIds ?? []).filter((id) => id && id !== owningDepartmentId))];
  for (const id of ids) {
    await assertDeptInSprint(c, sprintId, id, "collaborating_department_ids");
  }
  return ids;
}

async function replaceCollaboratingDepartments(c: PoolClient, projectId: string, departmentIds: string[]) {
  await c.query(`delete from project_participating_departments where project_id=$1`, [projectId]);
  for (const departmentId of departmentIds) {
    await c.query(
      `insert into project_participating_departments (project_id, department_id) values ($1,$2) on conflict do nothing`,
      [projectId, departmentId],
    );
  }
}

export async function createProject(actor: Actor, input: unknown, opts: { sample?: boolean } = {}) {
  const d = parse(projectCreateSchema, input);
  return tx(async (c) => {
    const {
      assertSprintOpen,
      addProjectMember,
      assertEligibleProjectMember,
      isSupervisingAdmin,
      requireSprintMember,
      ensureSprintMembership,
    } = await import("../authz");
    const { isSuperAdmin } = await import("../../shared/roles");
    await assertSprintOpen(c, d.sprint_id);
    const supervising = (await isSupervisingAdmin(c, actor, d.sprint_id)) || isSuperAdmin(actor.role);
    if (!supervising && !opts.sample) {
      // Ordinary members may still be sprint members — they must request, not create directly.
      await requireSprintMember(c, actor, d.sprint_id);
      throw forbidden("Ordinary members must submit a project request. Supervising administrators can create projects directly.", "project_request_required");
    }
    // Supervising admins / Super Admin may create even if not yet listed as sprint_members.
    if (!isSuperAdmin(actor.role)) await requireSprintMember(c, actor, d.sprint_id);
    else await ensureSprintMembership(c, d.sprint_id, actor.id);
    await assertDeptInSprint(c, d.sprint_id, d.department_id);
    const collabIds = await resolveCollaboratingDepartments(c, d.sprint_id, d.department_id, d.collaborating_department_ids);
    let prefix: string;
    if (d.key_prefix) {
      if (await maybeOne(c, `select 1 from projects where workspace_id=$1 and key_prefix=$2`, [actor.workspaceId, d.key_prefix]))
        throw conflict("That task key prefix is already used by another project.", "duplicate_prefix");
      prefix = d.key_prefix;
    } else prefix = await uniquePrefix(c, actor.workspaceId, derivePrefix(d.name));
    const p = await one(
      c,
      `insert into projects (workspace_id, key_prefix, name, type, purpose, status, sprint_id, department_id, description, objectives, assignee_id, target_date, context, context_links, is_sample, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning *`,
      [
        actor.workspaceId,
        prefix,
        d.name,
        d.type,
        d.purpose,
        d.status ?? "planned",
        d.sprint_id,
        d.department_id,
        d.description ?? "",
        d.objectives ?? d.purpose,
        d.assignee_id ?? null,
        d.target_date ?? null,
        d.context ?? "",
        JSON.stringify(d.context_links ?? []),
        !!opts.sample,
        actor.id,
      ],
    );
    await replaceCollaboratingDepartments(c, p.id, collabIds);
    if (d.assignee_id) await assertAssignable(c, actor.workspaceId, d.assignee_id, { projectId: p.id });
    const assignments = d.assignments ?? [];
    const assignedIds = new Set<string>();
    if (assignments.length) {
      // Creator remains an owner so the project always has one.
      await addProjectMember(c, p.id, actor.id, "owner");
      for (const a of assignments) {
        await assertEligibleProjectMember(c, p.id, a.member_id);
        await addProjectMember(c, p.id, a.member_id, a.role);
        assignedIds.add(a.member_id);
      }
    } else {
      const owners = d.owner_ids?.length ? d.owner_ids : [actor.id];
      for (const oid of owners) {
        if (oid !== actor.id) await assertEligibleProjectMember(c, p.id, oid);
        await addProjectMember(c, p.id, oid, "owner");
        assignedIds.add(oid);
      }
    }
    if (d.assignee_id) {
      await assertEligibleProjectMember(c, p.id, d.assignee_id);
      await addProjectMember(c, p.id, d.assignee_id, "member");
      assignedIds.add(d.assignee_id);
    }
    if (!opts.sample && assignedIds.size) {
      await notify(c, {
        workspaceId: actor.workspaceId,
        actorId: actor.id,
        recipients: [...assignedIds],
        kind: "project_assignment",
        title: `${actor.displayName} added you to project ${p.name}`,
        payload: { project_id: p.id },
        dedupe: `project-create-assign:${p.id}`,
      });
    }
    await logActivity(c, actor, {
      action: d.approve_direct ? "project.created_with_approval" : "project.created",
      entityType: "project",
      entityId: p.id,
      projectId: p.id,
      newValues: {
        name: p.name,
        type: p.type,
        key_prefix: p.key_prefix,
        sprint_id: d.sprint_id,
        department_id: d.department_id,
        collaborating_department_ids: collabIds,
        assignments: assignments.length,
      },
      note: d.approve_direct ? "Direct create+approve by supervising administrator" : null,
    });
    return p;
  });
}

export async function updateProject(actor: Actor, id: string, input: unknown) {
  const d = parse(projectUpdateSchema, input);
  return tx(async (c) => {
    const { requireProjectAdministrator, assertProjectSprintOpen, addProjectMember, assertEligibleProjectMember } = await import("../authz");
    const allowArchivedStatusEdit = false;
    const p = await lockProject(c, actor, id, { allowArchived: allowArchivedStatusEdit });
    await requireProjectAdministrator(c, actor, id);
    await assertProjectSprintOpen(c, id);
    checkVersion(p.version, d.expected_version, "project");
    const nextOwnerDept = d.department_id ?? (p.department_id as string);
    if (d.department_id !== undefined) {
      await assertDeptInSprint(c, p.sprint_id, d.department_id);
    }
    let collabIds: string[] | undefined;
    if (d.collaborating_department_ids !== undefined || d.department_id !== undefined) {
      const raw =
        d.collaborating_department_ids !== undefined
          ? d.collaborating_department_ids
          : (
              await q(c, `select department_id from project_participating_departments where project_id=$1`, [id])
            ).map((r) => r.department_id as string);
      collabIds = await resolveCollaboratingDepartments(c, p.sprint_id, nextOwnerDept, raw);
    }
    if (d.current_milestone_id) {
      const m = await maybeOne(c, `select 1 from milestones where id=$1 and project_id=$2 and deleted_at is null`, [d.current_milestone_id, id]);
      if (!m) throw invalid("That milestone does not belong to this project.", { fields: { current_milestone_id: "Invalid milestone" } });
    }
    const { expected_version: _v, assignments, collaborating_department_ids: _c, ...fields } = d;
    const dbFields: Record<string, any> = { ...fields };
    if (fields.context_links !== undefined) dbFields.context_links = JSON.stringify(fields.context_links);
    const df = diff(p, fields);
    let row = p;
    if (df.changed && Object.keys(dbFields).length) {
      const contextChanged = fields.context !== undefined && fields.context !== p.context;
      const keys = Object.keys(dbFields);
      row = await one(
        c,
        `update projects set ${keys.map((k, i) => `${k}=$${i + 2}`).join(",")}${contextChanged ? ", context_revision=context_revision+1" : ""}, version=version+1, updated_at=now() where id=$1 returning *`,
        [id, ...Object.values(dbFields)],
      );
    }
    if (collabIds) {
      await replaceCollaboratingDepartments(c, id, collabIds);
      if (!df.changed) {
        row = await one(c, `update projects set version=version+1, updated_at=now() where id=$1 returning *`, [id]);
      }
    }
    if (d.assignee_id !== undefined) await assertAssignable(c, actor.workspaceId, d.assignee_id, { projectId: id });
    if (assignments?.length) {
      for (const a of assignments) {
        await assertEligibleProjectMember(c, id, a.member_id);
        await addProjectMember(c, id, a.member_id, a.role, { ensureSprint: true });
      }
      await notify(c, {
        workspaceId: actor.workspaceId,
        actorId: actor.id,
        recipients: assignments.map((a) => a.member_id),
        kind: "project_assignment",
        title: `${actor.displayName} updated your membership on project ${row.name}`,
        payload: { project_id: id },
        dedupe: `project-assign-update:${id}:${assignments.map((a) => a.member_id).sort().join(",")}:${row.version}`,
      });
    }
    if (df.changed || assignments?.length || collabIds) {
      await logActivity(c, actor, {
        action: "project.updated",
        entityType: "project",
        entityId: id,
        projectId: id,
        oldValues: df.oldValues,
        newValues: { ...df.newValues, assignments, collaborating_department_ids: collabIds },
      });
    }
    return row;
  });
}

export async function archiveProject(actor: Actor, id: string, archive: boolean) {
  return tx(async (c) => {
    const p = await lockProject(c, actor, id, { allowArchived: true });
    if (archive === !!p.archived_at) return p;
    const row = await one(
      c,
      archive
        ? `update projects set archived_at=now(), archived_by=$2, version=version+1, updated_at=now() where id=$1 returning *`
        : `update projects set archived_at=null, archived_by=null, version=version+1, updated_at=now() where id=$1 and $2::uuid is not null returning *`,
      [id, actor.id],
    );
    await logActivity(c, actor, { action: archive ? "project.archived" : "project.unarchived", entityType: "project", entityId: id, projectId: id, note: "Approvals are preserved." });
    return row;
  });
}

export async function addDecision(actor: Actor, projectId: string, input: unknown) {
  const d = parse(decisionCreateSchema, input);
  return tx(async (c) => {
    await lockProject(c, actor, projectId);
    const row = await one(c, `insert into project_decisions (workspace_id, project_id, body, author_id) values ($1,$2,$3,$4) returning *`, [actor.workspaceId, projectId, d.body, actor.id]);
    await logActivity(c, actor, { action: "project.decision_added", entityType: "project", entityId: projectId, projectId, newValues: { body: d.body } });
    return row;
  });
}

export async function deleteDecision(actor: Actor, decisionId: string) {
  return tx(async (c) => {
    const d = await maybeOne(c, `select * from project_decisions where id=$1 and workspace_id=$2 and deleted_at is null`, [decisionId, actor.workspaceId]);
    if (!d) throw notFound("Decision");
    await lockProject(c, actor, d.project_id);
    await c.query(`update project_decisions set deleted_at=now(), deleted_by=$2 where id=$1`, [decisionId, actor.id]);
    await logActivity(c, actor, { action: "project.decision_removed", entityType: "project", entityId: d.project_id, projectId: d.project_id, oldValues: { body: d.body } });
    return { ok: true };
  });
}

/** Soft-delete a project and everything beneath it as one recoverable batch. */
export async function deleteProject(actor: Actor, id: string, confirm?: boolean) {
  return tx(async (c) => {
    const { requireProjectAdministrator, assertProjectSprintOpen } = await import("../authz");
    const p = await lockProject(c, actor, id);
    await requireProjectAdministrator(c, actor, id);
    await assertProjectSprintOpen(c, id);
    const impact = await one(
      c,
      `select (select count(*) from milestones where project_id=$1 and deleted_at is null)::int as milestones,
              (select count(*) from tasks where project_id=$1 and deleted_at is null)::int as tasks,
              (select count(*) from subtasks s join tasks t on t.id=s.task_id where t.project_id=$1 and s.deleted_at is null and t.deleted_at is null)::int as subtasks`,
      [id],
    );
    if (!confirm && (impact.milestones || impact.tasks))
      throw conflict(`Deleting this project also deletes ${impact.milestones} milestone(s), ${impact.tasks} task(s) and ${impact.subtasks} subtask(s). You can restore them from Deleted items.`, "confirmation_required", { impact });
    const batch = crypto.randomUUID();
    await c.query(`update subtasks set deleted_at=now(), deleted_by=$2, delete_batch=$3 where task_id in (select id from tasks where project_id=$1) and deleted_at is null`, [id, actor.id, batch]);
    await c.query(`update tasks set deleted_at=now(), deleted_by=$2, delete_batch=$3, version=version+1 where project_id=$1 and deleted_at is null`, [id, actor.id, batch]);
    await c.query(`update milestones set deleted_at=now(), deleted_by=$2, delete_batch=$3, version=version+1 where project_id=$1 and deleted_at is null`, [id, actor.id, batch]);
    await c.query(`update projects set deleted_at=now(), deleted_by=$2, delete_batch=$3, current_milestone_id=null, version=version+1 where id=$1`, [id, actor.id, batch]);
    await logActivity(c, actor, { action: "project.deleted", entityType: "project", entityId: id, projectId: id, oldValues: { name: p.name }, newValues: { impact } });
    return { ok: true, impact };
  });
}

// ------------------------------------------------------------------ milestones
export async function createMilestone(actor: Actor, input: unknown, opts: { sample?: boolean } = {}) {
  const d = parse(milestoneCreateSchema, input);
  return tx(async (c) => {
    const { requireProjectAdministrator, assertProjectSprintOpen } = await import("../authz");
    const p = await lockProject(c, actor, d.project_id);
    await requireProjectAdministrator(c, actor, p.id);
    await assertProjectSprintOpen(c, p.id);
    const pos = await nextPosition(c, "milestones", "project_id", d.project_id);
    const m = await one(
      c,
      `insert into milestones (workspace_id, project_id, title, outcome, target_date, position, is_sample, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
      [actor.workspaceId, d.project_id, d.title, d.outcome, d.target_date ?? null, pos, !!opts.sample, actor.id],
    );
    await recomputeProject(c, actor.workspaceId, p.id); // an empty milestone prevents project completion
    await logActivity(c, actor, { action: "milestone.created", entityType: "milestone", entityId: m.id, projectId: p.id, milestoneId: m.id, newValues: { title: m.title } });
    return m;
  });
}

export async function updateMilestone(actor: Actor, id: string, input: unknown) {
  const d = parse(milestoneUpdateSchema, input);
  return tx(async (c) => {
    const m = await lockMilestone(c, actor, id);
    checkVersion(m.version, d.expected_version, "milestone");
    const { expected_version: _v, ...fields } = d;
    const df = diff(m, fields);
    if (!df.changed) return m;
    const keys = Object.keys(fields);
    const row = await one(c, `update milestones set ${keys.map((k, i) => `${k}=$${i + 2}`).join(",")}, version=version+1, updated_at=now() where id=$1 returning *`, [id, ...Object.values(fields)]);
    await logActivity(c, actor, { action: "milestone.updated", entityType: "milestone", entityId: id, projectId: m.project_id, milestoneId: id, oldValues: df.oldValues, newValues: df.newValues });
    return row;
  });
}

export async function archiveMilestone(actor: Actor, id: string, archive: boolean) {
  return tx(async (c) => {
    const { requireProjectAdministrator, assertProjectSprintOpen } = await import("../authz");
    const m = await lockMilestone(c, actor, id, { allowArchived: true });
    await requireProjectAdministrator(c, actor, m.project_id);
    await assertProjectSprintOpen(c, m.project_id);
    if (archive === !!m.archived_at) return m;
    const row = await one(
      c,
      archive
        ? `update milestones set archived_at=now(), archived_by=$2, version=version+1, updated_at=now() where id=$1 returning *`
        : `update milestones set archived_at=null, archived_by=null, version=version+1, updated_at=now() where id=$1 and $2::uuid is not null returning *`,
      [id, actor.id],
    );
    if (archive) {
      await c.query(`update projects set current_milestone_id=null where id=$1 and current_milestone_id=$2`, [m.project_id, id]);
    }
    await logActivity(c, actor, {
      action: archive ? "milestone.archived" : "milestone.unarchived",
      entityType: "milestone",
      entityId: id,
      projectId: m.project_id,
      milestoneId: id,
      note: archive ? "Archived" : "Restored from archive",
    });
    return row;
  });
}

export async function reorderMilestones(actor: Actor, projectId: string, input: unknown) {
  const { ids } = parse(reorderSchema, input);
  return tx(async (c) => {
    await lockProject(c, actor, projectId);
    const have = (await q(c, `select id from milestones where project_id=$1 and deleted_at is null`, [projectId])).map((r) => r.id as string);
    if (ids.length !== have.length || !ids.every((i) => have.includes(i))) throw invalid("The milestone list is out of date. Reload and try again.");
    for (let i = 0; i < ids.length; i++) await c.query(`update milestones set position=$2, version=version+1 where id=$1`, [ids[i], i]);
    await logActivity(c, actor, { action: "milestone.reordered", entityType: "project", entityId: projectId, projectId });
    return { ok: true };
  });
}

export async function deleteMilestone(actor: Actor, id: string, confirm?: boolean) {
  return tx(async (c) => {
    const m = await lockMilestone(c, actor, id);
    const impact = await one(
      c,
      `select (select count(*) from tasks where milestone_id=$1 and deleted_at is null)::int as tasks,
              (select count(*) from subtasks s join tasks t on t.id=s.task_id where t.milestone_id=$1 and s.deleted_at is null and t.deleted_at is null)::int as subtasks`,
      [id],
    );
    if (!confirm && impact.tasks)
      throw conflict(`Deleting this milestone also deletes ${impact.tasks} task(s) and ${impact.subtasks} subtask(s). You can restore them from Deleted items.`, "confirmation_required", { impact });
    const batch = crypto.randomUUID();
    await c.query(`update subtasks set deleted_at=now(), deleted_by=$2, delete_batch=$3 where task_id in (select id from tasks where milestone_id=$1) and deleted_at is null`, [id, actor.id, batch]);
    await c.query(`update tasks set deleted_at=now(), deleted_by=$2, delete_batch=$3, version=version+1 where milestone_id=$1 and deleted_at is null`, [id, actor.id, batch]);
    await c.query(`update milestones set deleted_at=now(), deleted_by=$2, delete_batch=$3, completed_at=null, version=version+1 where id=$1`, [id, actor.id, batch]);
    await c.query(`update projects set current_milestone_id=null where id=$1 and current_milestone_id=$2`, [m.project_id, id]);
    await recomputeProject(c, actor.workspaceId, m.project_id);
    await logActivity(c, actor, { action: "milestone.deleted", entityType: "milestone", entityId: id, projectId: m.project_id, milestoneId: id, oldValues: { title: m.title }, newValues: { impact } });
    return { ok: true, impact };
  });
}

/** Move a milestone (and its tasks) to another project. Pending/approved reviews lose validity. */
export async function moveMilestone(actor: Actor, id: string, targetProjectId: string, confirm?: boolean) {
  return tx(async (c) => {
    const m = await lockMilestone(c, actor, id);
    if (m.project_id === targetProjectId) return m;
    const target = await lockProject(c, actor, targetProjectId);
    const reviewed = await one(c, `select count(*)::int as n from tasks where milestone_id=$1 and deleted_at is null and stage in ('ready_for_review','in_review','successfully_done')`, [id]);
    if (reviewed.n && !confirm)
      throw conflict(`Moving this milestone to another project changes the review context of ${reviewed.n} reviewed task(s). They will return to In Progress for a fresh review.`, "reopen_confirmation_required", { reviewed: reviewed.n });
    const oldProject = m.project_id;
    const pos = await nextPosition(c, "milestones", "project_id", targetProjectId);
    await c.query(`update milestones set project_id=$2, position=$3, version=version+1, updated_at=now() where id=$1`, [id, targetProjectId, pos]);
    const tasks = await q(c, `select id, stage from tasks where milestone_id=$1 and deleted_at is null`, [id]);
    for (const t of tasks) {
      const rev = ["ready_for_review", "in_review", "successfully_done"].includes(t.stage);
      await c.query(
        `update tasks set project_id=$2, review_version=review_version+1, version=version+1, updated_at=now()
           ${rev ? ", stage='in_progress', approved_at=null, approved_by=null, ready_at=null" : ""} where id=$1`,
        [t.id, targetProjectId],
      );
      if (rev) await invalidateSnapshot(c, t.id, "Moved to another project");
    }
    await c.query(`update projects set current_milestone_id=null where id=$1 and current_milestone_id=$2`, [oldProject, id]);
    await recomputeMilestone(c, actor.workspaceId, id);
    await recomputeProject(c, actor.workspaceId, oldProject);
    await logActivity(c, actor, { action: "milestone.moved", entityType: "milestone", entityId: id, projectId: targetProjectId, milestoneId: id, oldValues: { project_id: oldProject }, newValues: { project_id: targetProjectId, project: target.name } });
    return { ok: true };
  });
}

export function assertNotForged(body: any) {
  if (body && typeof body === "object") {
    for (const k of ["actor_id", "role", "approved_by", "approved_at", "created_by", "deleted_by", "workspace_id"]) {
      if (k in body) throw forbidden(`The field "${k}" cannot be set by clients.`, "forged_field");
    }
  }
}

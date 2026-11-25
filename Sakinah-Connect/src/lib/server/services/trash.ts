import type { PoolClient } from "pg";
import { tx, one, q, maybeOne, pool, Db } from "../db";
import type { Actor } from "../auth";
import { conflict, invalid, notFound } from "../errors";
import { applyReviewImpact, invalidateSnapshot, logActivity, recomputeMilestone, recomputeProject, lockTask } from "../core";
import { REVIEWED_STAGES } from "../../shared/constants";

export type Kind = "project" | "milestone" | "task" | "subtask" | "comment";

type Opts = { restore_parents?: boolean; confirm_reopen?: boolean };

/** Restored tasks never come back Approved or under review: they return to a safe Engineer-controlled state. */
async function normalizeRestoredTask(c: PoolClient, actor: Actor, taskId: string) {
  const t = await one(c, `select id, stage, milestone_id, project_id from tasks where id=$1`, [taskId]);
  if (t.stage !== "todo" && t.stage !== "in_progress") {
    await c.query(
      `update tasks set stage='in_progress', approved_at=null, approved_by=null, ready_at=null, ready_by=null, review_version=review_version+1, version=version+1, updated_at=now() where id=$1`,
      [taskId],
    );
    await invalidateSnapshot(c, taskId, "Task was deleted and restored");
    await logActivity(c, actor, { action: "task.restored_to_in_progress", entityType: "task", entityId: taskId, projectId: t.project_id, milestoneId: t.milestone_id, taskId, oldValues: { stage: t.stage }, newValues: { stage: "in_progress" }, note: "Restored work needs a fresh review." });
  }
}

async function restoreProjectRow(c: PoolClient, actor: Actor, p: any) {
  await c.query(`update projects set deleted_at=null, deleted_by=null, delete_batch=null, version=version+1 where id=$1`, [p.id]);
  await logActivity(c, actor, { action: "project.restored", entityType: "project", entityId: p.id, projectId: p.id });
}
async function restoreMilestoneRow(c: PoolClient, actor: Actor, m: any) {
  await c.query(`update milestones set deleted_at=null, deleted_by=null, delete_batch=null, version=version+1 where id=$1`, [m.id]);
  await logActivity(c, actor, { action: "milestone.restored", entityType: "milestone", entityId: m.id, projectId: m.project_id, milestoneId: m.id });
}
async function restoreTaskRow(c: PoolClient, actor: Actor, t: any) {
  await c.query(`update tasks set deleted_at=null, deleted_by=null, delete_batch=null, version=version+1, updated_at=now() where id=$1`, [t.id]);
  await c.query(`update subtasks set deleted_at=null, deleted_by=null, delete_batch=null where task_id=$1 and delete_batch=$2`, [t.id, t.delete_batch]);
  await normalizeRestoredTask(c, actor, t.id);
  await logActivity(c, actor, { action: "task.restored", entityType: "task", entityId: t.id, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id });
}

export async function restoreItem(actor: Actor, kind: Kind, id: string, opts: Opts = {}) {
  return tx(async (c) => {
    const ws = actor.workspaceId;
    if (kind === "comment") {
      const cm = await maybeOne(c, `select * from comments where id=$1 and workspace_id=$2 for update`, [id, ws]);
      if (!cm || !cm.deleted_at) throw notFound("Deleted comment");
      await c.query(`update comments set deleted_at=null, deleted_by=null where id=$1`, [id]);
      await logActivity(c, actor, { action: "comment.restored", entityType: "comment", entityId: id, taskId: cm.task_id });
      return { ok: true };
    }

    if (kind === "project") {
      const p = await maybeOne(c, `select * from projects where id=$1 and workspace_id=$2 for update`, [id, ws]);
      if (!p || !p.deleted_at) throw notFound("Deleted project");
      const batch = p.delete_batch;
      await restoreProjectRow(c, actor, p);
      const ms = await q(c, `select * from milestones where project_id=$1 and delete_batch=$2`, [id, batch]);
      for (const m of ms) await restoreMilestoneRow(c, actor, m);
      const ts = await q(c, `select * from tasks where project_id=$1 and delete_batch=$2`, [id, batch]);
      for (const t of ts) await restoreTaskRow(c, actor, t);
      for (const m of ms) await recomputeMilestone(c, ws, m.id);
      await recomputeProject(c, ws, id);
      return { ok: true, restored: { milestones: ms.length, tasks: ts.length } };
    }

    if (kind === "milestone") {
      const m = await maybeOne(c, `select * from milestones where id=$1 and workspace_id=$2 for update`, [id, ws]);
      if (!m || !m.deleted_at) throw notFound("Deleted milestone");
      const p = await one(c, `select * from projects where id=$1 for update`, [m.project_id]);
      if (p.deleted_at) {
        if (!opts.restore_parents) throw conflict(`Its project "${p.name}" is deleted. Restore the project too?`, "parent_deleted", { parents: [{ kind: "project", id: p.id, name: p.name }] });
        await restoreProjectRow(c, actor, p);
      }
      if (p.archived_at) throw conflict("This project is archived. Restore it from the archive first.", "project_archived");
      const batch = m.delete_batch;
      await restoreMilestoneRow(c, actor, m);
      const ts = await q(c, `select * from tasks where milestone_id=$1 and delete_batch=$2`, [id, batch]);
      for (const t of ts) await restoreTaskRow(c, actor, t);
      await recomputeMilestone(c, ws, id);
      return { ok: true, restored: { tasks: ts.length } };
    }

    if (kind === "task") {
      const t = await maybeOne(c, `select * from tasks where id=$1 and workspace_id=$2 for update`, [id, ws]);
      if (!t || !t.deleted_at) throw notFound("Deleted task");
      const m = await one(c, `select * from milestones where id=$1 for update`, [t.milestone_id]);
      const p = await one(c, `select * from projects where id=$1 for update`, [t.project_id]);
      const parents: any[] = [];
      if (p.deleted_at) parents.push({ kind: "project", id: p.id, name: p.name });
      if (m.deleted_at) parents.push({ kind: "milestone", id: m.id, name: m.title });
      if (parents.length && !opts.restore_parents)
        throw conflict(`Restoring this task also needs: ${parents.map((x) => `${x.kind} "${x.name}"`).join(", ")}.`, "parent_deleted", { parents });
      if (p.deleted_at) await restoreProjectRow(c, actor, p);
      if (m.deleted_at) await restoreMilestoneRow(c, actor, m);
      if (p.archived_at) throw conflict("This project is archived. Restore it from the archive first.", "project_archived");
      await restoreTaskRow(c, actor, t);
      await recomputeMilestone(c, ws, t.milestone_id);
      return { ok: true };
    }

    // subtask
    const s = await maybeOne(c, `select * from subtasks where id=$1 and workspace_id=$2 for update`, [id, ws]);
    if (!s || !s.deleted_at) throw notFound("Deleted subtask");
    const t = await one(c, `select * from tasks where id=$1 for update`, [s.task_id]);
    const m = await one(c, `select * from milestones where id=$1 for update`, [t.milestone_id]);
    const p = await one(c, `select * from projects where id=$1 for update`, [t.project_id]);
    const parents: any[] = [];
    if (p.deleted_at) parents.push({ kind: "project", id: p.id, name: p.name });
    if (m.deleted_at) parents.push({ kind: "milestone", id: m.id, name: m.title });
    if (t.deleted_at) parents.push({ kind: "task", id: t.id, name: `${t.key} ${t.title}` });
    if (parents.length && !opts.restore_parents)
      throw conflict(`Restoring this subtask also needs: ${parents.map((x) => `${x.kind} "${x.name}"`).join(", ")}.`, "parent_deleted", { parents });
    if (p.deleted_at) await restoreProjectRow(c, actor, p);
    if (m.deleted_at) await restoreMilestoneRow(c, actor, m);
    if (t.deleted_at) await restoreTaskRow(c, actor, t);
    if (p.archived_at) throw conflict("This project is archived. Restore it from the archive first.", "project_archived");
    let task = await lockTask(c, actor, t.id);
    // Restoring a Subtask into reviewed work is a material change.
    if (REVIEWED_STAGES.includes(task.stage as any)) task = await applyReviewImpact(c, actor, task, { material: true, reason: "Subtask restored", confirm: opts.confirm_reopen });
    await c.query(`update subtasks set deleted_at=null, deleted_by=null, delete_batch=null, version=version+1 where id=$1`, [id]);
    await logActivity(c, actor, { action: "subtask.restored", entityType: "subtask", entityId: id, projectId: task.project_id, milestoneId: task.milestone_id, taskId: task.id });
    if (task.milestone_id) await recomputeMilestone(c, ws, task.milestone_id);
    return { ok: true };
  });
}

export async function listActivity(db: Db, actor: Actor, qy: { task_id?: string; project_id?: string; limit?: number; cursor?: string }) {
  const limit = Math.min(qy.limit ?? 50, 200);
  const offset = qy.cursor ? Number(Buffer.from(qy.cursor, "base64url").toString()) || 0 : 0;
  const params: unknown[] = [actor.workspaceId];
  const where = ["a.workspace_id=$1"];
  if (qy.task_id) (params.push(qy.task_id), where.push(`a.task_id=$${params.length}`));
  if (qy.project_id) (params.push(qy.project_id), where.push(`a.project_id=$${params.length}`));
  if (!qy.task_id && !qy.project_id) throw invalid("Specify a task or project.");
  const rows = await q(
    db,
    `select a.id, a.action, a.entity_type, a.entity_id, a.old_values, a.new_values, a.note, a.created_at, a.actor_id, m.display_name as actor_name
       from activity a left join members m on m.id=a.actor_id where ${where.join(" and ")} order by a.created_at desc, a.id limit ${limit + 1} offset ${offset}`,
    params,
  );
  return { items: rows.slice(0, limit), next_cursor: rows.length > limit ? Buffer.from(String(offset + limit)).toString("base64url") : null };
}

export async function markNotifications(actor: Actor, op: "seen" | "dismiss", ids?: string[]) {
  const where = ids?.length ? `and id = any($2::uuid[])` : "";
  const params: unknown[] = [actor.id];
  if (ids?.length) params.push(ids);
  // Dismissing a general notification never creates comment receipts: it only hides the bell entry.
  await maybeOne(
    pool(),
    `with u as (update notifications set ${op === "seen" ? "seen_at = coalesce(seen_at, now())" : "dismissed_at = now(), seen_at = coalesce(seen_at, now())"} where recipient_id=$1 ${where} returning 1) select count(*) from u`,
    params,
  );
  return { ok: true };
}

import { tx, one, q, maybeOne } from "../db";
import type { Actor } from "../auth";
import { invalid, notFound, parse } from "../errors";
import { applyReviewImpact, assertAssignable, assertWritable, checkVersion, diff, lockTask, logActivity, nextPosition, type TaskRow } from "../core";
import { reorderSchema, subtaskCreateSchema, subtaskUpdateSchema } from "../../shared/validation";
import { REVIEWED_STAGES } from "../../shared/constants";

const isReviewed = (t: TaskRow) => REVIEWED_STAGES.includes(t.stage as any);

export async function createSubtask(actor: Actor, taskId: string, input: unknown) {
  const d = parse(subtaskCreateSchema, input);
  return tx(async (c) => {
    let t = await lockTask(c, actor, taskId);
    assertWritable(t);
    const assignee = d.assignee_id === undefined ? t.assignee_id : d.assignee_id;
    await assertAssignable(c, actor.workspaceId, assignee, { projectId: t.project_id ?? undefined });
    const pos = await nextPosition(c, "subtasks", "task_id", taskId);
    const status = d.status ?? "incomplete";
    // Adding a Subtask to reviewed work is a material change to what was reviewed.
    if (isReviewed(t)) t = await applyReviewImpact(c, actor, t, { material: true, reason: "Subtask added", confirm: d.confirm_reopen });
    const s = await one(
      c,
      `insert into subtasks (workspace_id, task_id, title, assignee_id, status, position, completed_at, completed_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
      [actor.workspaceId, taskId, d.title, assignee ?? null, status, pos, status === "done" ? new Date() : null, status === "done" ? actor.id : null],
    );
    await logActivity(c, actor, { action: "subtask.created", entityType: "subtask", entityId: s.id, projectId: t.project_id, milestoneId: t.milestone_id, taskId, newValues: { title: s.title, status: s.status } });
    return s;
  });
}

export async function updateSubtask(actor: Actor, subtaskId: string, input: unknown) {
  const d = parse(subtaskUpdateSchema, input);
  return tx(async (c) => {
    const s0 = await maybeOne(c, `select * from subtasks where id=$1 and workspace_id=$2 and deleted_at is null for update`, [subtaskId, actor.workspaceId]);
    if (!s0) throw notFound("Subtask");
    let t = await lockTask(c, actor, s0.task_id);
    assertWritable(t);
    checkVersion(s0.version, d.expected_version, "subtask");
    if (d.assignee_id !== undefined) await assertAssignable(c, actor.workspaceId, d.assignee_id, { projectId: t.project_id ?? undefined });
    const { expected_version: _v, confirm_reopen, ...fields } = d;
    const df = diff(s0, fields);
    if (!df.changed) return s0;

    // Revision rules: reopening a Done subtask is new work (material); a title edit on reviewed work is material;
    // other status progress only advances review integrity.
    let material = false;
    let integrity = false;
    if (fields.status !== undefined && fields.status !== s0.status) {
      if (s0.status === "done") material = true;
      else integrity = true;
    }
    if (fields.title !== undefined && fields.title !== s0.title && isReviewed(t)) material = true;
    if (isReviewed(t) && (material || integrity)) {
      t = await applyReviewImpact(c, actor, t, { material, integrity: !material, reason: material ? "Subtask reopened or changed" : "Subtask status changed", confirm: confirm_reopen });
    } else if (material || integrity) {
      t = await applyReviewImpact(c, actor, t, { material, integrity: !material, reason: "Subtask changed" });
    }

    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(fields)) {
      vals.push(v);
      sets.push(`${k}=$${vals.length + 1}`);
    }
    if (fields.status !== undefined && fields.status !== s0.status) {
      if (fields.status === "done") {
        sets.push(`completed_at=now()`);
        vals.push(actor.id);
        sets.push(`completed_by=$${vals.length + 1}`);
      } else sets.push(`completed_at=null`, `completed_by=null`);
    }
    const row = await one(c, `update subtasks set ${sets.join(",")}, version=version+1, updated_at=now() where id=$1 returning *`, [subtaskId, ...vals]);
    await logActivity(c, actor, { action: "subtask.updated", entityType: "subtask", entityId: subtaskId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, oldValues: df.oldValues, newValues: df.newValues });
    return row;
  });
}

export async function deleteSubtask(actor: Actor, subtaskId: string, confirmReopen?: boolean) {
  return tx(async (c) => {
    const s = await maybeOne(c, `select * from subtasks where id=$1 and workspace_id=$2 and deleted_at is null for update`, [subtaskId, actor.workspaceId]);
    if (!s) throw notFound("Subtask");
    let t = await lockTask(c, actor, s.task_id);
    assertWritable(t);
    if (isReviewed(t)) t = await applyReviewImpact(c, actor, t, { material: true, reason: "Subtask removed", confirm: confirmReopen });
    await c.query(`update subtasks set deleted_at=now(), deleted_by=$2, version=version+1 where id=$1`, [subtaskId, actor.id]);
    await logActivity(c, actor, { action: "subtask.deleted", entityType: "subtask", entityId: subtaskId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, oldValues: { title: s.title, status: s.status } });
    return { ok: true };
  });
}

export async function reorderSubtasks(actor: Actor, taskId: string, input: unknown) {
  const { ids } = parse(reorderSchema, input);
  return tx(async (c) => {
    const t = await lockTask(c, actor, taskId);
    assertWritable(t);
    const have = (await q(c, `select id from subtasks where task_id=$1 and deleted_at is null`, [taskId])).map((r) => r.id as string);
    if (ids.length !== have.length || !ids.every((i) => have.includes(i))) throw invalid("The subtask list is out of date. Reload and try again.");
    for (let i = 0; i < ids.length; i++) await c.query(`update subtasks set position=$2, version=version+1 where id=$1`, [ids[i], i]);
    return { ok: true };
  });
}

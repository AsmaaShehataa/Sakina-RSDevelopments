import { tx, one, maybeOne, pool } from "../db";
import type { Actor } from "../auth";
import { conflict, invalid, notFound, parse } from "../errors";
import {
  applyReviewImpact,
  assertWritable,
  checkVersion,
  logActivity,
  lockTask,
  nextPosition,
  notify,
  taskEngineers,
  ownerIds,
} from "../core";
import {
  blockerCreateSchema,
  blockerResolveSchema,
  checkCreateSchema,
  checkResultSchema,
  checkUpdateSchema,
  linkCreateSchema,
  probeLinkSchema,
} from "../../shared/validation";
import { REVIEWED_STAGES } from "../../shared/constants";

// ------------------------------------------------------------------ acceptance conditions
export async function addCheck(actor: Actor, taskId: string, input: unknown) {
  const d = parse(checkCreateSchema, input);
  return tx(async (c) => {
    let t = await lockTask(c, actor, taskId);
    assertWritable(t);
    t = await applyReviewImpact(c, actor, t, { material: true, reason: "Acceptance condition added", confirm: d.confirm_reopen });
    const pos = await nextPosition(c, "checks", "task_id", taskId);
    const row = await one(c, `insert into checks (workspace_id, task_id, condition, position, required) values ($1,$2,$3,$4,$5) returning *`, [actor.workspaceId, taskId, d.condition, pos, d.required ?? true]);
    await logActivity(c, actor, { action: "check.created", entityType: "check", entityId: row.id, projectId: t.project_id, milestoneId: t.milestone_id, taskId, newValues: { condition: d.condition } });
    return row;
  });
}

export async function updateCheck(actor: Actor, checkId: string, input: unknown) {
  const d = parse(checkUpdateSchema, input);
  return tx(async (c) => {
    const ch = await maybeOne(c, `select * from checks where id=$1 and workspace_id=$2 and deleted_at is null for update`, [checkId, actor.workspaceId]);
    if (!ch) throw notFound("Acceptance condition");
    let t = await lockTask(c, actor, ch.task_id);
    assertWritable(t);
    checkVersion(ch.version, d.expected_version, "acceptance condition");
    const textChanged = d.condition !== undefined && d.condition !== ch.condition;
    if (textChanged) t = await applyReviewImpact(c, actor, t, { material: true, reason: "Acceptance condition changed", confirm: d.confirm_reopen });
    else if (d.required !== undefined && d.required !== ch.required) t = await applyReviewImpact(c, actor, t, { integrity: true, reason: "Acceptance requirement changed", confirm: d.confirm_reopen });
    const row = await one(
      c,
      `update checks set condition=coalesce($2, condition), required=coalesce($3, required),
              ${textChanged ? "status='not_run', na_reason=null, tested_by=null, tested_at=null, tested_content_revision=null, actual_result=null," : ""}
              version=version+1, updated_at=now() where id=$1 returning *`,
      [checkId, d.condition ?? null, d.required ?? null],
    );
    await logActivity(c, actor, { action: "check.updated", entityType: "check", entityId: checkId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, oldValues: { condition: ch.condition, required: ch.required }, newValues: { condition: row.condition, required: row.required } });
    return row;
  });
}

export async function deleteCheck(actor: Actor, checkId: string, confirmReopen?: boolean) {
  return tx(async (c) => {
    const ch = await maybeOne(c, `select * from checks where id=$1 and workspace_id=$2 and deleted_at is null for update`, [checkId, actor.workspaceId]);
    if (!ch) throw notFound("Acceptance condition");
    let t = await lockTask(c, actor, ch.task_id);
    assertWritable(t);
    t = await applyReviewImpact(c, actor, t, { material: true, reason: "Acceptance condition removed", confirm: confirmReopen });
    await c.query(`update checks set deleted_at=now(), deleted_by=$2, version=version+1 where id=$1`, [checkId, actor.id]);
    await logActivity(c, actor, { action: "check.deleted", entityType: "check", entityId: checkId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, oldValues: { condition: ch.condition } });
    return { ok: true };
  });
}

/**
 * Record a test result. The result binds to the *current* content revision and build, so recording
 * Passed never makes itself stale: it only advances review integrity.
 */
export async function recordCheckResult(actor: Actor, checkId: string, input: unknown) {
  const d = parse(checkResultSchema, input);
  return tx(async (c) => {
    const ch = await maybeOne(c, `select * from checks where id=$1 and workspace_id=$2 and deleted_at is null for update`, [checkId, actor.workspaceId]);
    if (!ch) throw notFound("Acceptance condition");
    let t = await lockTask(c, actor, ch.task_id);
    assertWritable(t);
    checkVersion(ch.version, d.expected_version, "test result");
    if (d.status === "not_applicable" && !d.na_reason?.trim())
      throw invalid("Explain why this condition does not apply.", { fields: { na_reason: "A reason is required" } });
    t = await applyReviewImpact(c, actor, t, { integrity: true, reason: "Test result recorded", confirm: d.confirm_reopen });
    const record = d.status === "not_run";
    const row = await one(
      c,
      `update checks set status=$2, na_reason=$3, expected_result=coalesce($4, expected_result), actual_result=$5, evidence_note=$6,
              tested_by=$7, tested_at=$8, tested_content_revision=$9, tested_build=$10, version=version+1, updated_at=now()
        where id=$1 returning *`,
      [
        checkId,
        d.status,
        d.status === "not_applicable" ? d.na_reason!.trim() : null,
        d.expected_result ?? null,
        d.actual_result ?? null,
        d.evidence_note ?? null,
        record ? null : actor.id,
        record ? null : new Date(),
        record ? null : t.content_revision,
        record ? null : (d.tested_build ?? t.tested_build ?? null),
      ],
    );
    await logActivity(c, actor, { action: "check.result_recorded", entityType: "check", entityId: checkId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, oldValues: { status: ch.status }, newValues: { status: d.status, tested_content_revision: row.tested_content_revision } });
    return row;
  });
}

/** Small tasks: the expected-result text itself is the single acceptance condition; one action verifies it. */
export async function verifyExpectedResult(actor: Actor, taskId: string, input: { confirm_reopen?: boolean } = {}) {
  return tx(async (c) => {
    let t = await lockTask(c, actor, taskId);
    assertWritable(t);
    if (t.expected_result.trim().length < 8) throw invalid("Write the expected result first.", { fields: { expected_result: "Required" } });
    t = await applyReviewImpact(c, actor, t, { integrity: true, reason: "Expected result verified", confirm: input.confirm_reopen });
    let ch = await maybeOne(c, `select * from checks where task_id=$1 and deleted_at is null and condition=$2 limit 1`, [taskId, t.expected_result]);
    if (!ch) {
      const pos = await nextPosition(c, "checks", "task_id", taskId);
      ch = await one(c, `insert into checks (workspace_id, task_id, condition, position) values ($1,$2,$3,$4) returning *`, [actor.workspaceId, taskId, t.expected_result, pos]);
    }
    const row = await one(
      c,
      `update checks set status='passed', na_reason=null, tested_by=$2, tested_at=now(), tested_content_revision=$3, tested_build=$4, version=version+1 where id=$1 returning *`,
      [ch.id, actor.id, t.content_revision, t.tested_build],
    );
    await logActivity(c, actor, { action: "check.verified", entityType: "check", entityId: row.id, projectId: t.project_id, milestoneId: t.milestone_id, taskId, newValues: { status: "passed" } });
    return row;
  });
}

// ------------------------------------------------------------------ review links
export async function addLink(actor: Actor, taskId: string, input: unknown) {
  const d = parse(linkCreateSchema, input);
  return tx(async (c) => {
    const t = await lockTask(c, actor, taskId);
    assertWritable(t);
    const row = await one(c, `insert into task_links (workspace_id, task_id, kind, label, url, created_by) values ($1,$2,$3,$4,$5,$6) returning *`, [actor.workspaceId, taskId, d.kind ?? "review", d.label, d.url, actor.id]);
    await c.query(`update tasks set updated_at=now(), version=version+1 where id=$1`, [taskId]);
    await logActivity(c, actor, { action: "link.added", entityType: "task", entityId: taskId, projectId: t.project_id, milestoneId: t.milestone_id, taskId, newValues: { label: d.label, url: d.url } });
    return row;
  });
}
export async function deleteLink(actor: Actor, linkId: string) {
  return tx(async (c) => {
    const l = await maybeOne(c, `select * from task_links where id=$1 and workspace_id=$2 and deleted_at is null`, [linkId, actor.workspaceId]);
    if (!l) throw notFound("Link");
    const t = await lockTask(c, actor, l.task_id);
    assertWritable(t);
    await c.query(`update task_links set deleted_at=now() where id=$1`, [linkId]);
    await c.query(`update tasks set updated_at=now(), version=version+1 where id=$1`, [t.id]);
    await logActivity(c, actor, { action: "link.removed", entityType: "task", entityId: t.id, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, oldValues: { label: l.label, url: l.url } });
    return { ok: true };
  });
}

/** Reachability-only probe for a verification URL already on the task. Not a functional test. */
export async function probeTaskLink(actor: Actor, taskId: string, input: unknown) {
  const d = parse(probeLinkSchema, input);
  const { requireProjectMember } = await import("../authz");
  const task = await maybeOne(
    pool(),
    `select id, project_id from tasks where id=$1 and workspace_id=$2 and deleted_at is null`,
    [taskId, actor.workspaceId],
  );
  if (!task) throw notFound("Task");
  await requireProjectMember(pool(), actor, task.project_id);
  let url = d.url;
  if (d.link_id) {
    const link = await maybeOne(
      pool(),
      `select * from task_links where id=$1 and task_id=$2 and workspace_id=$3 and deleted_at is null`,
      [d.link_id, taskId, actor.workspaceId],
    );
    if (!link) throw notFound("Link");
    url = link.url as string;
  } else if (url) {
    const link = await maybeOne(
      pool(),
      `select 1 from task_links where task_id=$1 and workspace_id=$2 and url=$3 and deleted_at is null`,
      [taskId, actor.workspaceId, url],
    );
    if (!link) throw invalid("Add the URL as a task link before probing it.", { fields: { url: "Unknown link" } });
  }
  if (!url) throw invalid("Provide a link to probe.", { fields: { url: "Required" } });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const started = Date.now();
  try {
    let res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": "SakinahConnect-LinkProbe/1.0" },
    });
    // Some hosts reject HEAD — fall back to GET without reading the body.
    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: { "user-agent": "SakinahConnect-LinkProbe/1.0" },
      });
    }
    const ok = res.status >= 200 && res.status < 400;
    return { ok, status: res.status, ms: Date.now() - started, url };
  } catch (e: any) {
    return {
      ok: false,
      status: 0,
      ms: Date.now() - started,
      url,
      error: e?.name === "AbortError" ? "timeout" : "network",
    };
  } finally {
    clearTimeout(timer);
  }
}

// ------------------------------------------------------------------ blockers
export async function addBlocker(actor: Actor, taskId: string, input: unknown) {
  const d = parse(blockerCreateSchema, input);
  return tx(async (c) => {
    let t = await lockTask(c, actor, taskId);
    assertWritable(t);
    if (d.accountable_member_id) {
      const m = await maybeOne(c, `select 1 from members where id=$1 and workspace_id=$2 and state <> 'inactive'`, [d.accountable_member_id, actor.workspaceId]);
      if (!m) throw invalid("Choose an active member to be accountable.", { fields: { accountable_member_id: "Unknown member" } });
    }
    // A substantive blocker on reviewed work reopens it through the material-change rules.
    if (REVIEWED_STAGES.includes(t.stage as any)) t = await applyReviewImpact(c, actor, t, { material: true, reason: "Blocker added", confirm: d.confirm_reopen });
    const row = await one(c, `insert into blockers (workspace_id, task_id, reason, accountable_member_id, created_by) values ($1,$2,$3,$4,$5) returning *`, [actor.workspaceId, taskId, d.reason, d.accountable_member_id ?? actor.id, actor.id]);
    await logActivity(c, actor, { action: "blocker.added", entityType: "blocker", entityId: row.id, projectId: t.project_id, milestoneId: t.milestone_id, taskId, newValues: { reason: d.reason } });
    return row;
  });
}

export async function resolveBlocker(actor: Actor, blockerId: string, input: unknown) {
  const d = parse(blockerResolveSchema, input);
  return tx(async (c) => {
    const b = await maybeOne(c, `select * from blockers where id=$1 and workspace_id=$2 and deleted_at is null for update`, [blockerId, actor.workspaceId]);
    if (!b) throw notFound("Blocker");
    if (b.resolved_at) throw conflict("This blocker is already resolved.", "already_resolved");
    const t = await lockTask(c, actor, b.task_id);
    assertWritable(t);
    const row = await one(c, `update blockers set resolved_at=now(), resolved_by=$2, resolution_note=$3 where id=$1 returning *`, [blockerId, actor.id, d.resolution_note ?? null]);
    await logActivity(c, actor, { action: "blocker.resolved", entityType: "blocker", entityId: blockerId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, newValues: { resolution_note: d.resolution_note ?? null } });
    const recipients = [b.created_by, b.accountable_member_id, ...(await taskEngineers(c, t as any)), ...(await ownerIds(c, t.workspace_id))].filter(Boolean);
    await notify(c, { workspaceId: t.workspace_id, actorId: actor.id, recipients, kind: "blocker_resolved", taskId: t.id, title: `Blocker resolved on ${t.key}`, dedupe: `blocker-resolved:${blockerId}` });
    return row;
  });
}

export async function deleteBlocker(actor: Actor, blockerId: string) {
  return tx(async (c) => {
    const b = await maybeOne(c, `select * from blockers where id=$1 and workspace_id=$2 and deleted_at is null for update`, [blockerId, actor.workspaceId]);
    if (!b) throw notFound("Blocker");
    const t = await lockTask(c, actor, b.task_id);
    assertWritable(t);
    await c.query(`update blockers set deleted_at=now() where id=$1`, [blockerId]);
    await logActivity(c, actor, { action: "blocker.removed", entityType: "blocker", entityId: blockerId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, oldValues: { reason: b.reason } });
    return { ok: true };
  });
}

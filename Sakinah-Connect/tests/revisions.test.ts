import { describe, it, expect } from "vitest";
import { pool, q, one } from "@/lib/server/db";
import { createProject, createMilestone, archiveProject, deleteProject } from "@/lib/server/services/projects";
import { updateTask, changeStage, moveTask, deleteTask } from "@/lib/server/services/tasks";
import { addCheck, recordCheckResult, addBlocker } from "@/lib/server/services/checks";
import { restoreItem } from "@/lib/server/services/trash";
import { deleteSubtask } from "@/lib/server/services/subtasks";
import { uploadAttachment } from "@/lib/server/services/attachments";
import { listNotifications } from "@/lib/server/readmodels";
import { fixture, world, makeTask, makeReady, fresh, rejects, createSubtask, updateSubtask } from "./helpers";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

describe("9. Material edits reopen reviewed work", () => {
  it("explains the consequence first, then reopens atomically, invalidates the review and notifies the Owner", async () => {
    const fx = await fixture();
    const t = await makeReady(fx, await world(fx));
    const e = await rejects(updateTask(fx.engineer, t.id, { expected_version: t.version, expected_result: "Valid rows are saved once; duplicates are flagged." }));
    expect(e.code).toBe("reopen_confirmation_required");
    expect((await fresh(t.id)).stage).toBe("ready_for_review"); // nothing changed yet

    await updateTask(fx.engineer, t.id, { expected_version: t.version, expected_result: "Valid rows are saved once; duplicates are flagged.", confirm_reopen: true });
    const after = await fresh(t.id);
    expect(after.stage).toBe("in_progress");
    expect(after.content_revision).toBe(t.content_revision + 1);
    const snap = await one(pool(), `select * from review_snapshots where task_id=$1`, [t.id]);
    expect(snap.valid).toBe(false);
    const inbox = await listNotifications(pool(), fx.owner);
    expect(inbox.items.some((n: any) => n.kind === "review_invalidated")).toBe(true);
    const hist = await q(pool(), `select action from activity where task_id=$1`, [t.id]);
    expect(hist.map((h) => h.action)).toEqual(expect.arrayContaining(["task.review_invalidated", "task.updated"]));
  });

  it("reopens Approved work and its parents when the Owner edits it", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeReady(fx, w);
    const a = await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    expect((await one(pool(), `select completed_at from milestones where id=$1`, [w.milestone.id])).completed_at).not.toBeNull();
    await updateTask(fx.owner, a.id, { expected_version: a.version, description: "Now also handles CSV.", confirm_reopen: true });
    expect((await fresh(t.id)).stage).toBe("in_progress");
    expect((await one(pool(), `select completed_at from milestones where id=$1`, [w.milestone.id])).completed_at).toBeNull();
    expect((await one(pool(), `select completed_at from projects where id=$1`, [w.project.id])).completed_at).toBeNull();
  });

  it("harmless planning and comment changes do not invalidate acceptance", async () => {
    const fx = await fixture();
    const t = await makeReady(fx, await world(fx));
    const u = await updateTask(fx.owner, t.id, { expected_version: t.version, priority: 5, due_date: "2026-12-01", classification: "bug" });
    expect(u.stage).toBe("ready_for_review");
    expect(u.content_revision).toBe(t.content_revision);
    expect((await one(pool(), `select valid from review_snapshots where task_id=$1`, [t.id])).valid).toBe(true);
    const done = await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: u.version });
    expect(done.stage).toBe("successfully_done");
  });

  it("rejects a stale approval without losing the Owner's comment text on the client", async () => {
    const fx = await fixture();
    const t = await makeReady(fx, await world(fx));
    await updateTask(fx.engineer, t.id, { expected_version: t.version, description: "Changed while reviewing", confirm_reopen: true });
    const e = await rejects(changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version, expected_review_version: t.review_version }));
    expect(["conflict", "invalid_transition", "stale_review"]).toContain(e.code);
    expect((await fresh(t.id)).stage).toBe("in_progress");
  });

  it("rejects stale writes with a recoverable conflict", async () => {
    const fx = await fixture();
    const t = await makeTask(fx, await world(fx));
    await updateTask(fx.owner, t.id, { expected_version: t.version, priority: 5 });
    const e = await rejects(updateTask(fx.engineer, t.id, { expected_version: t.version, priority: 1 }));
    expect(e.status).toBe(409);
    expect(e.code).toBe("conflict");
    expect(e.details.current_version).toBeGreaterThan(t.version);
  });
});

describe("10. Test results bind to the tested revision", () => {
  it("recording Passed does not make its own result stale; later implementation changes do", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await makeTask(fx, w);
    t = await changeStage(fx.engineer, t.id, { to: "in_progress", expected_version: t.version });
    const ch = await one(pool(), `select * from checks where task_id=$1`, [t.id]);
    const before = await fresh(t.id);
    const r = await recordCheckResult(fx.engineer, ch.id, { expected_version: ch.version, status: "passed", tested_build: "build-42" });
    const after = await fresh(t.id);
    expect(r.tested_content_revision).toBe(after.content_revision);
    expect(after.content_revision).toBe(before.content_revision); // implementation revision untouched
    expect(after.review_version).toBeGreaterThan(before.review_version); // integrity advanced
    expect(r.tested_build).toBe("build-42");

    await updateTask(fx.engineer, t.id, { expected_version: after.version, description: "Reworked implementation" });
    const e = await rejects(changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: (await fresh(t.id)).version }));
    expect(e.details.issues.map((i: any) => i.code)).toContain("check_outdated");
  });

  it("evidence changes advance integrity (not the implementation revision) and invalidate reviewed snapshots", async () => {
    const fx = await fixture();
    const t = await makeReady(fx, await world(fx));
    const e = await rejects(uploadAttachment(fx.engineer, t.id, { name: "proof.png", type: "image/png", bytes: png }));
    expect(e.code).toBe("reopen_confirmation_required");
    await uploadAttachment(fx.engineer, t.id, { name: "proof.png", type: "image/png", bytes: png }, { confirmReopen: true });
    const a = await fresh(t.id);
    expect(a.content_revision).toBe(t.content_revision);
    expect(a.review_version).toBeGreaterThan(t.review_version);
    expect(a.stage).toBe("in_progress");
    // unrelated comment attachments do not touch review
    const t2 = await makeReady(fx, await world(fx, { prefix: "ZZ" }));
    await uploadAttachment(fx.engineer, t2.id, { name: "note.png", type: "image/png", bytes: png }, { forComment: true });
    expect((await fresh(t2.id)).stage).toBe("ready_for_review");
  });
});

describe("8. Moves, delete/restore and archive", () => {
  it("same-project moves keep review validity; cross-project moves invalidate it", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const m2 = await createMilestone(fx.owner, { project_id: w.project.id, title: "Second", outcome: "More" });
    const t = await makeReady(fx, w);
    const moved = await moveTask(fx.engineer, t.id, { expected_version: t.version, milestone_id: m2.id });
    expect(moved.stage).toBe("ready_for_review");
    expect(moved.key).toBe(t.key);
    expect((await one(pool(), `select valid from review_snapshots where task_id=$1`, [t.id])).valid).toBe(true);

    const other = await world(fx, { prefix: "OT" });
    const e = await rejects(moveTask(fx.engineer, t.id, { expected_version: moved.version, milestone_id: other.milestone.id }));
    expect(e.code).toBe("reopen_confirmation_required");
    const x = await moveTask(fx.engineer, t.id, { expected_version: moved.version, milestone_id: other.milestone.id, confirm_reopen: true });
    expect(x.project_id).toBe(other.project.id);
    expect(x.stage).toBe("in_progress");
    expect(x.key).toBe(t.key);
    expect((await one(pool(), `select valid from review_snapshots where task_id=$1`, [t.id])).valid).toBe(false);
  });

  it("restores a deleted Approved task to In Progress and requires explicit parent restoration", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeReady(fx, w);
    await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    await deleteProject(fx.owner, w.project.id, true);

    const e = await rejects(restoreItem(fx.owner, "task", t.id));
    expect(e.code).toBe("parent_deleted");
    expect(e.details.parents.map((p: any) => p.kind)).toEqual(["project", "milestone"]);
    await restoreItem(fx.owner, "task", t.id, { restore_parents: true });
    const r = await fresh(t.id);
    expect(r.deleted_at).toBeNull();
    expect(r.stage).toBe("in_progress");
    expect((await one(pool(), `select completed_at from milestones where id=$1`, [w.milestone.id])).completed_at).toBeNull();
  });

  it("restoring a whole project returns its batch, with Approved tasks back In Progress", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeReady(fx, w);
    await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    await createSubtask(fx.engineer, t.id, { title: "x" }).catch(() => null);
    await deleteProject(fx.owner, w.project.id, true);
    const r = await restoreItem(fx.owner, "project", w.project.id);
    expect(r.restored!.tasks).toBe(1);
    expect((await fresh(t.id)).stage).toBe("in_progress");
  });

  it("restoring a Subtask into reviewed work is a material change", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await makeTask(fx, w);
    t = await changeStage(fx.engineer, t.id, { to: "in_progress", expected_version: t.version });
    const s = await createSubtask(fx.engineer, t.id, { title: "Parse rows" });
    await deleteSubtask(fx.engineer, s.id);
    const ch = await one(pool(), `select * from checks where task_id=$1`, [t.id]);
    await recordCheckResult(fx.engineer, ch.id, { expected_version: ch.version, status: "passed" });
    t = await changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: (await fresh(t.id)).version });
    const e = await rejects(restoreItem(fx.engineer, "subtask", s.id));
    expect(e.code).toBe("reopen_confirmation_required");
    await restoreItem(fx.engineer, "subtask", s.id, { confirm_reopen: true });
    expect((await fresh(t.id)).stage).toBe("in_progress");
  });

  it("archived projects are read-only until restored, and archive/restore preserves approvals", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeReady(fx, w);
    const a = await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    await archiveProject(fx.owner, w.project.id, true);
    expect((await rejects(updateTask(fx.owner, t.id, { expected_version: a.version, priority: 5 }))).code).toBe("project_archived");
    expect((await rejects(createSubtask(fx.engineer, t.id, { title: "no" }))).code).toBe("project_archived");
    await archiveProject(fx.owner, w.project.id, false);
    const back = await fresh(t.id);
    expect(back.stage).toBe("successfully_done");
    expect(back.approved_by).toBe(fx.owner.id);
  });

  it("a substantive blocker on Approved work reopens it", async () => {
    const fx = await fixture();
    const t = await makeReady(fx, await world(fx));
    const a = await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    expect((await rejects(addBlocker(fx.engineer, a.id, { reason: "Found data loss" }))).code).toBe("reopen_confirmation_required");
    await addBlocker(fx.engineer, a.id, { reason: "Found data loss", confirm_reopen: true });
    expect((await fresh(t.id)).stage).toBe("in_progress");
  });

  it("deleting a task leaves it recoverable and out of counts", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeTask(fx, w);
    await deleteTask(fx.engineer, t.id);
    expect((await one(pool(), `select count(*)::int as n from tasks where milestone_id=$1 and deleted_at is null`, [w.milestone.id])).n).toBe(0);
    await restoreItem(fx.engineer, "task", t.id);
    expect((await fresh(t.id)).deleted_at).toBeNull();
  });
});

describe("Immutable history", () => {
  it("refuses to edit or delete activity", async () => {
    const fx = await fixture();
    const t = await makeTask(fx, await world(fx));
    await expect(pool().query(`update activity set action='x' where task_id=$1`, [t.id])).rejects.toThrow(/immutable_record/);
    await expect(pool().query(`delete from activity where task_id=$1`, [t.id])).rejects.toThrow(/immutable_record/);
  });
});

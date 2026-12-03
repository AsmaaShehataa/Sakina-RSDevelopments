import { describe, it, expect } from "vitest";
import { pool, q, one } from "@/lib/server/db";
import { createProject, createMilestone, archiveProject, deleteProject } from "@/lib/server/services/projects";
import { updateTask, changeStage, moveTask, deleteTask } from "@/lib/server/services/tasks";
import { addCheck, recordCheckResult, addBlocker } from "@/lib/server/services/checks";
import { restoreItem } from "@/lib/server/services/trash";
import { deleteSubtask } from "@/lib/server/services/subtasks";
import { uploadAttachment } from "@/lib/server/services/attachments";
import { fixture, world, makeTask, makeStarted, fresh, rejects, createSubtask, updateSubtask } from "./helpers";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

describe("9. Editing tasks (no review, no reopening)", () => {
  it("material edits advance the revision but never change the status", async () => {
    const fx = await fixture();
    const t = await makeStarted(fx, await world(fx));
    const u = await updateTask(fx.engineer, t.id, { expected_version: t.version, expected_result: "Valid rows are saved once; duplicates are flagged." });
    expect(u.stage).toBe("in_progress");
    expect(u.content_revision).toBe(t.content_revision + 1);
  });

  it("editing Completed work keeps it Completed and keeps its parents complete", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeStarted(fx, w);
    const a = await changeStage(fx.owner, t.id, { to: "completed", expected_version: t.version });
    expect((await one(pool(), `select completed_at from milestones where id=$1`, [w.milestone.id])).completed_at).not.toBeNull();
    await updateTask(fx.owner, a.id, { expected_version: a.version, description: "Now also handles CSV." });
    expect((await fresh(t.id)).stage).toBe("completed");
    expect((await one(pool(), `select completed_at from milestones where id=$1`, [w.milestone.id])).completed_at).not.toBeNull();
  });

  it("planning edits do not touch the revision", async () => {
    const fx = await fixture();
    const t = await makeStarted(fx, await world(fx));
    const u = await updateTask(fx.owner, t.id, { expected_version: t.version, priority: 5, due_date: "2026-12-01", classification: "bug" });
    expect(u.stage).toBe("in_progress");
    expect(u.content_revision).toBe(t.content_revision);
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
    expect(r.tested_build).toBe("build-42");

    await updateTask(fx.engineer, t.id, { expected_version: after.version, description: "Reworked implementation" });
    const changed = await fresh(t.id);
    expect(changed.content_revision).toBeGreaterThan(after.content_revision);
    expect(changed.stage).toBe("in_progress");
  });

  it("evidence changes never change the status", async () => {
    const fx = await fixture();
    const t = await makeStarted(fx, await world(fx));
    await uploadAttachment(fx.engineer, t.id, { name: "proof.png", type: "image/png", bytes: png });
    const a = await fresh(t.id);
    expect(a.content_revision).toBe(t.content_revision);
    expect(a.stage).toBe("in_progress");
  });
});

describe("8. Moves, delete/restore and archive", () => {
  it("moves keep the task status, including across projects", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const m2 = await createMilestone(fx.owner, { project_id: w.project.id, title: "Second", outcome: "More" });
    const t = await makeStarted(fx, w);
    const moved = await moveTask(fx.engineer, t.id, { expected_version: t.version, milestone_id: m2.id });
    expect(moved.stage).toBe("in_progress");
    expect(moved.key).toBe(t.key);

    await pool().query(`update sprints set status='planning' where id=$1`, [w.sprint.id]); // only one Current sprint at a time
    const other = await world(fx, { prefix: "OT" });
    const x = await moveTask(fx.engineer, t.id, { expected_version: moved.version, milestone_id: other.milestone.id });
    expect(x.project_id).toBe(other.project.id);
    expect(x.stage).toBe("in_progress");
    expect(x.key).toBe(t.key);
  });

  it("restores a deleted Completed task as Completed and requires explicit parent restoration", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeStarted(fx, w);
    await changeStage(fx.owner, t.id, { to: "completed", expected_version: t.version });
    await deleteProject(fx.owner, w.project.id, true);

    const e = await rejects(restoreItem(fx.owner, "task", t.id));
    expect(e.code).toBe("parent_deleted");
    expect(e.details.parents.map((p: any) => p.kind)).toEqual(["project", "milestone"]);
    await restoreItem(fx.owner, "task", t.id, { restore_parents: true });
    const r = await fresh(t.id);
    expect(r.deleted_at).toBeNull();
    expect(r.stage).toBe("completed");
  });

  it("restoring a whole project returns its batch with every task in its previous status", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeStarted(fx, w);
    await changeStage(fx.owner, t.id, { to: "completed", expected_version: t.version });
    await deleteProject(fx.owner, w.project.id, true);
    const r = await restoreItem(fx.owner, "project", w.project.id);
    expect(r.restored!.tasks).toBe(1);
    expect((await fresh(t.id)).stage).toBe("completed");
  });

  it("restoring a Subtask works without confirmation", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await makeTask(fx, w);
    t = await changeStage(fx.engineer, t.id, { to: "in_progress", expected_version: t.version });
    const s = await createSubtask(fx.engineer, t.id, { title: "Parse rows" });
    await deleteSubtask(fx.engineer, s.id);
    await restoreItem(fx.engineer, "subtask", s.id);
    expect((await fresh(t.id)).stage).toBe("in_progress");
    expect((await one(pool(), `select deleted_at from subtasks where id=$1`, [s.id])).deleted_at).toBeNull();
  });

  it("archived projects are read-only until restored, and archive/restore preserves completion", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeStarted(fx, w);
    const a = await changeStage(fx.owner, t.id, { to: "completed", expected_version: t.version });
    await archiveProject(fx.owner, w.project.id, true);
    expect((await rejects(updateTask(fx.owner, t.id, { expected_version: a.version, priority: 5 }))).code).toBe("project_archived");
    expect((await rejects(createSubtask(fx.engineer, t.id, { title: "no" }))).code).toBe("project_archived");
    await archiveProject(fx.owner, w.project.id, false);
    const back = await fresh(t.id);
    expect(back.stage).toBe("completed");
    expect(back.approved_by).toBe(fx.owner.id);
  });

  it("adding a blocker never changes the status", async () => {
    const fx = await fixture();
    const t = await makeStarted(fx, await world(fx));
    const a = await changeStage(fx.owner, t.id, { to: "completed", expected_version: t.version });
    await addBlocker(fx.engineer, a.id, { reason: "Found data loss" });
    expect((await fresh(t.id)).stage).toBe("completed");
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

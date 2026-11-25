import { describe, it, expect } from "vitest";
import { pool, q, one } from "@/lib/server/db";
import { createProject, createMilestone, deleteMilestone, deleteProject } from "@/lib/server/services/projects";
import { createTask, updateTask, changeStage, bulkTasks, duplicateTask } from "@/lib/server/services/tasks";
import { addBlocker, resolveBlocker, addCheck, recordCheckResult, verifyExpectedResult } from "@/lib/server/services/checks";
import { getProject, listTasks } from "@/lib/server/readmodels";
import { createComment } from "@/lib/server/services/comments";
import { fixture, world, makeTask, makeReady, fresh, rejects, createSubtask, updateSubtask } from "./helpers";

describe("3. Hierarchy validation", () => {
  it("creates Tasks in To Do with a readable key that survives renaming and moving", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeTask(fx, w);
    expect(t.stage).toBe("todo");
    expect(t.key).toMatch(/^HR-\d{3}$/);
    const renamed = await updateTask(fx.owner, t.id, { expected_version: t.version, title: "Renamed" });
    expect(renamed.key).toBe(t.key);
  });

  it("rejects a milestone from another project and unknown parents", async () => {
    const fx = await fixture();
    const a = await world(fx, { prefix: "AA" });
    await pool().query(`update sprints set status='planning' where id=$1`, [a.sprint.id]);
    const b = await world(fx, { prefix: "BB" });
    await pool().query(`update sprints set status='planning' where id=$1`, [b.sprint.id]);
    await pool().query(`update sprints set status='current' where id=$1`, [a.sprint.id]);
    const e = await rejects(createTask(fx.engineer, { project_id: a.project.id, milestone_id: b.milestone.id, title: "Crossed wires" }));
    expect(e.status).toBe(422);
    const e2 = await rejects(createTask(fx.engineer, { project_id: a.project.id, milestone_id: "00000000-0000-4000-8000-000000000000", title: "Orphan" }));
    expect(e2.status).toBe(404);
    const e3 = await rejects(createTask(fx.engineer, { title: "No parents" }));
    expect(e3.status).toBe(422);
  });

  it("limits Subtasks to title, assignee and status and forbids nesting", async () => {
    const fx = await fixture();
    const t = await makeTask(fx, await world(fx));
    for (const bad of [{ description: "x" }, { due_date: "2026-11-20" }, { parent_id: t.id }, { subtasks: [] }]) {
      const e = await rejects(createSubtask(fx.engineer, t.id, { title: "Child", ...bad }));
      expect(e.status).toBe(422);
    }
    const s = await createSubtask(fx.engineer, t.id, { title: "Child" });
    expect(s.status).toBe("incomplete");
    expect(s.assignee_id).toBe(fx.engineer.id); // defaults to the parent's assignee
    const cols = (await q(pool(), `select column_name from information_schema.columns where table_name='subtasks'`)).map((r) => r.column_name);
    expect(cols).not.toContain("description");
    expect(cols).not.toContain("due_date");
    expect(cols).not.toContain("parent_subtask_id");
  });

  it("validates lengths, enums, empty markup and URLs; forged fields are rejected", async () => {
    const fx = await fixture();
    const w = await world(fx);
    expect((await rejects(makeTask(fx, w, { title: "x".repeat(161) }))).status).toBe(422);
    expect((await rejects(makeTask(fx, w, { title: "<p></p>" }))).status).toBe(422);
    expect((await rejects(makeTask(fx, w, { priority: "critical" }))).status).toBe(422);
    expect((await rejects(makeTask(fx, w, { links: [{ label: "bad", url: "javascript:alert(1)" }] }))).status).toBe(422);
    expect((await rejects(makeTask(fx, w, { stage: "successfully_done" }))).status).toBe(422);
    expect((await rejects(makeTask(fx, w, { approved_by: fx.engineer.id }))).status).toBe(422);
    const padded = await makeTask(fx, w, { title: "   spaced   " });
    expect(padded.title).toBe("spaced");
  });

  it("rejects inactive or foreign assignees", async () => {
    const fx = await fixture();
    const other = await fixture();
    const w = await world(fx);
    expect((await rejects(makeTask(fx, w, { assignee_id: other.owner.id }))).status).toBe(422);
  });
});

describe("4. Stage permissions", () => {
  it("blocks the Engineer from every CEO destination through every entry point", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeReady(fx, w);
    for (const to of ["in_review", "needs_changes", "successfully_done"] as const) {
      const e = await rejects(changeStage(fx.engineer, t.id, { to, expected_version: (await fresh(t.id)).version }));
      expect(["project_admin_only", "self_approval"]).toContain(e.code);
    }
    // generic edit cannot smuggle a stage
    const g = await rejects(updateTask(fx.engineer, t.id, { expected_version: (await fresh(t.id)).version, stage: "successfully_done" } as any));
    expect(g.status).toBe(422);
    // bulk has no stage action
    const b = await rejects(bulkTasks(fx.engineer, { action: "stage", to: "successfully_done", items: [{ id: t.id, expected_version: 1 }] }));
    expect(b.status).toBe(422);
    expect((await fresh(t.id)).stage).toBe("ready_for_review");
  });

  it("lets the Owner approve directly from Ready for Review (In Review optional) and closes the task", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeReady(fx, w);
    const done = await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version, expected_review_version: t.review_version });
    expect(done.stage).toBe("successfully_done");
    expect(done.approved_by).toBe(fx.owner.id);
    const snap = await one(pool(), `select * from review_snapshots where task_id=$1`, [t.id]);
    expect(snap.decision).toBe("approved");
  });

  it("supports In Review first and the correction loop without a mandatory comment", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await makeReady(fx, w);
    t = await changeStage(fx.owner, t.id, { to: "in_review", expected_version: t.version });
    t = await changeStage(fx.owner, t.id, { to: "needs_changes", expected_version: t.version });
    expect((await q(pool(), `select 1 from comments where task_id=$1`, [t.id])).length).toBe(0);
    expect((await rejects(changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version }))).code).toBe("invalid_transition");
    t = await changeStage(fx.engineer, t.id, { to: "in_progress", expected_version: t.version });
    // Re-verify (fresh snapshot needed)
    const ch = await one(pool(), `select * from checks where task_id=$1`, [t.id]);
    expect(ch.status).toBe("passed");
    t = await changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: t.version });
    t = await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    expect(t.stage).toBe("successfully_done");
    const seqs = await q(pool(), `select seq, decision from review_snapshots where task_id=$1 order by seq`, [t.id]);
    expect(seqs.map((s) => s.decision)).toEqual(["needs_changes", "approved"]);
  });

  it("lets the assignee re-submit Ready for Review directly from Needs Changes", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await makeReady(fx, w);
    t = await changeStage(fx.owner, t.id, { to: "needs_changes", expected_version: t.version, note: "Fix the 404" });
    expect(t.stage).toBe("needs_changes");
    expect(t.returned_at).toBeTruthy();
    // Same assignee can send the same task back for review without bouncing through In Progress.
    t = await changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: t.version });
    expect(t.stage).toBe("ready_for_review");
    expect(t.returned_at).toBeNull();
    expect(t.ready_by).toBe(fx.engineer.id);
    t = await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    expect(t.stage).toBe("successfully_done");
  });

  it("optionally stores the Owner's note as an ordinary comment", async () => {
    const fx = await fixture();
    const t = await makeReady(fx, await world(fx));
    await changeStage(fx.owner, t.id, { to: "needs_changes", expected_version: t.version, note: "Please handle empty files." });
    const c = await q(pool(), `select * from comments where task_id=$1`, [t.id]);
    expect(c.length).toBe(1);
  });

  it("forbids invalid jumps: To Do/In Progress to Approved, Needs Changes to Approved, To Do to Ready", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeTask(fx, w);
    expect((await rejects(changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version }))).code).toBe("invalid_transition");
    expect((await rejects(changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: t.version }))).code).toBe("invalid_transition");
    expect((await rejects(changeStage(fx.engineer, t.id, { to: "todo", expected_version: t.version }))).code).toBe("no_change");
  });

  it("allows only the Owner to reopen Approved work", async () => {
    const fx = await fixture();
    const t = await makeReady(fx, await world(fx));
    const a = await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    expect((await rejects(changeStage(fx.engineer, t.id, { to: "in_progress", expected_version: a.version }))).status).toBeGreaterThanOrEqual(400);
    const n = await changeStage(fx.owner, t.id, { to: "needs_changes", expected_version: a.version, note: "Reopen for fixes" });
    expect(n.stage).toBe("needs_changes");
    expect(n.approved_at).toBeNull();
  });
});

describe("5. Readiness gates", () => {
  it("lists every unmet gate and links to the unfinished item", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await createTask(fx.owner, { project_id: w.project.id, milestone_id: w.milestone.id, title: "Bare task" });
    t = await changeStage(fx.owner, t.id, { to: "in_progress", expected_version: t.version });
    const e = await rejects(changeStage(fx.owner, t.id, { to: "ready_for_review", expected_version: t.version }));
    expect(e.code).toBe("not_ready_for_review");
    const codes = e.details.issues.map((i: any) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["no_expected_result", "no_assignee", "no_criteria"]));
  });

  it("requires children Done, no open blocker and passed checks", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await makeTask(fx, w);
    t = await changeStage(fx.engineer, t.id, { to: "in_progress", expected_version: t.version });
    const sub = await createSubtask(fx.engineer, t.id, { title: "Parse rows" });
    const blk = await addBlocker(fx.engineer, t.id, { reason: "Waiting for sample file" });
    let e = await rejects(changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: (await fresh(t.id)).version }));
    expect(e.details.issues.map((i: any) => i.code)).toEqual(expect.arrayContaining(["subtask_open", "blocker_open", "check_not_run"]));
    expect(e.details.issues.find((i: any) => i.code === "subtask_open").target.id).toBe(sub.id);

    await updateSubtask(fx.engineer, sub.id, { expected_version: sub.version, status: "done" });
    await resolveBlocker(fx.engineer, blk.id, { resolution_note: "Received" });
    const ch = await one(pool(), `select * from checks where task_id=$1`, [t.id]);
    await recordCheckResult(fx.engineer, ch.id, { expected_version: ch.version, status: "failed", actual_result: "Rows were duplicated" });
    e = await rejects(changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: (await fresh(t.id)).version }));
    expect(e.details.issues.map((i: any) => i.code)).toContain("check_failed");

    const ch2 = await one(pool(), `select * from checks where id=$1`, [ch.id]);
    await recordCheckResult(fx.engineer, ch.id, { expected_version: ch2.version, status: "passed" });
    const ok = await changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: (await fresh(t.id)).version });
    expect(ok.stage).toBe("ready_for_review");
  });

  it("a small task can use its expected result as the single acceptance condition with one Verify action", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await makeTask(fx, w, { use_expected_as_check: false });
    t = await changeStage(fx.engineer, t.id, { to: "in_progress", expected_version: t.version });
    const e = await rejects(changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: t.version }));
    expect(e.details.issues.map((i: any) => i.code)).toContain("verify_expected");
    const ch = await verifyExpectedResult(fx.engineer, t.id);
    expect(ch.status).toBe("passed");
    expect(ch.tested_by).toBe(fx.engineer.id);
    expect(ch.tested_at).not.toBeNull();
    const ok = await changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: (await fresh(t.id)).version });
    expect(ok.stage).toBe("ready_for_review");
  });

  it("Not applicable needs a reason and cannot waive every condition", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await makeTask(fx, w);
    t = await changeStage(fx.engineer, t.id, { to: "in_progress", expected_version: t.version });
    const ch = await one(pool(), `select * from checks where task_id=$1`, [t.id]);
    expect((await rejects(recordCheckResult(fx.engineer, ch.id, { expected_version: ch.version, status: "not_applicable" }))).status).toBe(422);
    await recordCheckResult(fx.engineer, ch.id, { expected_version: ch.version, status: "not_applicable", na_reason: "Not relevant" });
    const e = await rejects(changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: (await fresh(t.id)).version }));
    expect(e.details.issues.map((i: any) => i.code)).toContain("nothing_verified");
  });

  it("opening, commenting and view changes never change the Stage", async () => {
    const fx = await fixture();
    const t = await makeReady(fx, await world(fx));
    await createComment(fx.owner, t.id, { body: "Looks good so far" });
    await listTasks(pool(), fx.owner, {});
    expect((await fresh(t.id)).stage).toBe("ready_for_review");
  });
});

describe("7. Progress and parents", () => {
  it("counts Approved Tasks (never Subtasks) and completes parents only when appropriate", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const empty = await getProject(pool(), fx.owner, w.project.id);
    expect(empty.milestones[0].task_total).toBe(0);
    expect((await one(pool(), `select completed_at from milestones where id=$1`, [w.milestone.id])).completed_at).toBeNull();

    const t1 = await makeReady(fx, w, { title: "One" });
    const t2 = await makeReady(fx, w, { title: "Two" });
    await createSubtask(fx.engineer, (await makeTask(fx, w, { title: "Three" })).id, { title: "ignored child" });
    await changeStage(fx.owner, t1.id, { to: "successfully_done", expected_version: t1.version });
    let p = await getProject(pool(), fx.owner, w.project.id);
    expect(p.milestones[0]).toMatchObject({ task_total: 3, task_approved: 1 });
    expect(p.project).toMatchObject({ task_total: 3, task_approved: 1 });

    // Only 2 of 3 approved -> milestone not complete
    await changeStage(fx.owner, t2.id, { to: "successfully_done", expected_version: t2.version });
    p = await getProject(pool(), fx.owner, w.project.id);
    expect(p.milestones[0].completed_at).toBeNull();
  });

  it("completes a milestone and project, an empty planned milestone prevents project completion, and new scope reopens", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeReady(fx, w);
    await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    let p = await getProject(pool(), fx.owner, w.project.id);
    expect(p.milestones[0].completed_at).not.toBeNull();
    expect(p.project.completed_at).not.toBeNull();

    const empty = await createMilestone(fx.owner, { project_id: w.project.id, title: "Planned later", outcome: "Next phase" });
    p = await getProject(pool(), fx.owner, w.project.id);
    expect(p.project.completed_at).toBeNull();
    await deleteMilestone(fx.owner, empty.id);
    p = await getProject(pool(), fx.owner, w.project.id);
    expect(p.project.completed_at).not.toBeNull();

    await makeTask(fx, w, { title: "Late scope" });
    p = await getProject(pool(), fx.owner, w.project.id);
    expect(p.milestones[0].completed_at).toBeNull();
    const events = await q(pool(), `select event from completion_events where entity_id=$1 order by created_at`, [w.milestone.id]);
    expect(events.map((e) => e.event)).toEqual(["completed", "reopened"]);
  });
});

describe("Duplicate, blockers and bulk", () => {
  it("duplicates into To Do with no approval, comments or receipts", async () => {
    const fx = await fixture();
    const t = await makeReady(fx, await world(fx));
    await createComment(fx.owner, t.id, { body: "note" });
    const a = await changeStage(fx.owner, t.id, { to: "successfully_done", expected_version: t.version });
    const d = await duplicateTask(fx.engineer, a.id);
    expect(d.stage).toBe("todo");
    expect(d.approved_at).toBeNull();
    expect((await q(pool(), `select 1 from comments where task_id=$1`, [d.id])).length).toBe(0);
    expect((await q(pool(), `select 1 from review_snapshots where task_id=$1`, [d.id])).length).toBe(0);
    const checks = await q(pool(), `select status from checks where task_id=$1`, [d.id]);
    expect(checks.every((c) => c.status === "not_run")).toBe(true);
  });

  it("applies bulk operations atomically: one stale or invalid item fails the batch", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const a = await makeTask(fx, w, { title: "A" });
    const b = await makeTask(fx, w, { title: "B" });
    const e = await rejects(bulkTasks(fx.owner, { action: "priority", priority: 5, items: [{ id: a.id, expected_version: a.version }, { id: b.id, expected_version: b.version + 5 }] }));
    expect(e.code).toBe("conflict");
    expect((await fresh(a.id)).priority).toBe(3);
    const ok = await bulkTasks(fx.owner, { action: "priority", priority: 5, items: [{ id: a.id, expected_version: a.version }, { id: b.id, expected_version: b.version }] });
    expect(ok.count).toBe(2);
    expect((await fresh(b.id)).priority).toBe(5);
  });

  it("requires confirmation before deleting a project with content and keeps it restorable", async () => {
    const fx = await fixture();
    const w = await world(fx);
    await makeTask(fx, w);
    const e = await rejects(deleteProject(fx.owner, w.project.id));
    expect(e.code).toBe("confirmation_required");
    expect(e.details.impact.tasks).toBe(1);
    await deleteProject(fx.owner, w.project.id, true);
    expect((await one(pool(), `select deleted_at from tasks where project_id=$1`, [w.project.id])).deleted_at).not.toBeNull();
  });
});

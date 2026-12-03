import { describe, expect, it } from "vitest";
import { pool, one, tx } from "@/lib/server/db";
import { hashPassword, rowToActor } from "@/lib/server/auth";
import { addProjectMember } from "@/lib/server/authz";
import { todaySummary } from "@/lib/server/readmodels";
import { createProject, createMilestone } from "@/lib/server/services/projects";
import { createTask } from "@/lib/server/services/tasks";
import { upsertDepartmentMember } from "@/lib/server/services/departments";
import { fixture, makeTask, world, TEST_PASSWORD } from "./helpers";

async function setOverdue(taskId: string, stage = "in_progress") {
  await pool().query(
    `update tasks
        set due_date = (now() at time zone 'Africa/Cairo')::date - 3,
            stage = $2
      where id = $1`,
    [taskId, stage],
  );
}

describe("todaySummary visibility", () => {
  it("hides other projects' counts and milestones from a member, hides others' needs-attention even in a shared project, and lets Super Admin see all", async () => {
    const fx = await fixture();
    const shared = await world(fx, { prefix: "SHR" });

    const otherRow = await one(
      pool(),
      `insert into members (workspace_id, display_name, email, role, state, password_hash)
       values ($1,'Other Member',$2,'employee','active',$3) returning *`,
      [fx.workspaceId, `other-${Date.now()}@test.local`, await hashPassword(TEST_PASSWORD)],
    );
    const other = rowToActor(otherRow);
    await upsertDepartmentMember(fx.owner, fx.departmentId, { member_id: other.id });
    await tx(async (c) => {
      await addProjectMember(c, shared.project.id, other.id, "member");
    });

    const mineOverdue = await makeTask(fx, shared, { title: "My overdue", assignee_id: fx.engineer.id });
    await setOverdue(mineOverdue.id);

    const theirOverdue = await makeTask(fx, shared, { title: "Their overdue", assignee_id: other.id });
    await setOverdue(theirOverdue.id);

    const sharedReview = await makeTask(fx, shared, { title: "Shared review", assignee_id: other.id });
    await pool().query(`update tasks set stage='in_progress' where id=$1`, [sharedReview.id]);

    const hidden = await createProject(fx.owner, {
      name: "Secret Project",
      type: "internal_software",
      purpose: "Hidden from regular members",
      key_prefix: "HID",
      sprint_id: shared.sprint.id,
      department_id: fx.departmentId,
    });
    const hiddenMs = await createMilestone(fx.owner, {
      project_id: hidden.id,
      title: "Secret goal",
      outcome: "Must not leak to members without access",
    });
    const hiddenReview = await createTask(fx.owner, {
      project_id: hidden.id,
      milestone_id: hiddenMs.id,
      title: "Hidden review",
      expected_result: "ok",
      assignee_id: fx.owner.id,
      use_expected_as_check: true,
    });
    await pool().query(`update tasks set stage='in_progress' where id=$1`, [hiddenReview.id]);

    const hiddenOverdue = await createTask(fx.owner, {
      project_id: hidden.id,
      milestone_id: hiddenMs.id,
      title: "Hidden overdue",
      expected_result: "ok",
      assignee_id: fx.owner.id,
      use_expected_as_check: true,
    });
    await setOverdue(hiddenOverdue.id);

    const hiddenProgress = await createTask(fx.owner, {
      project_id: hidden.id,
      milestone_id: hiddenMs.id,
      title: "Hidden in progress",
      expected_result: "ok",
      assignee_id: fx.owner.id,
      use_expected_as_check: true,
    });
    await pool().query(`update tasks set stage='in_progress' where id=$1`, [hiddenProgress.id]);

    const memberView = await todaySummary(pool(), fx.engineer);
    const adminView = await todaySummary(pool(), fx.owner);

    expect(memberView.counts.in_progress).toBe(3);
    expect(adminView.counts.in_progress).toBe(6);
    expect(memberView).not.toHaveProperty("review_work");
    expect(adminView.counts).not.toHaveProperty("ready_for_review");

    const memberProjectIds = memberView.current_milestones.map((m: { project_id: string }) => m.project_id);
    const adminProjectIds = adminView.current_milestones.map((m: { project_id: string }) => m.project_id);
    expect(memberProjectIds).toContain(shared.project.id);
    expect(memberProjectIds).not.toContain(hidden.id);
    expect(adminProjectIds).toContain(shared.project.id);
    expect(adminProjectIds).toContain(hidden.id);

    const memberAttn = memberView.needs_attention.map((t: { id: string }) => t.id);
    expect(memberAttn).toContain(mineOverdue.id);
    expect(memberAttn).not.toContain(theirOverdue.id);
    expect(memberAttn).not.toContain(hiddenOverdue.id);

    const adminAttn = adminView.needs_attention.map((t: { id: string }) => t.id);
    expect(adminAttn).toContain(mineOverdue.id);
    expect(adminAttn).toContain(theirOverdue.id);
    expect(adminAttn).toContain(hiddenOverdue.id);
  });
});

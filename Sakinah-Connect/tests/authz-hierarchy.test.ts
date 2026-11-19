import { describe, it, expect } from "vitest";
import { TRANSITIONS, PRIORITIES, STAGES, SPRINT_STATUSES } from "@/lib/shared/constants";
import { isAdminRole, isSuperAdmin, canManageWorkspace } from "@/lib/shared/roles";
import { pool, one, tx } from "@/lib/server/db";
import { createProject, createMilestone } from "@/lib/server/services/projects";
import { createSprint } from "@/lib/server/services/sprints";
import { createDepartment, setDepartmentAdmin } from "@/lib/server/services/departments";
import { createTask, changeStage } from "@/lib/server/services/tasks";
import { addProjectMember } from "@/lib/server/authz";
import { listProjects, listTasks } from "@/lib/server/readmodels";
import { fixture, rejects, world, makeReady } from "./helpers";

describe("hierarchy constants", () => {
  it("uses successfully_done and numeric priorities", () => {
    expect(STAGES).toContain("successfully_done");
    expect(STAGES).not.toContain("approved");
    expect(PRIORITIES).toEqual([5, 3, 1]);
    expect(SPRINT_STATUSES).toEqual(["planning", "current", "closed"]);
  });

  it("blocks manager global bypass helpers", () => {
    expect(isSuperAdmin("super_admin")).toBe(true);
    expect(isSuperAdmin("manager")).toBe(false);
    expect(isAdminRole("manager")).toBe(false);
    expect(canManageWorkspace("manager")).toBe(false);
    expect(canManageWorkspace("super_admin")).toBe(true);
  });

  it("encodes adminOnly transitions for review destinations", () => {
    expect(TRANSITIONS.in_review?.successfully_done?.adminOnly).toBe(true);
    expect(TRANSITIONS.todo?.in_progress?.adminOnly).toBe(false);
    expect(TRANSITIONS.successfully_done?.in_progress?.reopen).toBe(true);
  });
});

describe("membership isolation", () => {
  it("keeps department membership from exposing another department's projects", async () => {
    const fx = await fixture();
    const deptB = await createDepartment(fx.owner, { name: "Finance" });
    await setDepartmentAdmin(fx.owner, deptB.id, fx.engineer.id, true);

    const sprintA = await createSprint(fx.owner, {
      name: "Sprint A",
      included_department_ids: [fx.departmentId],
      admin_ids: [fx.owner.id],
      starts_on: "2026-01-01",
      ends_on: "2026-01-14",
    });
    await pool().query(`update sprints set status='current' where id=$1`, [sprintA.id]);
    const projectA = await createProject(fx.owner, {
      name: "Secret A",
      type: "internal_software",
      purpose: "A only",
      key_prefix: "SA",
      sprint_id: sprintA.id,
      department_id: fx.departmentId,
    });

    const sprintB = await createSprint(fx.engineer, {
      name: "Sprint B",
      included_department_ids: [deptB.id],
      admin_ids: [fx.engineer.id],
      starts_on: "2026-01-15",
      ends_on: "2026-01-28",
    });
    await pool().query(`update sprints set status='planning' where id=$1`, [sprintA.id]);
    await pool().query(`update sprints set status='current' where id=$1`, [sprintB.id]);
    const projectB = await createProject(fx.engineer, {
      name: "Secret B",
      type: "internal_software",
      purpose: "B only",
      key_prefix: "SB",
      sprint_id: sprintB.id,
      department_id: deptB.id,
    });

    const listB = await listProjects(pool(), fx.engineer, {});
    expect(listB.items.find((p: any) => p.id === projectA.id)).toBeUndefined();
    expect(listB.items.find((p: any) => p.id === projectB.id)).toBeTruthy();

    const mutate = await rejects(
      createMilestone(fx.engineer, { project_id: projectA.id, title: "Leak", outcome: "Should fail" }),
    );
    expect(mutate.status).toBeGreaterThanOrEqual(400);

    const tasksA = await listTasks(pool(), fx.engineer, { project_id: projectA.id });
    expect(tasksA.total).toBe(0);
  });

  it("blocks self-approval and closed sprint mutations", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeReady(fx, w);
    await changeStage(fx.owner, t.id, { to: "in_review", expected_version: t.version });
    const inReview = await one(pool(), `select * from tasks where id=$1`, [t.id]);
    const self = await rejects(
      changeStage(fx.engineer, inReview.id, {
        to: "successfully_done",
        expected_version: inReview.version,
        expected_review_version: inReview.review_version,
      }),
    );
    expect(self.code).toBe("self_approval");

    await changeStage(fx.owner, inReview.id, {
      to: "successfully_done",
      expected_version: inReview.version,
      expected_review_version: inReview.review_version,
    });

    await pool().query(`update sprints set status='closed', closed_at=now() where id=$1`, [w.sprint.id]);
    const closed = await rejects(
      createTask(fx.engineer, {
        project_id: w.project.id,
        milestone_id: w.milestone.id,
        title: "After close",
        expected_result: "x",
        assignee_id: fx.engineer.id,
        use_expected_as_check: true,
      }),
    );
    expect(closed.code === "sprint_closed" || closed.status === 403).toBe(true);
  });

  it("adds sprint membership when adding a project member", async () => {
    const fx = await fixture();
    const w = await world(fx);
    await tx(async (c) => {
      await addProjectMember(c, w.project.id, fx.engineer.id, "member");
    });
    const sm = await one(
      pool(),
      `select 1 as ok from sprint_members where sprint_id=$1 and member_id=$2`,
      [w.sprint.id, fx.engineer.id],
    );
    expect(sm.ok).toBe(1);
  });
});

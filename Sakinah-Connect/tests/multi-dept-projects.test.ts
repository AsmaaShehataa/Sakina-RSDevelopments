import { describe, it, expect } from "vitest";
import { pool, one, tx } from "@/lib/server/db";
import { hashPassword, rowToActor } from "@/lib/server/auth";
import { createProject, createMilestone, updateProject } from "@/lib/server/services/projects";
import { createSprint } from "@/lib/server/services/sprints";
import { createDepartment, setDepartmentAdmin, upsertDepartmentMember } from "@/lib/server/services/departments";
import { createTask, updateTask } from "@/lib/server/services/tasks";
import {
  addProjectMember,
  assertEligibleProjectMember,
  canViewProject,
  isProjectAdministrator,
} from "@/lib/server/authz";
import { addProjectMemberRoute } from "@/lib/server/services/project-requests";
import { listProjects, getProject } from "@/lib/server/readmodels";
import { fixture, rejects, TEST_PASSWORD } from "./helpers";

describe("multi-department project collaboration", () => {
  it("allows invite/assign from collaborating dept and blocks outsiders", async () => {
    const fx = await fixture();
    const hr = await createDepartment(fx.owner, { name: "HR Collab" });
    const marketing = await createDepartment(fx.owner, { name: "Marketing Out" });

    const hrPerson = await one(
      pool(),
      `insert into members (workspace_id, display_name, email, role, state, password_hash)
       values ($1,'HR Person',$2,'employee','active',$3) returning *`,
      [fx.workspaceId, `hr-${Date.now()}@test.local`, await hashPassword(TEST_PASSWORD)],
    );
    const mktPerson = await one(
      pool(),
      `insert into members (workspace_id, display_name, email, role, state, password_hash)
       values ($1,'Mkt Person',$2,'employee','active',$3) returning *`,
      [fx.workspaceId, `mkt-${Date.now()}@test.local`, await hashPassword(TEST_PASSWORD)],
    );
    await upsertDepartmentMember(fx.owner, hr.id, { member_id: hrPerson.id });
    await upsertDepartmentMember(fx.owner, marketing.id, { member_id: mktPerson.id });

    const sprint = await createSprint(fx.owner, {
      name: "Multi dept sprint",
      included_department_ids: [fx.departmentId, hr.id, marketing.id],
      admin_ids: [fx.owner.id],
      starts_on: "2026-02-01",
      ends_on: "2026-02-14",
    });
    await pool().query(`update sprints set status='current' where id=$1`, [sprint.id]);

    const project = await createProject(fx.owner, {
      name: "HR System",
      type: "internal_software",
      purpose: "Eng owns; HR collaborates",
      key_prefix: "HRS",
      sprint_id: sprint.id,
      department_id: fx.departmentId,
      collaborating_department_ids: [hr.id],
      assignments: [{ member_id: fx.engineer.id, role: "member" }],
    });

    const collabs = await pool().query(
      `select department_id from project_participating_departments where project_id=$1`,
      [project.id],
    );
    expect(collabs.rows.map((r: any) => r.department_id)).toEqual([hr.id]);

    await addProjectMemberRoute(fx.owner, project.id, { member_id: hrPerson.id, role: "member" });
    const onProject = await one(
      pool(),
      `select 1 as ok from project_members where project_id=$1 and member_id=$2`,
      [project.id, hrPerson.id],
    );
    expect(onProject.ok).toBe(1);

    const blocked = await rejects(assertEligibleProjectMember(pool(), project.id, mktPerson.id));
    expect(blocked.status).toBeGreaterThanOrEqual(400);

    const inviteBlocked = await rejects(
      addProjectMemberRoute(fx.owner, project.id, { member_id: mktPerson.id, role: "member" }),
    );
    expect(inviteBlocked.status).toBeGreaterThanOrEqual(400);

    const ms = await createMilestone(fx.owner, {
      project_id: project.id,
      title: "Onboarding",
      outcome: "Flows ready",
    });
    const task = await createTask(fx.owner, {
      project_id: project.id,
      milestone_id: ms.id,
      title: "HR form",
      expected_result: "Form works",
      assignee_id: hrPerson.id,
      use_expected_as_check: true,
    });
    expect(task.assignee_id).toBe(hrPerson.id);

    const badAssign = await rejects(
      createTask(fx.owner, {
        project_id: project.id,
        milestone_id: ms.id,
        title: "Leak",
        expected_result: "no",
        assignee_id: mktPerson.id,
        use_expected_as_check: true,
      }),
    );
    expect(badAssign.status).toBeGreaterThanOrEqual(400);
  });

  it("gives collaborating dept admin visibility and limited task management", async () => {
    const fx = await fixture();
    const hr = await createDepartment(fx.owner, { name: "HR Team" });
    const hrAdminRow = await one(
      pool(),
      `insert into members (workspace_id, display_name, email, role, state, password_hash)
       values ($1,'HR Admin',$2,'employee','active',$3) returning *`,
      [fx.workspaceId, `hrad-${Date.now()}@test.local`, await hashPassword(TEST_PASSWORD)],
    );
    const hrStaffRow = await one(
      pool(),
      `insert into members (workspace_id, display_name, email, role, state, password_hash)
       values ($1,'HR Staff',$2,'employee','active',$3) returning *`,
      [fx.workspaceId, `hrst-${Date.now()}@test.local`, await hashPassword(TEST_PASSWORD)],
    );
    await setDepartmentAdmin(fx.owner, hr.id, hrAdminRow.id, true);
    await upsertDepartmentMember(fx.owner, hr.id, { member_id: hrStaffRow.id });
    const hrAdmin = rowToActor(hrAdminRow);

    const sprint = await createSprint(fx.owner, {
      name: "Collab visibility sprint",
      included_department_ids: [fx.departmentId, hr.id],
      admin_ids: [fx.owner.id],
      starts_on: "2026-03-01",
      ends_on: "2026-03-14",
    });
    await pool().query(`update sprints set status='current' where id=$1`, [sprint.id]);

    const project = await createProject(fx.owner, {
      name: "Shared Build",
      type: "internal_software",
      purpose: "Cross-dept",
      key_prefix: "SHB",
      sprint_id: sprint.id,
      department_id: fx.departmentId,
      collaborating_department_ids: [hr.id],
      assignments: [{ member_id: fx.engineer.id, role: "member" }],
    });

    // Not on project_members, but can view as collab dept admin
    const pm = await pool().query(`select 1 from project_members where project_id=$1 and member_id=$2`, [
      project.id,
      hrAdmin.id,
    ]);
    expect(pm.rowCount).toBe(0);
    expect(await canViewProject(pool(), hrAdmin, project.id)).toBe(true);
    expect(await isProjectAdministrator(pool(), hrAdmin, project.id)).toBe(false);

    const listed = await listProjects(pool(), hrAdmin, {});
    expect(listed.items.find((p: any) => p.id === project.id)).toBeTruthy();
    const detail = await getProject(pool(), hrAdmin, project.id);
    expect(detail.project.id).toBe(project.id);

    const ms = await createMilestone(fx.owner, {
      project_id: project.id,
      title: "HR slice",
      outcome: "Done",
    });
    await tx(async (c) => {
      await addProjectMember(c, project.id, hrStaffRow.id, "member");
    });
    let task = await createTask(fx.owner, {
      project_id: project.id,
      milestone_id: ms.id,
      title: "Staff task",
      expected_result: "ok",
      assignee_id: hrStaffRow.id,
      use_expected_as_check: true,
    });

    // Collab admin can reassign their own person's task within their dept
    task = await updateTask(hrAdmin, task.id, {
      expected_version: task.version,
      assignee_id: hrAdmin.id,
    });
    expect(task.assignee_id).toBe(hrAdmin.id);

    // Cannot take over Eng person's task
    const engTask = await createTask(fx.owner, {
      project_id: project.id,
      milestone_id: ms.id,
      title: "Eng task",
      expected_result: "ok",
      assignee_id: fx.engineer.id,
      use_expected_as_check: true,
    });
    const blocked = await rejects(
      updateTask(hrAdmin, engTask.id, {
        expected_version: engTask.version,
        priority: 5,
      }),
    );
    expect(blocked.code).toBe("assignee_or_admin_only");

    // Cannot edit project settings
    const settingsBlocked = await rejects(
      updateProject(hrAdmin, project.id, {
        expected_version: project.version,
        purpose: "Hijack",
      }),
    );
    expect(settingsBlocked.status).toBeGreaterThanOrEqual(400);
  });
});

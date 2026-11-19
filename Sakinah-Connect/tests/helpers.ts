import crypto from "node:crypto";
import { pool, q, one, tx } from "@/lib/server/db";
import { createWorkspaceWithOwner } from "@/lib/server/bootstrap";
import { hashPassword, rowToActor, type Actor } from "@/lib/server/auth";
import { createProject, createMilestone } from "@/lib/server/services/projects";
import { createSprint } from "@/lib/server/services/sprints";
import { createTask } from "@/lib/server/services/tasks";
import { createSubtask, updateSubtask } from "@/lib/server/services/subtasks";
import { changeStage } from "@/lib/server/services/tasks";
import { recordCheckResult } from "@/lib/server/services/checks";
import { addProjectMember } from "@/lib/server/authz";

export type Fx = { workspaceId: string; owner: Actor; engineer: Actor; ownerEmail: string; engineerEmail: string; departmentId: string };

const PASSWORD = "correct horse battery";
export const TEST_PASSWORD = PASSWORD;

/** A brand-new isolated workspace with a Super Admin and an Active Employee. */
export async function fixture(): Promise<Fx> {
  const tag = crypto.randomUUID().slice(0, 8);
  const ownerEmail = `owner-${tag}@test.local`;
  const engineerEmail = `eng-${tag}@test.local`;
  const hash = await hashPassword(PASSWORD);
  const r0 = await tx((c) => createWorkspaceWithOwner(c, { name: "Muhammad Nasr", email: ownerEmail, hash }));
  const r = { workspaceId: r0.workspaceId, memberId: r0.ownerId, departmentId: r0.departmentId };
  const eng = await one(
    pool(),
    `update members set email=$2, password_hash=$3, state='active' where workspace_id=$1 and role='employee' returning *`,
    [r.workspaceId, engineerEmail, await hashPassword(PASSWORD)],
  );
  const ownerRow = await one(pool(), `select * from members where id=$1`, [r.memberId]);
  return {
    workspaceId: r.workspaceId,
    owner: rowToActor(ownerRow),
    engineer: rowToActor(eng),
    ownerEmail,
    engineerEmail,
    departmentId: r.departmentId,
  };
}

/** Project -> Milestone under a Current sprint, with the engineer as project member. */
export async function world(fx: Fx, opts: { prefix?: string } = {}) {
  const sprint = await createSprint(fx.owner, {
    name: `Sprint ${opts.prefix ?? "HR"}`,
    included_department_ids: [fx.departmentId],
    admin_ids: [fx.owner.id],
    starts_on: "2026-01-01",
    ends_on: "2026-01-14",
  });
  await pool().query(`update sprints set status='current' where id=$1`, [sprint.id]);
  const project = await createProject(fx.owner, {
    name: "People / HR",
    type: "internal_software",
    purpose: "Attendance and people operations.",
    key_prefix: opts.prefix ?? "HR",
    sprint_id: sprint.id,
    department_id: fx.departmentId,
    assignee_id: fx.engineer.id,
  });
  await tx(async (c) => {
    await addProjectMember(c, project.id, fx.engineer.id, "member");
  });
  const milestone = await createMilestone(fx.owner, {
    project_id: project.id,
    title: "Attendance import",
    outcome: "Attendance can be imported safely.",
  });
  return { project, milestone, sprint };
}

export async function makeTask(fx: Fx, w: { project: any; milestone: any }, over: Record<string, unknown> = {}) {
  return createTask(fx.engineer, {
    project_id: w.project.id,
    milestone_id: w.milestone.id,
    title: "Attendance import preview",
    description: "Preview imported rows before confirming.",
    expected_result: "Valid rows are saved exactly once after confirmation.",
    assignee_id: fx.engineer.id,
    use_expected_as_check: true,
    ...over,
  });
}

/** Drive a task to Ready for Review through the real services. */
export async function makeReady(fx: Fx, w: { project: any; milestone: any }, over: Record<string, unknown> = {}) {
  let t = await makeTask(fx, w, over);
  t = await changeStage(fx.engineer, t.id, { to: "in_progress", expected_version: t.version });
  const checks = await q(pool(), `select * from checks where task_id=$1 and deleted_at is null`, [t.id]);
  for (const ch of checks) await recordCheckResult(fx.engineer, ch.id, { expected_version: ch.version, status: "passed" });
  t = await one(pool(), `select * from tasks where id=$1`, [t.id]);
  t = await changeStage(fx.engineer, t.id, { to: "ready_for_review", expected_version: t.version });
  return t;
}

export const fresh = (id: string) => one(pool(), `select * from tasks where id=$1`, [id]);
export async function rejects(p: Promise<unknown>) {
  try {
    await p;
  } catch (e: any) {
    return e as { status: number; code: string; message: string; details?: any };
  }
  throw new Error("Expected the call to be rejected");
}
export { createSubtask, updateSubtask };

/**
 * Seeds a privacy demo on the current Current (or Planning) sprint:
 * - Sales project + 2 tasks (only Sales people invited)
 * - Engineering project + 2 tasks (Engineering invited)
 * Engineering members only see tasks they are assigned to / collaborate on
 * (sprint admins and Super Admin still see the full board).
 */
import "dotenv/config";
import { pool, closePool, one, q, tx, maybeOne } from "../src/lib/server/db";
import { rowToActor } from "../src/lib/server/auth";
import { createProject, createMilestone } from "../src/lib/server/services/projects";
import { createTask } from "../src/lib/server/services/tasks";
import { createSprint } from "../src/lib/server/services/sprints";
import { addProjectMember, ensureSprintMembership } from "../src/lib/server/authz";

async function ensureDept(workspaceId: string, ownerId: string, name: string, description: string) {
  const existing = await maybeOne(
    pool(),
    `select id, name from departments where workspace_id=$1 and lower(name)=lower($2)`,
    [workspaceId, name],
  );
  if (existing) return existing;
  return one(
    pool(),
    `insert into departments (workspace_id, name, description, created_by)
     values ($1,$2,$3,$4) returning id, name`,
    [workspaceId, name, description, ownerId],
  );
}

async function ensureMemberInDept(departmentId: string, memberId: string, isAdmin = false) {
  await pool().query(
    `insert into department_members (department_id, member_id, is_primary, is_admin)
     values ($1,$2,false,$3)
     on conflict (department_id, member_id) do update set is_admin = excluded.is_admin`,
    [departmentId, memberId, isAdmin],
  );
}

async function main() {
  const ownerRow = await one(
    pool(),
    `select * from members where role='super_admin' and state='active' order by created_at limit 1`,
  );
  const owner = rowToActor(ownerRow);
  const workspaceId = owner.workspaceId;

  const sales = await ensureDept(workspaceId, owner.id, "Sales", "Sales department");
  const engineering = await ensureDept(workspaceId, owner.id, "Engineering", "Engineering department");

  // Prefer an existing engineering employee; otherwise any non-owner employee.
  let eng = await maybeOne(
    pool(),
    `select m.* from members m
       join department_members dm on dm.member_id=m.id and dm.department_id=$1
      where m.workspace_id=$2 and m.state='active' and m.role='employee'
      order by m.created_at limit 1`,
    [engineering.id, workspaceId],
  );
  if (!eng) {
    eng = await maybeOne(
      pool(),
      `select * from members where workspace_id=$1 and state='active' and role='employee' order by created_at limit 1`,
      [workspaceId],
    );
  }
  if (!eng) throw new Error("Need at least one active employee to act as Engineering.");

  await ensureMemberInDept(engineering.id, eng.id, false);
  // Owner in both depts as admin so they can create/manage.
  await ensureMemberInDept(sales.id, owner.id, true);
  await ensureMemberInDept(engineering.id, owner.id, true);

  // Sales-only person (optional): create if missing demo sales user email not taken.
  let salesPerson = await maybeOne(
    pool(),
    `select m.* from members m
       join department_members dm on dm.member_id=m.id and dm.department_id=$1
      where m.workspace_id=$2 and m.state='active' and m.id <> $3
      order by m.created_at limit 1`,
    [sales.id, workspaceId, eng.id],
  );
  if (!salesPerson) {
    // Use owner as sales assignee when no dedicated sales employee exists.
    salesPerson = ownerRow;
  } else {
    await ensureMemberInDept(sales.id, salesPerson.id, false);
  }

  // Use current sprint, or create one under Engineering managing both depts.
  let sprint = await maybeOne(
    pool(),
    `select * from sprints where workspace_id=$1 and deleted_at is null and status='current' order by created_at desc limit 1`,
    [workspaceId],
  );
  if (!sprint) {
    sprint = await createSprint(owner, {
      name: "Privacy Demo Sprint",
      included_department_ids: [engineering.id, sales.id],
      admin_ids: [owner.id],
      starts_on: "2026-11-01",
      ends_on: "2026-11-30",
    });
    await pool().query(`update sprints set status='current' where id=$1`, [sprint.id]);
    sprint = await one(pool(), `select * from sprints where id=$1`, [sprint.id]);
  } else {
    // Ensure both departments participate and both people are sprint members.
    await pool().query(
      `insert into sprint_participating_departments (sprint_id, department_id)
       values ($1,$2), ($1,$3) on conflict do nothing`,
      [sprint.id, engineering.id, sales.id],
    );
  }

  await tx(async (c) => {
    await ensureSprintMembership(c, sprint.id, owner.id);
    await ensureSprintMembership(c, sprint.id, eng.id);
    if (salesPerson.id !== owner.id) await ensureSprintMembership(c, sprint.id, salesPerson.id);
  });

  const tag = Date.now().toString(36).slice(-4).toUpperCase();
  const salesPrefix = `S${tag}`.slice(0, 6);
  const engPrefix = `E${tag}`.slice(0, 6);

  // Reuse existing demo projects if present on this sprint.
  let salesProject = await maybeOne(
    pool(),
    `select * from projects where workspace_id=$1 and sprint_id=$2 and name=$3 and deleted_at is null`,
    [workspaceId, sprint.id, "Sales Pipeline (Private)"],
  );
  if (!salesProject) {
    salesProject = await createProject(owner, {
      name: "Sales Pipeline (Private)",
      type: "internal_software",
      purpose: "Sales-only CRM follow-ups — Engineering must not see project details.",
      key_prefix: salesPrefix,
      sprint_id: sprint.id,
      department_id: sales.id,
      assignee_id: salesPerson.id === eng.id ? owner.id : salesPerson.id,
    });
  }
  // Engineering must NOT be on the Sales roster.
  await pool().query(`delete from project_members where project_id=$1 and member_id=$2`, [salesProject.id, eng.id]);
  await tx(async (c) => {
    if (salesPerson.id !== eng.id) await addProjectMember(c, salesProject.id, salesPerson.id, "member");
    await addProjectMember(c, salesProject.id, owner.id, "owner");
  });

  let salesMs = await maybeOne(
    pool(),
    `select * from milestones where project_id=$1 and deleted_at is null order by position limit 1`,
    [salesProject.id],
  );
  if (!salesMs) {
    salesMs = await createMilestone(owner, {
      project_id: salesProject.id,
      title: "Q4 outreach",
      outcome: "Pipeline updated weekly.",
    });
  }

  const salesAssignee = salesPerson.id === eng.id ? owner.id : salesPerson.id;
  async function ensureTask(projectId: string, milestoneId: string, title: string, assigneeId: string, priority: 5 | 3 | 1, minutes: number) {
    const existing = await maybeOne(
      pool(),
      `select * from tasks where project_id=$1 and title=$2 and deleted_at is null`,
      [projectId, title],
    );
    if (existing) return existing;
    return createTask(owner, {
      project_id: projectId,
      milestone_id: milestoneId,
      title,
      assignee_id: assigneeId,
      priority,
      estimate_minutes: minutes,
    });
  }

  const salesTask1 = await ensureTask(salesProject.id, salesMs.id, "Call enterprise lead — Acme", salesAssignee, 5, 60);
  const salesTask2 = await ensureTask(salesProject.id, salesMs.id, "Prepare sales deck for demo", salesAssignee, 3, 240);

  let engProject = await maybeOne(
    pool(),
    `select * from projects where workspace_id=$1 and sprint_id=$2 and name=$3 and deleted_at is null`,
    [workspaceId, sprint.id, "Engineering Platform"],
  );
  if (!engProject) {
    engProject = await createProject(owner, {
      name: "Engineering Platform",
      type: "internal_software",
      purpose: "Engineering work visible to Engineering members.",
      key_prefix: engPrefix,
      sprint_id: sprint.id,
      department_id: engineering.id,
      assignee_id: eng.id,
    });
  }
  await tx(async (c) => {
    await addProjectMember(c, engProject.id, eng.id, "member");
  });

  let engMs = await maybeOne(
    pool(),
    `select * from milestones where project_id=$1 and deleted_at is null order by position limit 1`,
    [engProject.id],
  );
  if (!engMs) {
    engMs = await createMilestone(owner, {
      project_id: engProject.id,
      title: "Auth hardening",
      outcome: "Login and session flows are solid.",
    });
  }

  const engTask1 = await ensureTask(engProject.id, engMs.id, "Fix session cookie refresh", eng.id, 5, 120);
  const engTask2 = await ensureTask(engProject.id, engMs.id, "Add project privacy board checks", eng.id, 3, 180);

  // Verify privacy from Engineering actor's perspective via listTasks.
  const { listTasks } = await import("../src/lib/server/readmodels");
  const engActor = rowToActor(eng);
  const listed = await listTasks(pool(), engActor, { sprint_id: sprint.id, limit: "50" });
  const salesRows = listed.items.filter((t: any) => t.project_id === salesProject.id);
  const engRows = listed.items.filter((t: any) => t.project_id === engProject.id);

  console.log("\n=== Privacy demo seeded ===\n");
  console.log(`Sprint: ${sprint.name} (${sprint.id})`);
  console.log(`Engineering user: ${eng.display_name} <${eng.email}>`);
  console.log(`Sales assignee: ${salesPerson.display_name}`);
  console.log("\nProjects:");
  console.log(`  • ${salesProject.name} [${salesProject.key_prefix}] — Sales only (Engineering NOT invited)`);
  console.log(`      tasks: ${salesTask1.key}, ${salesTask2.key}`);
  console.log(`  • ${engProject.name} [${engProject.key_prefix}] — Engineering invited`);
  console.log(`      tasks: ${engTask1.key}, ${engTask2.key}`);
  console.log("\nAs Engineering lists sprint tasks:");
  for (const t of [...salesRows, ...engRows]) {
    console.log(
      `  ${t.key}  project_accessible=${t.project_accessible}  project_name=${t.project_name ?? "(redacted / No access)"}  title=${t.title}`,
    );
  }
  const ok =
    salesRows.length === 2 &&
    salesRows.every((t: any) => t.project_accessible === false && !t.project_name) &&
    engRows.length === 2 &&
    engRows.every((t: any) => t.project_accessible === true && t.project_name);
  console.log(ok ? "\n✓ Privacy check passed." : "\n✗ Privacy check unexpected — inspect rows above.");
  console.log(`\nOpen: /sprints/${sprint.id}  (log in as ${eng.email})\n`);
}

main()
  .then(async () => {
    await closePool();
    process.exit(0);
  })
  .catch(async (e) => {
    console.error(e);
    await closePool();
    process.exit(1);
  });

/**
 * Clears hierarchy / work data so you can test cleanly.
 * Keeps: workspace, Super Admin (and other members' login rows), sessions optional.
 * Usage: npx tsx scripts/reset-work-data.ts
 */
import "dotenv/config";
import { pool } from "../src/lib/server/db";

async function main() {
  const db = pool();
  await db.query("begin");
  try {
    // Child / work tables first (order matters where FKs lack cascade)
    const wipe = [
      "project_event_participants",
      "project_events",
      "rollover_events",
      "task_whiteboards",
      "task_assignees",
      "task_status_history",
      "project_request_proposed_members",
      "project_requests",
      "migration_project_splits",
      "sprint_participating_departments",
      "project_participating_departments",
      "sprint_admins",
      "sprint_members",
      "project_members",
      "project_decisions",
      "attachments",
      "comments",
      "blockers",
      "checks",
      "task_links",
      "subtasks",
      "review_snapshots",
      "notifications",
      "activity",
      "idempotency_keys",
      "tasks",
      "milestones",
      "projects",
      "sprints",
      "department_members",
      "departments",
    ];
    for (const t of wipe) {
      await db.query(`truncate table ${t} restart identity cascade`).catch(async () => {
        // table may not exist in older DBs
        await db.query(`delete from ${t}`).catch(() => null);
      });
    }

    const ws = (await db.query(`select id from workspaces order by created_at limit 1`)).rows[0];
    if (!ws) throw new Error("No workspace found");
    const owner = (
      await db.query(`select id from members where workspace_id=$1 and role='super_admin' limit 1`, [ws.id])
    ).rows[0];
    if (!owner) throw new Error("No super_admin member found");

    // Fresh departments — no sprints, no cross-membership leftovers
    const general = (
      await db.query(
        `insert into departments (workspace_id, name, description, created_by)
         values ($1,'General','Default company department',$2) returning id`,
        [ws.id, owner.id],
      )
    ).rows[0];
    const engineering = (
      await db.query(
        `insert into departments (workspace_id, name, description, created_by)
         values ($1,'Engineering','Engineering department',$2) returning id`,
        [ws.id, owner.id],
      )
    ).rows[0];

    // Super Admin: primary on Engineering, admin of Engineering only (not auto on General)
    await db.query(
      `insert into department_members (department_id, member_id, is_primary, is_admin)
       values ($1,$2,true,true)`,
      [engineering.id, owner.id],
    );

    // Other active members: primary General, no sprint memberships
    await db.query(
      `insert into department_members (department_id, member_id, is_primary, is_admin)
       select $1, m.id, true, false
         from members m
        where m.workspace_id=$2 and m.id<>$3 and m.state <> 'inactive'
       on conflict do nothing`,
      [general.id, ws.id, owner.id],
    );

    await db.query("commit");
    console.log("Work data cleared.");
    console.log("Kept workspace + member logins.");
    console.log(`Departments: General=${general.id}, Engineering=${engineering.id}`);
    console.log("Super Admin primary dept: Engineering (admin).");
    console.log("No sprints / projects / sprint_members remain — create them from the UI.");
  } catch (e) {
    await db.query("rollback");
    throw e;
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

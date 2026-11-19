import "dotenv/config";
import { pool, closePool, q } from "../src/lib/server/db";

type Check = { name: string; ok: boolean; detail?: string };

async function main() {
  const db = pool();
  const checks: Check[] = [];

  const run = async (name: string, sql: string) => {
    const rows = await q(db, sql);
    const n = Number(rows[0]?.n ?? rows[0]?.count ?? 0);
    checks.push({ name, ok: n === 0, detail: n ? `${n} rows` : undefined });
  };

  await run("projects without sprint", `select count(*)::int as n from projects where deleted_at is null and sprint_id is null`);
  await run(
    "tasks sprint mismatch",
    `select count(*)::int as n from tasks t join projects p on p.id=t.project_id
      where t.deleted_at is null and t.sprint_id is distinct from p.sprint_id`,
  );
  await run(
    "project members without sprint membership",
    `select count(*)::int as n from project_members pm
      join projects p on p.id=pm.project_id
      where p.deleted_at is null and p.sprint_id is not null
        and not exists (select 1 from sprint_members sm where sm.sprint_id=p.sprint_id and sm.member_id=pm.member_id)`,
  );
  await run(
    "projects without owner",
    `select count(*)::int as n from projects p
      where p.deleted_at is null
        and not exists (select 1 from project_members pm where pm.project_id=p.id and pm.role='owner')`,
  );
  await run(
    "members without primary department",
    `select count(*)::int as n from members m
      where m.state <> 'inactive'
        and not exists (select 1 from department_members dm where dm.member_id=m.id and dm.is_primary)`,
  );
  await run(
    "invalid sprint status",
    `select count(*)::int as n from sprints where status not in ('planning','current','closed')`,
  );
  await run(
    "sprints without managing department",
    `select count(*)::int as n from sprints where managing_department_id is null`,
  );

  let failed = 0;
  for (const c of checks) {
    const mark = c.ok ? "OK" : "FAIL";
    if (!c.ok) failed++;
    console.log(`[${mark}] ${c.name}${c.detail ? ` (${c.detail})` : ""}`);
  }
  await closePool();
  if (failed) {
    console.error(`\n${failed} validation check(s) failed.`);
    process.exit(1);
  }
  console.log("\nHierarchy validation passed.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

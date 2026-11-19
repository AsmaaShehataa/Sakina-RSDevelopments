import "dotenv/config";
import { pool, one, maybeOne, closePool } from "../src/lib/server/db";
import { hashPassword } from "../src/lib/server/auth";

/** One-shot seed: 10 active employees with known passwords, not assigned to departments. */
const USERS = [
  { name: "Layla Hassan", email: "layla.hassan@sakinah.local" },
  { name: "Omar Farouk", email: "omar.farouk@sakinah.local" },
  { name: "Nour ElDin", email: "nour.eldin@sakinah.local" },
  { name: "Sara Mahmoud", email: "sara.mahmoud@sakinah.local" },
  { name: "Youssef Ali", email: "youssef.ali@sakinah.local" },
  { name: "Mona Khaled", email: "mona.khaled@sakinah.local" },
  { name: "Karim Nabil", email: "karim.nabil@sakinah.local" },
  { name: "Hana Ibrahim", email: "hana.ibrahim@sakinah.local" },
  { name: "Tarek Mostafa", email: "tarek.mostafa@sakinah.local" },
  { name: "Dina Saleh", email: "dina.saleh@sakinah.local" },
] as const;

const WORDS = ["cedar", "olive", "lotus", "amber", "coral", "pearl", "sage", "flint", "ivory", "quartz"] as const;

function passwordFor(i: number) {
  return `Sakinah-${WORDS[i]}-26`;
}

(async () => {
  const ws = await maybeOne(pool(), `select id, name from workspaces order by created_at limit 1`);
  if (!ws) throw new Error("No workspace found. Run db:bootstrap-owner first.");

  const users: { name: string; email: string; password: string; id: string; status: string }[] = [];

  for (let i = 0; i < USERS.length; i++) {
    const u = USERS[i];
    const password = passwordFor(i);
    const hash = await hashPassword(password);
    const existing = await maybeOne(
      pool(),
      `select id from members where workspace_id=$1 and email=$2`,
      [ws.id, u.email],
    );
    if (existing) {
      await pool().query(
        `update members set password_hash=$2, state='active', display_name=$3, role='employee', updated_at=now() where id=$1`,
        [existing.id, hash, u.name],
      );
      users.push({ name: u.name, email: u.email, password, id: existing.id, status: "updated" });
      continue;
    }
    const row = await one(
      pool(),
      `insert into members (workspace_id, email, display_name, role, state, password_hash)
       values ($1,$2,$3,'employee','active',$4) returning id`,
      [ws.id, u.email, u.name, hash],
    );
    users.push({ name: u.name, email: u.email, password, id: row.id, status: "created" });
  }

  console.log(`Workspace: ${ws.name}`);
  console.log("");
  console.log("Name                  Email                            Password");
  console.log("-".repeat(78));
  for (const u of users) {
    console.log(`${u.name.padEnd(20)}  ${u.email.padEnd(32)}  ${u.password}  (${u.status})`);
  }
  console.log("");
  console.log("These users are active employees and are not assigned to any department yet.");

  await closePool();
})().catch(async (e) => {
  console.error(e?.message || e);
  await closePool().catch(() => {});
  process.exit(1);
});

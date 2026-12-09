import "dotenv/config";
import { closePool, maybeOne, one, pool } from "../src/lib/server/db";
import { hashPassword } from "../src/lib/server/auth";

/**
 * Upsert one active member with a known password (ops / staging).
 * Usage:
 *   DATABASE_URL='...' npx tsx scripts/ensure-active-member.ts \
 *     --email hana.ibrahim@sakinah.local --name "Hana Ibrahim" --password '…' [--role employee]
 */
function arg(flag: string) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

(async () => {
  const email = (arg("--email") || "").trim().toLowerCase();
  const name = (arg("--name") || "").trim();
  const password = arg("--password") || "";
  const role = (arg("--role") || "employee").trim();
  if (!email || !name || password.length < 10) {
    throw new Error("Need --email, --name, and --password (min 10 chars).");
  }
  if (!["employee", "manager", "super_admin"].includes(role)) {
    throw new Error("role must be employee | manager | super_admin");
  }

  const ws = await maybeOne(pool(), `select id, name from workspaces order by created_at limit 1`);
  if (!ws) throw new Error("No workspace found.");

  const hash = await hashPassword(password);
  const existing = await maybeOne(pool(), `select id, email from members where workspace_id=$1 and email=$2`, [ws.id, email]);
  if (existing) {
    await pool().query(
      `update members
          set password_hash=$2, state='active', display_name=$3, role=$4,
              session_epoch = session_epoch + 1, version = version + 1, updated_at = now()
        where id=$1`,
      [existing.id, hash, name, role],
    );
    console.log(`Updated active ${role}: ${name} <${email}> in workspace "${ws.name}"`);
  } else {
    const row = await one(
      pool(),
      `insert into members (workspace_id, email, display_name, role, state, password_hash)
       values ($1,$2,$3,$4,'active',$5) returning id`,
      [ws.id, email, name, role, hash],
    );
    console.log(`Created active ${role}: ${name} <${email}> id=${row.id} in workspace "${ws.name}"`);
  }
  await closePool();
})().catch(async (e) => {
  console.error(e?.message || e);
  await closePool().catch(() => {});
  process.exit(1);
});

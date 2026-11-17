import "dotenv/config";
import { Pool } from "pg";
import fs from "node:fs";
import path from "node:path";

// Recreate the disposable test schema once per run.
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL || "postgres://localhost:5432/sakinah_build_test";
  const p = new Pool({ connectionString: url });
  await p.query("drop schema public cascade; create schema public;");
  const dir = path.join(process.cwd(), "db", "migrations");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await p.query(fs.readFileSync(path.join(dir, f), "utf8"));
  }
  await p.end();
  fs.rmSync(path.resolve(process.env.TEST_STORAGE_DIR || "./.test-storage"), { recursive: true, force: true });
}

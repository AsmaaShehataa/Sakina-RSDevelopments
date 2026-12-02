import { Pool, PoolClient, types, QueryResultRow } from "pg";
import fs from "node:fs";
import path from "node:path";
import { AppError } from "./errors";

// DATE columns stay as plain 'YYYY-MM-DD' strings so date-only values never shift with timezone.
types.setTypeParser(1082, (v) => v);
// bigint (counts, file sizes) -> number
types.setTypeParser(20, (v) => Number(v));
// numeric -> number
types.setTypeParser(1700, (v) => Number(v));

export type Db = Pick<Pool | PoolClient, "query">;

const g = globalThis as unknown as { __sbPool?: Pool };

export function pool(): Pool {
  if (!g.__sbPool) {
    const raw = process.env.DATABASE_URL;
    if (!raw) throw new Error("DATABASE_URL is not set");
    // Hostinger (and similar hosts) often MITM or present a chain Node rejects as
    // "self-signed certificate in certificate chain". Strip sslmode from the URL so
    // pg-connection-string cannot override our ssl option, then force TLS without CA pin
    // for managed Postgres / any non-local URL (or when PGSSL_INSECURE=true).
    const url = raw.replace(/[?&]sslmode=[^&]*/gi, "").replace(/\?&/, "?").replace(/[?&]$/, "");
    const isLocal = /@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url);
    const useInsecureSsl =
      process.env.PGSSL_INSECURE === "true" ||
      process.env.PGSSL_INSECURE === "1" ||
      /supabase\.(co|com)/i.test(url) ||
      /neon\.tech/i.test(url) ||
      (!isLocal && /sslmode=/i.test(raw));
    g.__sbPool = new Pool({
      connectionString: url,
      max: 10,
      idleTimeoutMillis: 30_000,
      ...(useInsecureSsl || (!isLocal && process.env.NODE_ENV === "production")
        ? { ssl: { rejectUnauthorized: false } }
        : null),
    });
    g.__sbPool.on("error", (e) => console.error("pg pool error", e.message));
  }
  return g.__sbPool;
}

export async function closePool() {
  if (g.__sbPool) {
    await g.__sbPool.end();
    g.__sbPool = undefined;
  }
}

export async function q<T extends QueryResultRow = any>(db: Db, text: string, params: unknown[] = []): Promise<T[]> {
  const r = await db.query<T>(text, params as any[]);
  return r.rows;
}
export async function one<T extends QueryResultRow = any>(db: Db, text: string, params: unknown[] = []): Promise<T> {
  const rows = await q<T>(db, text, params);
  if (!rows[0]) throw new AppError(404, "not_found", "Record was not found.");
  return rows[0];
}
export async function maybeOne<T extends QueryResultRow = any>(
  db: Db,
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await q<T>(db, text, params);
  return rows[0] ?? null;
}

/** Run fn in a transaction. Postgres errors from our guard triggers are mapped to AppErrors. */
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    try {
      await client.query("rollback");
    } catch {
      /* ignore */
    }
    throw mapPgError(e);
  } finally {
    client.release();
  }
}

export function mapPgError(e: unknown): unknown {
  const err = e as { code?: string; message?: string; constraint?: string };
  if (!err || typeof err !== "object" || !err.code) return e;
  if (err.code === "P0001" && err.message?.startsWith("protected_owner")) {
    return new AppError(403, "protected_owner", "The Owner identity is protected and cannot be changed this way.");
  }
  if (err.code === "P0001" && err.message?.startsWith("immutable_record")) {
    return new AppError(403, "immutable_record", "History records are immutable.");
  }
  if (err.code === "23505") return new AppError(409, "duplicate", "That record already exists.", { constraint: err.constraint });
  if (err.code === "40001" || err.code === "40P01") return new AppError(503, "temporary_failure", "Temporary failure. Please retry.");
  if (err.code === "57P01" || err.code === "ECONNREFUSED" || err.code === "08006")
    return new AppError(503, "temporary_failure", "The database is temporarily unavailable.");
  return e;
}

// ------------------------------------------------------------------ migrations
export async function migrate(dir = path.join(process.cwd(), "db", "migrations")) {
  const p = pool();
  await p.query(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await p.query("select name from schema_migrations")).rows.map((r) => r.name as string));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    const c = await p.connect();
    try {
      await c.query("begin");
      await c.query(sql);
      await c.query("insert into schema_migrations(name) values ($1)", [f]);
      await c.query("commit");
      applied.push(f);
    } catch (e) {
      await c.query("rollback");
      throw new Error(`Migration ${f} failed: ${(e as Error).message}`);
    } finally {
      c.release();
    }
  }
  return applied;
}

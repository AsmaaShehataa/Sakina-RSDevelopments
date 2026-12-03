// Sparks — capture ideas, vote on them and move them through statuses (Notion "Ideas" for Team Space).
// Visibility: admins (Super Admin, department admins, sprint admins) see every spark in the workspace.
// Everyone else sees: their own, unscoped ("everyone") sparks, and sparks scoped to a department / team /
// project they belong to (projects use the existing projectVisibilityExistsSql). Emails are never returned.
import { z } from "zod";
import { maybeOne, one, pool, q, tx } from "../db";
import type { Actor } from "../auth";
import { forbidden, invalid, notFound, parse } from "../errors";
import { canViewProject, projectVisibilityExistsSql } from "../authz";
import { logActivity } from "../core";
import { isSuperAdmin } from "../../shared/roles";

type DB = Parameters<typeof q>[0];

export const SPARK_STATUSES = ["new", "exploring", "planned", "shipped", "parked"] as const;
export type SparkStatus = (typeof SPARK_STATUSES)[number];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const createSchema = z
  .object({
    title: z.string().trim().min(1, "Give your spark a title.").max(160),
    body: z.string().max(4000).optional(),
    department_id: z.string().uuid().nullable().optional(),
    team_id: z.string().uuid().nullable().optional(),
    project_id: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine((d) => [d.department_id, d.team_id, d.project_id].filter(Boolean).length <= 1, { message: "Pick one scope for a spark." });

const updateSchema = z
  .object({
    title: z.string().trim().min(1, "Give your spark a title.").max(160).optional(),
    body: z.string().max(4000).optional(),
    status: z.enum(SPARK_STATUSES).optional(),
  })
  .strict()
  .refine((d) => d.title !== undefined || d.body !== undefined || d.status !== undefined, { message: "Nothing to update." });

/** Super Admin, any department admin, or any sprint admin. */
async function isModerator(db: DB, actor: Actor): Promise<boolean> {
  if (isSuperAdmin(actor.role)) return true;
  const r = await maybeOne(
    db,
    `select 1 as ok where exists (select 1 from department_members where member_id=$1 and is_admin)
                       or exists (select 1 from sprint_admins where member_id=$1)`,
    [actor.id],
  );
  return !!r;
}

/** Params: $1 = workspace id, $2 = actor id. */
function visibleWhere(moderator: boolean): string {
  const base = `s.workspace_id = $1 and s.deleted_at is null`;
  if (moderator) return base;
  return `${base} and (
    s.author_id = $2
    or (s.department_id is null and s.team_id is null and s.project_id is null)
    or exists (select 1 from department_members dm where dm.department_id = s.department_id and dm.member_id = $2)
    or exists (select 1 from team_members tm where tm.team_id = s.team_id and tm.member_id = $2)
    or exists (select 1 from projects p where p.id = s.project_id and p.deleted_at is null and ${projectVisibilityExistsSql("$2")})
  )`;
}

const SELECT = `
  select s.id, s.title, s.body, s.status, s.author_id, am.display_name as author_name,
         s.department_id, dp.name as department_name, s.team_id, tm_.name as team_name,
         s.project_id, sp.name as project_name, s.version, s.created_at, s.updated_at,
         (select count(*)::int from spark_votes v where v.spark_id = s.id) as votes,
         exists (select 1 from spark_votes v where v.spark_id = s.id and v.member_id = $2) as my_vote
    from sparks s
    join members am on am.id = s.author_id
    left join departments dp on dp.id = s.department_id
    left join teams tm_ on tm_.id = s.team_id
    left join projects sp on sp.id = s.project_id`;

function decorate(r: any, actor: Actor, moderator: boolean) {
  const mine = r.author_id === actor.id;
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    status: r.status as SparkStatus,
    author_id: r.author_id,
    author_name: r.author_name,
    scope: r.department_id
      ? { kind: "department", id: r.department_id, name: r.department_name }
      : r.team_id
        ? { kind: "team", id: r.team_id, name: r.team_name }
        : r.project_id
          ? { kind: "project", id: r.project_id, name: r.project_name }
          : null,
    votes: r.votes as number,
    my_vote: !!r.my_vote,
    version: r.version,
    created_at: r.created_at,
    updated_at: r.updated_at,
    can_edit: mine,
    can_status: mine || moderator,
    can_delete: mine || moderator,
  };
}

async function scopesFor(db: DB, actor: Actor) {
  const sa = isSuperAdmin(actor.role);
  const departments = sa
    ? await q(db, `select id, name from departments where workspace_id=$1 and archived_at is null order by lower(name) limit 100`, [actor.workspaceId])
    : await q(
        db,
        `select d.id, d.name from departments d join department_members dm on dm.department_id=d.id and dm.member_id=$2
          where d.workspace_id=$1 and d.archived_at is null order by lower(d.name) limit 100`,
        [actor.workspaceId, actor.id],
      );
  const teams = sa
    ? await q(db, `select id, name from teams where workspace_id=$1 and archived_at is null order by lower(name) limit 100`, [actor.workspaceId])
    : await q(
        db,
        `select t.id, t.name from teams t join team_members tm on tm.team_id=t.id and tm.member_id=$2
          where t.workspace_id=$1 and t.archived_at is null order by lower(t.name) limit 100`,
        [actor.workspaceId, actor.id],
      );
  const projects = await q(
    db,
    `select p.id, p.name from projects p
      where p.workspace_id=$1 and p.deleted_at is null and p.archived_at is null
        ${sa ? "" : `and ${projectVisibilityExistsSql("$2")}`}
      order by lower(p.name) limit 100`,
    sa ? [actor.workspaceId] : [actor.workspaceId, actor.id],
  );
  return { departments, teams, projects };
}

export async function listSparks(actor: Actor) {
  const db = pool();
  const moderator = await isModerator(db, actor);
  const rows = await q(
    db,
    `${SELECT} where ${visibleWhere(moderator)} order by votes desc, s.created_at desc limit 300`,
    [actor.workspaceId, actor.id],
  );
  return {
    items: rows.map((r) => decorate(r, actor, moderator)),
    statuses: SPARK_STATUSES,
    can_moderate: moderator,
    scopes: await scopesFor(db, actor),
  };
}

async function getVisible(db: DB, actor: Actor, id: string, moderator?: boolean) {
  if (!UUID.test(id)) throw notFound("Spark");
  const mod = moderator ?? (await isModerator(db, actor));
  const row = await maybeOne(db, `${SELECT} where s.id = $3 and ${visibleWhere(mod)}`, [actor.workspaceId, actor.id, id]);
  if (!row) throw notFound("Spark");
  return { row, mod };
}

export async function createSpark(actor: Actor, input: unknown) {
  const d = parse(createSchema, input);
  const db = pool();
  if (d.department_id) {
    const sa = isSuperAdmin(actor.role);
    const ok = await maybeOne(
      db,
      `select 1 from departments d where d.id=$1 and d.workspace_id=$2 and d.archived_at is null
          and ($3::boolean or exists (select 1 from department_members dm where dm.department_id=d.id and dm.member_id=$4))`,
      [d.department_id, actor.workspaceId, sa, actor.id],
    );
    if (!ok) throw forbidden("You can only share a spark with a department you belong to.", "spark_scope_forbidden");
  }
  if (d.team_id) {
    const sa = isSuperAdmin(actor.role);
    const ok = await maybeOne(
      db,
      `select 1 from teams t where t.id=$1 and t.workspace_id=$2 and t.archived_at is null
          and ($3::boolean or exists (select 1 from team_members tm where tm.team_id=t.id and tm.member_id=$4))`,
      [d.team_id, actor.workspaceId, sa, actor.id],
    );
    if (!ok) throw forbidden("You can only share a spark with a team you belong to.", "spark_scope_forbidden");
  }
  if (d.project_id) {
    const exists = await maybeOne(db, `select 1 from projects where id=$1 and workspace_id=$2 and deleted_at is null`, [d.project_id, actor.workspaceId]);
    if (!exists || !(await canViewProject(db, actor, d.project_id)))
      throw forbidden("You can only share a spark with a project you can see.", "spark_scope_forbidden");
  }
  const id = await tx(async (c) => {
    const row = await one(
      c,
      `insert into sparks (workspace_id, title, body, author_id, department_id, team_id, project_id)
       values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [actor.workspaceId, d.title, d.body ?? "", actor.id, d.department_id ?? null, d.team_id ?? null, d.project_id ?? null],
    );
    await logActivity(c, actor, { action: "spark.created", entityType: "spark", entityId: row.id, newValues: { title: d.title } });
    return row.id as string;
  });
  const { row, mod } = await getVisible(db, actor, id);
  return decorate(row, actor, mod);
}

export async function updateSpark(actor: Actor, id: string, input: unknown) {
  const d = parse(updateSchema, input);
  const db = pool();
  const { row, mod } = await getVisible(db, actor, id);
  const mine = row.author_id === actor.id;
  if ((d.title !== undefined || d.body !== undefined) && !mine) throw forbidden("Only the author can edit this spark.", "spark_author_only");
  if (d.status !== undefined && !(mine || mod)) throw forbidden("Only the author or an admin can change a spark's status.", "spark_status_forbidden");
  await tx(async (c) => {
    await c.query(
      `update sparks set title=coalesce($2,title), body=coalesce($3,body), status=coalesce($4,status), version=version+1, updated_at=now() where id=$1`,
      [id, d.title ?? null, d.body ?? null, d.status ?? null],
    );
    if (d.status !== undefined && d.status !== row.status)
      await logActivity(c, actor, { action: "spark.status_changed", entityType: "spark", entityId: id, oldValues: { status: row.status }, newValues: { status: d.status } });
  });
  const fresh = await getVisible(db, actor, id, mod);
  return decorate(fresh.row, actor, mod);
}

export async function deleteSpark(actor: Actor, id: string) {
  const db = pool();
  const { row, mod } = await getVisible(db, actor, id);
  if (!(row.author_id === actor.id || mod)) throw forbidden("Only the author or an admin can delete this spark.", "spark_delete_forbidden");
  await tx(async (c) => {
    await c.query(`update sparks set deleted_at=now(), deleted_by=$2, updated_at=now() where id=$1`, [id, actor.id]);
    await logActivity(c, actor, { action: "spark.deleted", entityType: "spark", entityId: id, oldValues: { title: row.title } });
  });
  return { ok: true };
}

/** Idempotent: voting twice keeps one vote; removing twice is a no-op. */
export async function voteSpark(actor: Actor, id: string, on: boolean) {
  const db = pool();
  await getVisible(db, actor, id);
  if (on) await db.query(`insert into spark_votes (spark_id, member_id) values ($1,$2) on conflict do nothing`, [id, actor.id]);
  else await db.query(`delete from spark_votes where spark_id=$1 and member_id=$2`, [id, actor.id]);
  const r = await one(db, `select count(*)::int as n from spark_votes where spark_id=$1`, [id]);
  return { voted: on, votes: r.n as number };
}

export function assertSparkStatus(v: string): asserts v is SparkStatus {
  if (!(SPARK_STATUSES as readonly string[]).includes(v)) throw invalid("Unknown spark status.");
}

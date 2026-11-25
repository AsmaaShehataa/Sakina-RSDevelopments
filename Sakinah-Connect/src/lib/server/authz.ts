import type { PoolClient } from "pg";
import { maybeOne, q, type Db } from "./db";
import type { Actor } from "./auth";
import { forbidden, invalid } from "./errors";
import { isSuperAdmin } from "../shared/roles";

type C = Db | PoolClient;

export type AuthzContext = {
  isSuperAdmin: boolean;
  departmentAdminIds: string[];
  sprintAdminIds: string[];
  sprintMemberIds: string[];
  projectOwnerIds: string[];
  projectMemberIds: string[];
  primaryDepartmentId: string | null;
};

export async function loadAuthz(db: C, actor: Actor): Promise<AuthzContext> {
  if (isSuperAdmin(actor.role)) {
    return {
      isSuperAdmin: true,
      departmentAdminIds: [],
      sprintAdminIds: [],
      sprintMemberIds: [],
      projectOwnerIds: [],
      projectMemberIds: [],
      primaryDepartmentId: null,
    };
  }
  const [deptAdmins, sprintAdmins, sprintMembers, projectOwners, projectMembers, primary] = await Promise.all([
    q(db, `select department_id from department_members where member_id=$1 and is_admin`, [actor.id]),
    q(db, `select sprint_id from sprint_admins where member_id=$1`, [actor.id]),
    q(db, `select sprint_id from sprint_members where member_id=$1`, [actor.id]),
    q(db, `select project_id from project_members where member_id=$1 and role='owner'`, [actor.id]),
    q(db, `select project_id from project_members where member_id=$1`, [actor.id]),
    maybeOne(db, `select department_id from department_members where member_id=$1 and is_primary`, [actor.id]),
  ]);
  return {
    isSuperAdmin: false,
    departmentAdminIds: deptAdmins.map((r) => r.department_id as string),
    sprintAdminIds: sprintAdmins.map((r) => r.sprint_id as string),
    sprintMemberIds: sprintMembers.map((r) => r.sprint_id as string),
    projectOwnerIds: projectOwners.map((r) => r.project_id as string),
    projectMemberIds: projectMembers.map((r) => r.project_id as string),
    primaryDepartmentId: (primary?.department_id as string) ?? null,
  };
}

export function requireSuperAdmin(actor: Actor) {
  if (!isSuperAdmin(actor.role)) throw forbidden("Only the Super Admin can do that.", "super_admin_only");
}

export async function isDepartmentAdmin(db: C, actor: Actor, departmentId: string): Promise<boolean> {
  if (isSuperAdmin(actor.role)) return true;
  const r = await maybeOne(
    db,
    `select 1 from department_members where department_id=$1 and member_id=$2 and is_admin`,
    [departmentId, actor.id],
  );
  return !!r;
}

export async function isSprintAdmin(db: C, actor: Actor, sprintId: string): Promise<boolean> {
  if (isSuperAdmin(actor.role)) return true;
  const r = await maybeOne(db, `select 1 from sprint_admins where sprint_id=$1 and member_id=$2`, [sprintId, actor.id]);
  if (r) return true;
  const s = await maybeOne(db, `select managing_department_id from sprints where id=$1`, [sprintId]);
  if (s && (await isDepartmentAdmin(db, actor, s.managing_department_id))) return true;
  return false;
}

/** Sprint Admin, managing Department Admin, or Super Admin. */
export async function isSupervisingAdmin(db: C, actor: Actor, sprintId: string): Promise<boolean> {
  return isSprintAdmin(db, actor, sprintId);
}

export async function isSprintMember(db: C, actor: Actor, sprintId: string): Promise<boolean> {
  if (isSuperAdmin(actor.role)) return true;
  if (await isSprintAdmin(db, actor, sprintId)) return true;
  const r = await maybeOne(db, `select 1 from sprint_members where sprint_id=$1 and member_id=$2`, [sprintId, actor.id]);
  return !!r;
}

export async function isProjectOwner(db: C, actor: Actor, projectId: string): Promise<boolean> {
  if (isSuperAdmin(actor.role)) return true;
  const r = await maybeOne(
    db,
    `select 1 from project_members where project_id=$1 and member_id=$2 and role='owner'`,
    [projectId, actor.id],
  );
  if (r) return true;
  const p = await maybeOne(db, `select sprint_id from projects where id=$1`, [projectId]);
  if (p && (await isSprintAdmin(db, actor, p.sprint_id))) return true;
  return false;
}

export async function isProjectMember(db: C, actor: Actor, projectId: string): Promise<boolean> {
  if (isSuperAdmin(actor.role)) return true;
  if (await isProjectOwner(db, actor, projectId)) return true;
  const r = await maybeOne(db, `select 1 from project_members where project_id=$1 and member_id=$2`, [projectId, actor.id]);
  return !!r;
}

/** Owning or collaborating department admin (not full project admin). */
export async function isProjectDepartmentAdmin(db: C, actor: Actor, projectId: string): Promise<boolean> {
  if (isSuperAdmin(actor.role)) return true;
  const r = await maybeOne(
    db,
    `select 1
       from projects p
       join department_members dm on dm.member_id = $2 and dm.is_admin
      where p.id = $1 and (
        dm.department_id = p.department_id
        or exists (
          select 1 from project_participating_departments ppd
           where ppd.project_id = p.id and ppd.department_id = dm.department_id
        )
      )`,
    [projectId, actor.id],
  );
  return !!r;
}

/** Project roster member, owning/collab dept admin, or Super Admin — for read access. */
export async function canViewProject(db: C, actor: Actor, projectId: string): Promise<boolean> {
  if (await isProjectMember(db, actor, projectId)) return true;
  return isProjectDepartmentAdmin(db, actor, projectId);
}

/** Project Owner / Sprint Admin / Super Admin over the project. Collaborating dept admins are not included. */
export async function isProjectAdministrator(db: C, actor: Actor, projectId: string): Promise<boolean> {
  return isProjectOwner(db, actor, projectId);
}

/**
 * Full project admin, or department admin of a project department that also contains targetMemberId.
 * Used so collaborating dept admins can manage tasks for their own people only.
 */
export async function canManageDeptMemberTasks(
  db: C,
  actor: Actor,
  projectId: string,
  targetMemberId: string | null | undefined,
): Promise<boolean> {
  if (await isProjectAdministrator(db, actor, projectId)) return true;
  if (!targetMemberId) return false;
  const r = await maybeOne(
    db,
    `select 1
       from projects p
       join department_members actor_dm
         on actor_dm.member_id = $2 and actor_dm.is_admin
       join department_members target_dm
         on target_dm.member_id = $3 and target_dm.department_id = actor_dm.department_id
      where p.id = $1 and (
        actor_dm.department_id = p.department_id
        or exists (
          select 1 from project_participating_departments ppd
           where ppd.project_id = p.id and ppd.department_id = actor_dm.department_id
        )
      )`,
    [projectId, actor.id, targetMemberId],
  );
  return !!r;
}

/** Member must belong to the project's owning or collaborating department. */
export async function assertEligibleProjectMember(db: C, projectId: string, memberId: string) {
  const ok = await maybeOne(
    db,
    `select 1
       from projects p
       join department_members dm on dm.member_id = $2
      where p.id = $1 and (
        dm.department_id = p.department_id
        or exists (
          select 1 from project_participating_departments ppd
           where ppd.project_id = p.id and ppd.department_id = dm.department_id
        )
      )`,
    [projectId, memberId],
  );
  if (!ok) {
    throw invalid("That person must belong to the project's owning or collaborating department.", {
      fields: { member_id: "Not in project departments" },
    });
  }
}

export async function requireProjectMember(db: C, actor: Actor, projectId: string) {
  if (!(await isProjectMember(db, actor, projectId))) throw forbidden("You do not have access to this project.", "project_forbidden");
}

export async function requireProjectView(db: C, actor: Actor, projectId: string) {
  if (!(await canViewProject(db, actor, projectId))) throw forbidden("You do not have access to this project.", "project_forbidden");
}

export async function requireProjectAdministrator(db: C, actor: Actor, projectId: string) {
  if (!(await isProjectAdministrator(db, actor, projectId)))
    throw forbidden("Only a project administrator can do that.", "project_admin_only");
}

export async function requireSprintMember(db: C, actor: Actor, sprintId: string) {
  if (!(await isSprintMember(db, actor, sprintId))) throw forbidden("You do not have access to this sprint.", "sprint_forbidden");
}

export async function requireSupervisingAdmin(db: C, actor: Actor, sprintId: string) {
  if (!(await isSupervisingAdmin(db, actor, sprintId)))
    throw forbidden("Only a supervising administrator can do that.", "sprint_admin_only");
}

/** Strict Sprint Admin: listed in sprint_admins (or Super Admin). Department Admin alone is not enough. */
export async function isListedSprintAdmin(db: C, actor: Actor, sprintId: string): Promise<boolean> {
  if (isSuperAdmin(actor.role)) return true;
  const r = await maybeOne(db, `select 1 from sprint_admins where sprint_id=$1 and member_id=$2`, [sprintId, actor.id]);
  return !!r;
}

export async function requireListedSprintAdmin(db: C, actor: Actor, sprintId: string) {
  if (!(await isListedSprintAdmin(db, actor, sprintId)))
    throw forbidden("Only a Sprint Admin can delete this sprint.", "sprint_admin_only");
}

export async function requireDepartmentAdmin(db: C, actor: Actor, departmentId: string) {
  if (!(await isDepartmentAdmin(db, actor, departmentId)))
    throw forbidden("Only a Department Admin can do that.", "department_admin_only");
}

export async function assertSprintOpen(db: C, sprintId: string) {
  const s = await maybeOne(db, `select status from sprints where id=$1`, [sprintId]);
  if (!s) throw invalid("Sprint was not found.");
  if (s.status === "closed") throw forbidden("This sprint is closed and read-only.", "sprint_closed");
  return s.status as string;
}

export async function assertProjectSprintOpen(db: C, projectId: string) {
  const p = await maybeOne(
    db,
    `select p.id, s.id as sprint_id, s.status as sprint_status
       from projects p join sprints s on s.id = p.sprint_id where p.id=$1`,
    [projectId],
  );
  if (!p) throw invalid("Project was not found.");
  if (p.sprint_status === "closed") throw forbidden("This sprint is closed and read-only.", "sprint_closed");
  return p;
}

/** SQL fragment: projects the actor may see. Params start at $start. Returns { sql, params }. */
export function visibleProjectsSql(actor: Actor, start = 1): { sql: string; params: unknown[] } {
  if (isSuperAdmin(actor.role)) {
    return { sql: `p.workspace_id = $${start}`, params: [actor.workspaceId] };
  }
  // Roster membership, or admin of owning / collaborating department.
  return {
    sql: `p.workspace_id = $${start} and (
      exists (select 1 from project_members pm where pm.project_id = p.id and pm.member_id = $${start + 1})
      or exists (
        select 1 from department_members dm
         where dm.member_id = $${start + 1} and dm.is_admin
           and (
             dm.department_id = p.department_id
             or exists (
               select 1 from project_participating_departments ppd
                where ppd.project_id = p.id and ppd.department_id = dm.department_id
             )
           )
      )
    )`,
    params: [actor.workspaceId, actor.id],
  };
}

/** Shared visibility predicate for list queries (alias `p` = projects). Uses actor param at $n. */
export function projectVisibilityExistsSql(actorParam: string): string {
  return `(
    exists (select 1 from project_members pm where pm.project_id = p.id and pm.member_id = ${actorParam})
    or exists (
      select 1 from department_members dm
       where dm.member_id = ${actorParam} and dm.is_admin
         and (
           dm.department_id = p.department_id
           or exists (
             select 1 from project_participating_departments ppd
              where ppd.project_id = p.id and ppd.department_id = dm.department_id
           )
         )
    )
  )`;
}

export function visibleSprintsSql(actor: Actor, start = 1): { sql: string; params: unknown[] } {
  if (isSuperAdmin(actor.role)) {
    return { sql: `s.workspace_id = $${start} and s.deleted_at is null`, params: [actor.workspaceId] };
  }
  return {
    sql: `s.workspace_id = $${start} and s.deleted_at is null and (
      exists (select 1 from sprint_members sm where sm.sprint_id = s.id and sm.member_id = $${start + 1})
      or exists (select 1 from sprint_admins sa where sa.sprint_id = s.id and sa.member_id = $${start + 1})
      or exists (
        select 1 from department_members dm
        where dm.department_id = s.managing_department_id and dm.member_id = $${start + 1} and dm.is_admin
      )
    )`,
    params: [actor.workspaceId, actor.id],
  };
}

export async function ensureSprintMembership(db: C, sprintId: string, memberId: string) {
  await db.query(`insert into sprint_members (sprint_id, member_id) values ($1,$2) on conflict do nothing`, [
    sprintId,
    memberId,
  ]);
}

export async function addProjectMember(
  db: C,
  projectId: string,
  memberId: string,
  role: "owner" | "member",
  opts: { ensureSprint?: boolean } = { ensureSprint: true },
) {
  const p = await maybeOne(db, `select sprint_id from projects where id=$1`, [projectId]);
  if (!p) throw invalid("Project was not found.");
  if (opts.ensureSprint !== false) await ensureSprintMembership(db, p.sprint_id, memberId);
  await db.query(
    `insert into project_members (project_id, member_id, role) values ($1,$2,$3)
     on conflict (project_id, member_id) do update set role = excluded.role`,
    [projectId, memberId, role],
  );
}

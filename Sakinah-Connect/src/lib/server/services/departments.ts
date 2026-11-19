import { tx, one, maybeOne, q, pool } from "../db";
import type { Actor } from "../auth";
import { forbidden, invalid, notFound, parse } from "../errors";
import { logActivity } from "../core";
import {
  addProjectMember,
  isDepartmentAdmin,
  requireDepartmentAdmin,
  requireSuperAdmin,
} from "../authz";
import { isSuperAdmin } from "../../shared/roles";
import { departmentCreateSchema, departmentMemberSchema, departmentUpdateSchema } from "../../shared/validation";

export async function listDepartments(actor: Actor) {
  const rows = await q(
    pool(),
    `select d.*,
       (select count(*)::int from department_members dm where dm.department_id=d.id) as member_count,
       (select count(*)::int from department_members dm where dm.department_id=d.id and dm.is_admin) as admin_count
     from departments d
     where d.workspace_id=$1
       and (
         $2::boolean
         or exists (select 1 from department_members dm where dm.department_id=d.id and dm.member_id=$3)
       )
     order by d.archived_at nulls first, d.name`,
    [actor.workspaceId, isSuperAdmin(actor.role), actor.id],
  );
  return { items: rows };
}

/** Unique active members across the given departments (for sprint roster pickers). */
/** Active workspace members not yet assigned to any department (for Add member pickers). */
export async function listUnassignedMembers(actor: Actor) {
  if (!isSuperAdmin(actor.role)) {
    // Dept admins can only recruit unassigned people into departments they admin.
    const adminOf = await q(
      pool(),
      `select department_id from department_members where member_id=$1 and is_admin`,
      [actor.id],
    );
    if (!adminOf.length) throw forbidden("Only department admins can list unassigned members.", "admin_only");
  }
  const rows = await q(
    pool(),
    `select m.id, m.display_name, m.email, m.state
       from members m
      where m.workspace_id = $1
        and m.state <> 'inactive'
        and m.role <> 'super_admin'
        and not exists (select 1 from department_members dm where dm.member_id = m.id)
      order by m.display_name`,
    [actor.workspaceId],
  );
  return { items: rows };
}

export async function listMembersByDepartments(actor: Actor, departmentIds: string[]) {
  const ids = [...new Set(departmentIds.filter(Boolean))];
  if (!ids.length) return { items: [] as any[] };
  // Caller must be able to see departments list; super admin or any dept membership is enough via listDepartments.
  const rows = await q(
    pool(),
    `select distinct m.id, m.display_name, m.email, m.role, m.state,
            coalesce(
              (select string_agg(d.name, ', ' order by d.name)
                 from department_members dm2
                 join departments d on d.id=dm2.department_id
                where dm2.member_id=m.id and dm2.department_id = any($2::uuid[])),
              ''
            ) as department_names
       from department_members dm
       join members m on m.id = dm.member_id
       join departments d on d.id = dm.department_id
      where dm.department_id = any($2::uuid[])
        and d.workspace_id = $1
        and d.archived_at is null
        and m.state <> 'inactive'
      order by m.display_name`,
    [actor.workspaceId, ids],
  );
  return { items: rows };
}

export async function getDepartment(actor: Actor, id: string) {
  const d = await maybeOne(pool(), `select * from departments where id=$1 and workspace_id=$2`, [id, actor.workspaceId]);
  if (!d) throw notFound("Department");
  if (!isSuperAdmin(actor.role) && !(await isDepartmentAdmin(pool(), actor, id))) {
    const m = await maybeOne(pool(), `select 1 from department_members where department_id=$1 and member_id=$2`, [id, actor.id]);
    if (!m) throw forbidden("You do not have access to this department.", "department_forbidden");
  }
  const members = await q(
    pool(),
    `select dm.*, m.display_name, m.email, m.role as workspace_role, m.state
       from department_members dm
       join members m on m.id = dm.member_id
      where dm.department_id=$1
      order by dm.is_admin desc, m.display_name`,
    [id],
  );
  return { ...d, members };
}

export async function createDepartment(actor: Actor, input: unknown) {
  requireSuperAdmin(actor);
  const data = parse(departmentCreateSchema, input);
  return tx(async (c) => {
    const row = await one(
      c,
      `insert into departments (workspace_id, name, description, created_by)
       values ($1,$2,$3,$4) returning *`,
      [actor.workspaceId, data.name, data.description ?? "", actor.id],
    );
    await logActivity(c, actor, { action: "department.created", entityType: "department", entityId: row.id, newValues: { name: row.name } });
    return row;
  });
}

export async function updateDepartment(actor: Actor, id: string, input: unknown) {
  await requireDepartmentAdmin(pool(), actor, id);
  const data = parse(departmentUpdateSchema, input);
  return tx(async (c) => {
    const d = await maybeOne(c, `select * from departments where id=$1 and workspace_id=$2 for update`, [id, actor.workspaceId]);
    if (!d) throw notFound("Department");
    if (d.archived_at) throw invalid("Archived departments cannot be edited.");
    const row = await one(
      c,
      `update departments set
         name = coalesce($3, name),
         description = coalesce($4, description),
         version = version + 1,
         updated_at = now()
       where id=$1 and workspace_id=$2 returning *`,
      [id, actor.workspaceId, data.name ?? null, data.description ?? null],
    );
    await logActivity(c, actor, { action: "department.updated", entityType: "department", entityId: id, newValues: data });
    return row;
  });
}

export async function archiveDepartment(actor: Actor, id: string) {
  requireSuperAdmin(actor);
  return tx(async (c) => {
    const d = await maybeOne(c, `select * from departments where id=$1 and workspace_id=$2 for update`, [id, actor.workspaceId]);
    if (!d) throw notFound("Department");
    const open = await maybeOne(
      c,
      `select count(*)::int as n from sprints where managing_department_id=$1 and status in ('planning','current')`,
      [id],
    );
    if (open && open.n > 0) throw invalid("Resolve active sprints managed by this department before archiving.");
    const admins = await q(c, `select member_id from department_members where department_id=$1 and is_admin`, [id]);
    if (admins.length) throw invalid("Remove Department Admins before archiving, or transfer their responsibilities.");
    const row = await one(
      c,
      `update departments set archived_at=now(), archived_by=$2, updated_at=now() where id=$1 returning *`,
      [id, actor.id],
    );
    await logActivity(c, actor, { action: "department.archived", entityType: "department", entityId: id });
    return row;
  });
}

/** Permanently delete a department (Super Admin). Blocked while any sprint still references it. */
export async function deleteDepartment(actor: Actor, id: string) {
  requireSuperAdmin(actor);
  return tx(async (c) => {
    const d = await maybeOne(c, `select * from departments where id=$1 and workspace_id=$2 for update`, [id, actor.workspaceId]);
    if (!d) throw notFound("Department");
    const remaining = await one(c, `select count(*)::int as n from departments where workspace_id=$1`, [actor.workspaceId]);
    if (remaining.n <= 1) throw invalid("You cannot delete the last department in the company.");
    const sprints = await one(c, `select count(*)::int as n from sprints where managing_department_id=$1`, [id]);
    if (sprints.n > 0)
      throw invalid("Move or close all sprints managed by this department before deleting it.", {
        fields: { sprints: String(sprints.n) },
      });
    const participating = await one(
      c,
      `select count(*)::int as n from sprint_participating_departments where department_id=$1`,
      [id],
    );
    if (participating.n > 0) throw invalid("Remove this department from participating sprint lists before deleting it.");
    await c.query(`delete from departments where id=$1 and workspace_id=$2`, [id, actor.workspaceId]);
    await logActivity(c, actor, {
      action: "department.deleted",
      entityType: "department",
      entityId: id,
      oldValues: { name: d.name },
    });
    return { ok: true };
  });
}

export async function upsertDepartmentMember(actor: Actor, departmentId: string, input: unknown) {
  await requireDepartmentAdmin(pool(), actor, departmentId);
  const data = parse(departmentMemberSchema, input);
  return tx(async (c) => {
    const d = await maybeOne(c, `select * from departments where id=$1 and workspace_id=$2`, [departmentId, actor.workspaceId]);
    if (!d || d.archived_at) throw notFound("Department");
    const m = await maybeOne(c, `select * from members where id=$1 and workspace_id=$2`, [data.member_id, actor.workspaceId]);
    if (!m) throw notFound("Member");
    if (data.is_admin && !isSuperAdmin(actor.role)) {
      // Dept admins may appoint other admins only if Super Admin — plan: Dept Admin manages staff; Super Admin appoints Dept Admins
      throw forbidden("Only the Super Admin can appoint Department Admins.", "super_admin_only");
    }
    // One department per person: already assigned elsewhere cannot be added here.
    const elsewhere = await maybeOne(
      c,
      `select d.name
         from department_members dm
         join departments d on d.id = dm.department_id
        where dm.member_id=$1 and dm.department_id<>$2
        limit 1`,
      [data.member_id, departmentId],
    );
    if (elsewhere) {
      throw invalid(`${m.display_name} is already in ${elsewhere.name}. Remove them there first.`, {
        fields: { member_id: "Already in another department" },
      });
    }
    // Primary is internal (home dept for display); sole membership is always primary.
    const makePrimary = true;
    await c.query(`update department_members set is_primary=false where member_id=$1 and department_id<>$2`, [
      data.member_id,
      departmentId,
    ]);
    await c.query(
      `insert into department_members (department_id, member_id, is_primary, is_admin)
       values ($1,$2,$3,coalesce($4,false))
       on conflict (department_id, member_id) do update set
         is_primary = true,
         is_admin = coalesce($4, department_members.is_admin)`,
      [departmentId, data.member_id, makePrimary, data.is_admin ?? null],
    );
    await logActivity(c, actor, {
      action: "department.member_upserted",
      entityType: "department",
      entityId: departmentId,
      newValues: data,
    });
    return getDepartment(actor, departmentId);
  });
}

export async function removeDepartmentMember(actor: Actor, departmentId: string, memberId: string) {
  await requireDepartmentAdmin(pool(), actor, departmentId);
  return tx(async (c) => {
    const row = await maybeOne(
      c,
      `select * from department_members where department_id=$1 and member_id=$2 for update`,
      [departmentId, memberId],
    );
    if (!row) throw notFound("Department member");
    if (row.is_admin) {
      const others = await one(
        c,
        `select count(*)::int as n from department_members where department_id=$1 and is_admin and member_id<>$2`,
        [departmentId, memberId],
      );
      if (others.n === 0 && !isSuperAdmin(actor.role))
        throw invalid("Appoint another Department Admin before removing the last one.");
    }
    await c.query(`delete from department_members where department_id=$1 and member_id=$2`, [departmentId, memberId]);
    if (row.is_primary) {
      // Quietly promote another membership so roster removal never blocks on "primary".
      await c.query(
        `update department_members set is_primary=true
          where member_id=$1 and department_id=(
            select department_id from department_members where member_id=$1 order by department_id limit 1
          )`,
        [memberId],
      );
    }
    await logActivity(c, actor, { action: "department.member_removed", entityType: "department", entityId: departmentId, note: memberId });
    return { ok: true };
  });
}

/** Set or clear department admin flag (Super Admin only). */
export async function setDepartmentAdmin(actor: Actor, departmentId: string, memberId: string, isAdmin: boolean) {
  requireSuperAdmin(actor);
  return tx(async (c) => {
    const m = await maybeOne(c, `select 1 from department_members where department_id=$1 and member_id=$2`, [departmentId, memberId]);
    if (!m) {
      await c.query(`insert into department_members (department_id, member_id, is_primary, is_admin) values ($1,$2,false,$3)`, [
        departmentId,
        memberId,
        isAdmin,
      ]);
    } else {
      await c.query(`update department_members set is_admin=$3 where department_id=$1 and member_id=$2`, [
        departmentId,
        memberId,
        isAdmin,
      ]);
    }
    await logActivity(c, actor, {
      action: isAdmin ? "department.admin_appointed" : "department.admin_removed",
      entityType: "department",
      entityId: departmentId,
      note: memberId,
    });
    return getDepartment(actor, departmentId);
  });
}

void addProjectMember;

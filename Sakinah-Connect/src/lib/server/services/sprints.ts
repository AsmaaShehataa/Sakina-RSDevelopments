import { tx, one, maybeOne, q, pool } from "../db";
import type { Actor } from "../auth";
import { conflict, forbidden, invalid, notFound, parse } from "../errors";
import { logActivity, notify } from "../core";
import {
  ensureSprintMembership,
  isDepartmentAdmin,
  isSprintMember,
  isSupervisingAdmin,
  requireDepartmentAdmin,
  requireSprintMember,
  requireSuperAdmin,
  requireSupervisingAdmin,
  visibleSprintsSql,
} from "../authz";
import { isSuperAdmin } from "../../shared/roles";
import {
  sprintCreateSchema,
  sprintMemberSchema,
  sprintUpdateSchema,
} from "../../shared/validation";
import * as R from "../readmodels";

function sprintDto(row: any, stats?: { total: number; done: number }, limited = false) {
  const total = stats?.total ?? Number(row.task_total ?? 0);
  const done = stats?.done ?? Number(row.task_done ?? 0);
  const base = {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    status: row.status,
    starts_on: row.starts_on,
    ends_on: row.ends_on,
    key_prefix: row.key_prefix || "SP",
    managing_department_id: row.managing_department_id,
    managing_department_name: row.managing_department_name ?? null,
    planning_notes: row.planning_notes ?? "",
    position: row.position,
    closed_at: row.closed_at,
    closure_reason: limited ? undefined : row.closure_reason,
    closure_kind: row.closure_kind,
    created_at: row.created_at,
    updated_at: row.updated_at,
    project_total: Number(row.project_total ?? 0),
    task_total: total,
    task_done: done,
    completion_pct: total === 0 ? 0 : Math.round((done / total) * 100),
  };
  return base;
}

const STATS_VISIBLE = (actorId: string, isSA: boolean) => `
  (select count(*)::int from projects p
    where p.sprint_id = s.id and p.deleted_at is null
      and (${isSA ? "true" : `exists (select 1 from project_members pm where pm.project_id=p.id and pm.member_id='${actorId}')`})
  ) as project_total,
  (select count(*)::int from tasks t
    left join projects p on p.id = t.project_id
    where t.deleted_at is null
      and (p.sprint_id = s.id or (t.project_id is null and t.sprint_id = s.id))
      and (${isSA ? "true" : `(
        (t.project_id is not null and exists (select 1 from project_members pm where pm.project_id=t.project_id and pm.member_id='${actorId}'))
        or (t.project_id is null and (
          exists (select 1 from sprint_members sm where sm.sprint_id = t.sprint_id and sm.member_id='${actorId}')
          or exists (select 1 from sprint_admins sa where sa.sprint_id = t.sprint_id and sa.member_id='${actorId}')
        ))
      )`})
  ) as task_total,
  (select count(*)::int from tasks t
    left join projects p on p.id = t.project_id
    where t.deleted_at is null and t.stage='successfully_done'
      and (p.sprint_id = s.id or (t.project_id is null and t.sprint_id = s.id))
      and (${isSA ? "true" : `(
        (t.project_id is not null and exists (select 1 from project_members pm where pm.project_id=t.project_id and pm.member_id='${actorId}'))
        or (t.project_id is null and (
          exists (select 1 from sprint_members sm where sm.sprint_id = t.sprint_id and sm.member_id='${actorId}')
          or exists (select 1 from sprint_admins sa where sa.sprint_id = t.sprint_id and sa.member_id='${actorId}')
        ))
      )`})
  ) as task_done
`;

export async function listSprints(actor: Actor) {
  const vis = visibleSprintsSql(actor, 1);
  const sa = isSuperAdmin(actor.role);
  const rows = await q(
    pool(),
    `select s.*, d.name as managing_department_name, ${STATS_VISIBLE(actor.id, sa)}
       from sprints s
       join departments d on d.id = s.managing_department_id
      where ${vis.sql}
      order by case s.status when 'current' then 0 when 'planning' then 1 else 2 end, s.starts_on desc nulls last, s.created_at desc`,
    vis.params,
  );
  return { items: rows.map((r) => sprintDto(r)) };
}

export async function getSprint(actor: Actor, sprintId: string) {
  await requireSprintMember(pool(), actor, sprintId);
  const sa = isSuperAdmin(actor.role);
  const supervising = await isSupervisingAdmin(pool(), actor, sprintId);
  const s = await maybeOne(
    pool(),
    `select s.*, d.name as managing_department_name, ${STATS_VISIBLE(actor.id, sa)}
       from sprints s
       join departments d on d.id = s.managing_department_id
      where s.id=$1 and s.workspace_id=$2 and s.deleted_at is null`,
    [sprintId, actor.workspaceId],
  );
  if (!s) throw notFound("Sprint");

  const projects = await R.listProjects(pool(), actor, { sprint_id: sprintId });
  const canDelete = isSuperAdmin(actor.role);
  let members: any[] = [];
  if (supervising || sa) {
    members = await q(
      pool(),
      `select m.id, m.display_name, m.email,
              exists(select 1 from sprint_admins sa where sa.sprint_id=$1 and sa.member_id=m.id) as is_admin,
              (select d.name from department_members dm join departments d on d.id=dm.department_id
                where dm.member_id=m.id and dm.is_primary limit 1) as department_name
         from sprint_members sm
         join members m on m.id = sm.member_id
        where sm.sprint_id=$1
        order by m.display_name`,
      [sprintId],
    );
  } else {
    // Collaborators within accessible projects only
    members = await q(
      pool(),
      `select distinct m.id, m.display_name,
              (select d.name from department_members dm join departments d on d.id=dm.department_id
                where dm.member_id=m.id and dm.is_primary limit 1) as department_name
         from project_members pm
         join projects p on p.id = pm.project_id
         join members m on m.id = pm.member_id
        where p.sprint_id=$1 and p.deleted_at is null
          and exists (select 1 from project_members mine where mine.project_id=p.id and mine.member_id=$2)
        order by m.display_name`,
      [sprintId, actor.id],
    );
  }

  const participating = await q(
    pool(),
    `select d.id, d.name from sprint_participating_departments spd
     join departments d on d.id = spd.department_id where spd.sprint_id=$1`,
    [sprintId],
  );
  const admins = supervising
    ? await q(
        pool(),
        `select m.id, m.display_name from sprint_admins sa join members m on m.id=sa.member_id where sa.sprint_id=$1`,
        [sprintId],
      )
    : [];

  return {
    sprint: sprintDto(s, undefined, !supervising),
    projects: projects.items,
    members,
    participating_departments: participating,
    admins,
    can_manage: supervising,
    can_delete: canDelete,
  };
}

/** Soft-delete a sprint. Super Admin only. Cascades soft-delete to its projects. */
export async function deleteSprint(actor: Actor, sprintId: string, confirm?: boolean) {
  requireSuperAdmin(actor);
  // Ensure sprint exists in this workspace before delete.
  const exists = await maybeOne(
    pool(),
    `select id from sprints where id=$1 and workspace_id=$2 and deleted_at is null`,
    [sprintId, actor.workspaceId],
  );
  if (!exists) throw notFound("Sprint");
  return tx(async (c) => {
    const s = await maybeOne(
      c,
      `select * from sprints where id=$1 and workspace_id=$2 and deleted_at is null for update`,
      [sprintId, actor.workspaceId],
    );
    if (!s) throw notFound("Sprint");
    const impact = await one(
      c,
      `select
         (select count(*) from projects where sprint_id=$1 and deleted_at is null)::int as projects,
         (select count(*) from milestones m join projects p on p.id=m.project_id where p.sprint_id=$1 and m.deleted_at is null and p.deleted_at is null)::int as milestones,
         (select count(*) from tasks t join projects p on p.id=t.project_id where p.sprint_id=$1 and t.deleted_at is null and p.deleted_at is null)::int as tasks`,
      [sprintId],
    );
    if (!confirm && (impact.projects || impact.milestones || impact.tasks)) {
      throw conflict(
        `Deleting this sprint also deletes ${impact.projects} project(s), ${impact.milestones} milestone(s) and ${impact.tasks} task(s). You can restore them from Deleted items.`,
        "confirmation_required",
        { impact },
      );
    }
    const batch = crypto.randomUUID();
    await c.query(
      `update subtasks set deleted_at=now(), deleted_by=$2, delete_batch=$3
        where task_id in (select t.id from tasks t join projects p on p.id=t.project_id where p.sprint_id=$1 and t.deleted_at is null)
          and deleted_at is null`,
      [sprintId, actor.id, batch],
    );
    await c.query(
      `update tasks set deleted_at=now(), deleted_by=$2, delete_batch=$3, version=version+1
        where project_id in (select id from projects where sprint_id=$1 and deleted_at is null) and deleted_at is null`,
      [sprintId, actor.id, batch],
    );
    await c.query(
      `update milestones set deleted_at=now(), deleted_by=$2, delete_batch=$3, version=version+1
        where project_id in (select id from projects where sprint_id=$1 and deleted_at is null) and deleted_at is null`,
      [sprintId, actor.id, batch],
    );
    await c.query(
      `update projects set deleted_at=now(), deleted_by=$2, delete_batch=$3, current_milestone_id=null, version=version+1
        where sprint_id=$1 and deleted_at is null`,
      [sprintId, actor.id, batch],
    );
    await c.query(
      `update sprints set deleted_at=now(), deleted_by=$2, delete_batch=$3, updated_at=now() where id=$1`,
      [sprintId, actor.id, batch],
    );
    await logActivity(c, actor, {
      action: "sprint.deleted",
      entityType: "sprint",
      entityId: sprintId,
      oldValues: { name: s.name },
      newValues: { impact },
    });
    return { ok: true, impact };
  });
}

export async function createSprint(actor: Actor, input: unknown) {
  const data = parse(sprintCreateSchema, input);
  const included =
    data.included_department_ids?.length
      ? [...new Set(data.included_department_ids)]
      : data.participating_department_ids?.length
        ? [...new Set(data.participating_department_ids)]
        : data.managing_department_id
          ? [data.managing_department_id]
          : [];
  if (!included.length) throw invalid("Select at least one included department.", { fields: { included_department_ids: "Required" } });
  const managingId = data.managing_department_id ?? included[0];
  // Super Admin can create for any depts; otherwise must admin the managing department.
  if (!isSuperAdmin(actor.role)) await requireDepartmentAdmin(pool(), actor, managingId);

  const adminIds = [...new Set(data.admin_ids ?? [])];
  if (!adminIds.length) throw invalid("Select at least one Sprint Admin.", { fields: { admin_ids: "Required" } });

  return tx(async (c) => {
    if (data.ends_on < data.starts_on) throw invalid("Due date cannot be earlier than start date.");

    // Validate included departments belong to this workspace and are active.
    const depts = await q(
      c,
      `select id from departments where workspace_id=$1 and archived_at is null and id = any($2::uuid[])`,
      [actor.workspaceId, included],
    );
    if (depts.length !== included.length) throw invalid("One or more included departments are invalid.", { fields: { included_department_ids: "Invalid" } });

    // Resolve roster from department membership.
    const poolMembers = await q(
      c,
      `select distinct m.id
         from department_members dm
         join members m on m.id=dm.member_id
        where dm.department_id = any($1::uuid[]) and m.state <> 'inactive'`,
      [included],
    );
    const poolIds = new Set(poolMembers.map((r) => r.id as string));
    let memberIds = data.member_ids?.length ? [...new Set(data.member_ids)] : [...poolIds];
    for (const mid of memberIds) {
      if (!poolIds.has(mid)) throw invalid("Members must belong to the included departments.", { fields: { member_ids: "Invalid member" } });
    }
    for (const aid of adminIds) {
      if (!poolIds.has(aid) && aid !== actor.id) {
        throw invalid("Sprint Admins must be members of the included departments.", { fields: { admin_ids: "Invalid admin" } });
      }
    }
    // Ensure admins are also members.
    memberIds = [...new Set([...memberIds, ...adminIds, actor.id])];

    const start = data.starts_on;
    const end = data.ends_on;
    const status = data.status ?? "planning";
    if (status === "current") {
      const existing = await maybeOne(
        c,
        `select id, name from sprints where workspace_id=$1 and status='current' and deleted_at is null`,
        [actor.workspaceId],
      );
      if (existing) {
        throw conflict(
          `“${existing.name}” is already Current. Only one Current sprint can be active at a time.`,
          "one_current_sprint",
          { existing_id: existing.id, existing_name: existing.name },
        );
      }
    }
    const max = await one(c, `select coalesce(max(position),0)::int as n from sprints where workspace_id=$1 and deleted_at is null`, [
      actor.workspaceId,
    ]);
    const row = await one(
      c,
      `insert into sprints (workspace_id, name, description, status, starts_on, ends_on, planning_notes, managing_department_id, position, closed_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9, case when $4::text = 'closed' then now() else null end) returning *`,
      [
        actor.workspaceId,
        data.name,
        data.description ?? "",
        status,
        start,
        end,
        data.planning_notes ?? "",
        managingId,
        max.n + 1,
      ],
    );
    for (const deptId of included) {
      await c.query(`insert into sprint_participating_departments (sprint_id, department_id) values ($1,$2) on conflict do nothing`, [
        row.id,
        deptId,
      ]);
    }
    for (const mid of memberIds) {
      await ensureSprintMembership(c, row.id, mid);
    }
    for (const adminId of adminIds) {
      await c.query(`insert into sprint_admins (sprint_id, member_id) values ($1,$2) on conflict do nothing`, [row.id, adminId]);
      await ensureSprintMembership(c, row.id, adminId);
    }
    // Creator remains able to administer what they created.
    await c.query(`insert into sprint_admins (sprint_id, member_id) values ($1,$2) on conflict do nothing`, [row.id, actor.id]);
    await ensureSprintMembership(c, row.id, actor.id);
    await logActivity(c, actor, {
      action: "sprint.created",
      entityType: "sprint",
      entityId: row.id,
      newValues: { name: row.name, included_departments: included.length, members: memberIds.length, admins: adminIds.length },
    });
    return sprintDto(row, { total: 0, done: 0 });
  });
}

export async function updateSprint(actor: Actor, sprintId: string, input: unknown) {
  await requireSupervisingAdmin(pool(), actor, sprintId);
  const data = parse(sprintUpdateSchema, input);
  return tx(async (c) => {
    const s = await maybeOne(
      c,
      `select * from sprints where id=$1 and workspace_id=$2 and deleted_at is null for update`,
      [sprintId, actor.workspaceId],
    );
    if (!s) throw notFound("Sprint");
    if (s.status === "closed" && data.status && data.status !== "closed") {
      // allow reopening via status change
    } else if (s.status === "closed" && data.status === undefined) {
      throw forbidden("Closed sprints are read-only.", "sprint_closed");
    } else if (s.status === "closed" && data.status === "closed" && Object.keys(data).some((k) => k !== "status" && (data as any)[k] !== undefined)) {
      throw forbidden("Closed sprints are read-only.", "sprint_closed");
    }
    if (data.starts_on && data.ends_on && data.ends_on < data.starts_on) throw invalid("Due date cannot be earlier than start date.");

    const included =
      data.included_department_ids !== undefined ? [...new Set(data.included_department_ids)] : null;
    if (included) {
      const depts = await q(
        c,
        `select id from departments where workspace_id=$1 and archived_at is null and id = any($2::uuid[])`,
        [actor.workspaceId, included],
      );
      if (depts.length !== included.length)
        throw invalid("One or more included departments are invalid.", { fields: { included_department_ids: "Invalid" } });
    }

    let memberIds = data.member_ids !== undefined ? [...new Set(data.member_ids)] : null;
    let adminIds = data.admin_ids !== undefined ? [...new Set(data.admin_ids)] : null;
    if (included && (memberIds || adminIds)) {
      const poolMembers = await q(
        c,
        `select distinct m.id
           from department_members dm
           join members m on m.id=dm.member_id
          where dm.department_id = any($1::uuid[]) and m.state <> 'inactive'`,
        [included],
      );
      const poolIds = new Set(poolMembers.map((r) => r.id as string));
      if (memberIds) {
        for (const mid of memberIds) {
          if (!poolIds.has(mid))
            throw invalid("Members must belong to the included departments.", { fields: { member_ids: "Invalid member" } });
        }
      }
      if (adminIds) {
        for (const aid of adminIds) {
          if (!poolIds.has(aid) && aid !== actor.id)
            throw invalid("Sprint Admins must be members of the included departments.", { fields: { admin_ids: "Invalid admin" } });
        }
        memberIds = [...new Set([...(memberIds ?? [...poolIds]), ...adminIds])];
      }
    }

    if (data.status === "current") {
      const existing = await maybeOne(
        c,
        `select id, name from sprints where workspace_id=$1 and status='current' and deleted_at is null and id<>$2`,
        [actor.workspaceId, sprintId],
      );
      if (existing) {
        throw conflict(
          `“${existing.name}” is already Current. Only one Current sprint can be active at a time.`,
          "one_current_sprint",
          { existing_id: existing.id, existing_name: existing.name },
        );
      }
    }

    const managingId = included?.[0] ?? null;
    const row = await one(
      c,
      `update sprints set
         name = coalesce($3, name),
         description = coalesce($4, description),
         starts_on = case when $5::boolean then $6::date else starts_on end,
         ends_on = case when $7::boolean then $8::date else ends_on end,
         planning_notes = coalesce($9, planning_notes),
         status = coalesce($10, status),
         managing_department_id = coalesce($11::uuid, managing_department_id),
         closed_at = case
           when $10::text = 'closed' then coalesce(closed_at, now())
           when $10::text in ('planning','current') then null
           else closed_at
         end,
         updated_at = now()
       where id=$1 and workspace_id=$2 returning *`,
      [
        sprintId,
        actor.workspaceId,
        data.name ?? null,
        data.description ?? null,
        data.starts_on !== undefined,
        data.starts_on ?? null,
        data.ends_on !== undefined,
        data.ends_on ?? null,
        data.planning_notes ?? null,
        data.status ?? null,
        managingId,
      ],
    );

    if (included) {
      await c.query(`delete from sprint_participating_departments where sprint_id=$1 and not (department_id = any($2::uuid[]))`, [
        sprintId,
        included,
      ]);
      for (const deptId of included) {
        await c.query(
          `insert into sprint_participating_departments (sprint_id, department_id) values ($1,$2) on conflict do nothing`,
          [sprintId, deptId],
        );
      }
    }

    if (memberIds) {
      const existing = await q(c, `select member_id from sprint_members where sprint_id=$1`, [sprintId]);
      const want = new Set(memberIds);
      for (const mid of memberIds) await ensureSprintMembership(c, sprintId, mid);
      for (const row of existing) {
        const mid = row.member_id as string;
        if (want.has(mid)) continue;
        const onProject = await maybeOne(
          c,
          `select 1 from project_members pm
             join projects p on p.id=pm.project_id
            where p.sprint_id=$1 and pm.member_id=$2 and p.deleted_at is null`,
          [sprintId, mid],
        );
        if (onProject) {
          throw invalid("Cannot remove a sprint member who is still on a project in this sprint.", {
            fields: { member_ids: "Member tied to a project" },
          });
        }
        await c.query(`delete from sprint_admins where sprint_id=$1 and member_id=$2`, [sprintId, mid]);
        await c.query(`delete from sprint_members where sprint_id=$1 and member_id=$2`, [sprintId, mid]);
      }
    }

    if (adminIds) {
      await c.query(`delete from sprint_admins where sprint_id=$1 and not (member_id = any($2::uuid[]))`, [sprintId, adminIds]);
      for (const adminId of adminIds) {
        await ensureSprintMembership(c, sprintId, adminId);
        await c.query(`insert into sprint_admins (sprint_id, member_id) values ($1,$2) on conflict do nothing`, [sprintId, adminId]);
      }
    }

    await logActivity(c, actor, { action: "sprint.updated", entityType: "sprint", entityId: sprintId, newValues: data });
    return sprintDto(row);
  });
}

export async function addSprintMembers(actor: Actor, sprintId: string, input: unknown) {
  await requireSupervisingAdmin(pool(), actor, sprintId);
  const data = parse(sprintMemberSchema, input);
  return tx(async (c) => {
    const s = await maybeOne(c, `select * from sprints where id=$1 and workspace_id=$2`, [sprintId, actor.workspaceId]);
    if (!s) throw notFound("Sprint");
    if (s.status === "closed") throw forbidden("Closed sprints are read-only.", "sprint_closed");
    for (const mid of data.member_ids) {
      await ensureSprintMembership(c, sprintId, mid);
    }
    await notify(c, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: data.member_ids,
      kind: "sprint_assignment",
      title: `${actor.displayName} added you to sprint ${s.name}`,
      payload: { sprint_id: sprintId },
      dedupe: `sprint-assign:${sprintId}:${data.member_ids.slice().sort().join(",")}`,
    });
    await logActivity(c, actor, {
      action: "sprint.members_added",
      entityType: "sprint",
      entityId: sprintId,
      note: `${data.member_ids.length} member(s)`,
    });
    return { added: data.member_ids.length };
  });
}

export async function removeSprintMember(actor: Actor, sprintId: string, memberId: string) {
  await requireSupervisingAdmin(pool(), actor, sprintId);
  return tx(async (c) => {
    const projects = await q(
      c,
      `select p.id from projects p
       join project_members pm on pm.project_id=p.id
       where p.sprint_id=$1 and pm.member_id=$2 and p.deleted_at is null`,
      [sprintId, memberId],
    );
    if (projects.length) throw invalid("Resolve project memberships for this user before removing them from the sprint.");
    await c.query(`delete from sprint_admins where sprint_id=$1 and member_id=$2`, [sprintId, memberId]);
    const r = await c.query(`delete from sprint_members where sprint_id=$1 and member_id=$2`, [sprintId, memberId]);
    if (!r.rowCount) throw notFound("Sprint member");
    await logActivity(c, actor, { action: "sprint.member_removed", entityType: "sprint", entityId: sprintId, note: memberId });
    return { ok: true };
  });
}

export async function setSprintAdmin(actor: Actor, sprintId: string, memberId: string, isAdmin: boolean) {
  // Managing dept admin or super admin
  const s = await maybeOne(pool(), `select * from sprints where id=$1 and workspace_id=$2`, [sprintId, actor.workspaceId]);
  if (!s) throw notFound("Sprint");
  if (!(await isDepartmentAdmin(pool(), actor, s.managing_department_id)) && !isSuperAdmin(actor.role)) {
    throw forbidden("Only the managing Department Admin can appoint Sprint Admins.", "department_admin_only");
  }
  return tx(async (c) => {
    if (isAdmin) {
      await ensureSprintMembership(c, sprintId, memberId);
      await c.query(`insert into sprint_admins (sprint_id, member_id) values ($1,$2) on conflict do nothing`, [sprintId, memberId]);
    } else {
      const others = await one(c, `select count(*)::int as n from sprint_admins where sprint_id=$1 and member_id<>$2`, [
        sprintId,
        memberId,
      ]);
      if (others.n === 0) throw invalid("Appoint another Sprint Admin before removing the last one.");
      await c.query(`delete from sprint_admins where sprint_id=$1 and member_id=$2`, [sprintId, memberId]);
    }
    await logActivity(c, actor, {
      action: isAdmin ? "sprint.admin_appointed" : "sprint.admin_removed",
      entityType: "sprint",
      entityId: sprintId,
      note: memberId,
    });
    return { ok: true };
  });
}

/** Limited picker for Project Owners: sprint members not on the project. */
export async function sprintMemberPicker(actor: Actor, sprintId: string, projectId?: string) {
  await requireSprintMember(pool(), actor, sprintId);
  const rows = await q(
    pool(),
    `select m.id, m.display_name,
            (select d.name from department_members dm join departments d on d.id=dm.department_id
              where dm.member_id=m.id and dm.is_primary limit 1) as department_name
       from sprint_members sm
       join members m on m.id = sm.member_id
      where sm.sprint_id=$1
        and ($2::uuid is null or not exists (
          select 1 from project_members pm where pm.project_id=$2 and pm.member_id=m.id
        ))
      order by m.display_name`,
    [sprintId, projectId ?? null],
  );
  return {
    items: rows.map((r) => ({
      id: r.id,
      label: `${r.display_name} — ${r.department_name || "No department"}`,
      display_name: r.display_name,
      department_name: r.department_name,
    })),
  };
}

void isSprintMember;

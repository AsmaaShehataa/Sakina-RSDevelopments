import crypto from "node:crypto";
import { tx, one, maybeOne, q, pool } from "../db";
import type { Actor } from "../auth";
import { forbidden, invalid, notFound, parse } from "../errors";
import { logActivity, notify } from "../core";
import {
  isProjectAdministrator,
  isProjectMember,
  requireProjectMember,
  requireSuperAdmin,
} from "../authz";
import { isSuperAdmin } from "../../shared/roles";
import { driveLinkSchema, projectEventCreateSchema } from "../../shared/validation";

export async function addDriveLink(actor: Actor, taskId: string, input: unknown) {
  const data = parse(driveLinkSchema, input);
  return tx(async (c) => {
    const t = await maybeOne(
      c,
      `select t.*, p.sprint_id from tasks t join projects p on p.id=t.project_id
        where t.id=$1 and t.workspace_id=$2 and t.deleted_at is null`,
      [taskId, actor.workspaceId],
    );
    if (!t) throw notFound("Task");
    await requireProjectMember(c, actor, t.project_id);
    const sprint = await one(c, `select status from sprints where id=$1`, [t.sprint_id]);
    if (sprint.status === "closed") throw forbidden("Closed sprints are read-only.", "sprint_closed");
    const key = `drive:${crypto.randomUUID()}`;
    const row = await one(
      c,
      `insert into attachments (workspace_id, task_id, name, kind, drive_url, mime, size, checksum, storage_key, uploader_id)
       values ($1,$2,$3,'drive_link',$4,null,null,null,$5,$6) returning *`,
      [actor.workspaceId, taskId, data.name, data.drive_url, key, actor.id],
    );
    await logActivity(c, actor, {
      action: "attachment.drive_link_added",
      entityType: "attachment",
      entityId: row.id,
      taskId,
      projectId: t.project_id,
      note: "Drive link stored; Drive permissions are separate",
    });
    return {
      ...row,
      notice:
        "This stores a shareable link only. Ensure Google Drive sharing allows intended collaborators to open the file. The link is not made public automatically.",
    };
  });
}

async function eventRows(whereSql: string, params: unknown[]) {
  return q(
    pool(),
    `select e.*, m.display_name as organizer_name,
            coalesce((select array_agg(ep.member_id) from project_event_participants ep where ep.event_id=e.id), '{}') as participant_ids
       from project_events e
       join members m on m.id = e.organizer_id
      where ${whereSql}
      order by e.starts_at`,
    params,
  );
}

export async function listEvents(actor: Actor, projectId: string) {
  await requireProjectMember(pool(), actor, projectId);
  const items = await eventRows(`e.project_id=$1 and e.deleted_at is null`, [projectId]);
  return { items };
}

export async function listTaskEvents(actor: Actor, taskId: string) {
  const t = await maybeOne(
    pool(),
    `select id, project_id from tasks where id=$1 and workspace_id=$2 and deleted_at is null`,
    [taskId, actor.workspaceId],
  );
  if (!t) throw notFound("Task");
  await requireProjectMember(pool(), actor, t.project_id);
  const items = await eventRows(`e.task_id=$1 and e.deleted_at is null`, [taskId]);
  const canManage = await isProjectAdministrator(pool(), actor, t.project_id);
  return { items, project_id: t.project_id, can_manage: canManage };
}

export async function createEvent(actor: Actor, input: unknown) {
  const data = parse(projectEventCreateSchema, input);
  return tx(async (c) => {
    await requireProjectMember(c, actor, data.project_id);
    const p = await one(c, `select p.*, s.status as sprint_status from projects p join sprints s on s.id=p.sprint_id where p.id=$1`, [
      data.project_id,
    ]);
    if (p.sprint_status === "closed") throw forbidden("Closed sprints are read-only.", "sprint_closed");
    if (new Date(data.ends_at) <= new Date(data.starts_at)) throw invalid("Event end must be after start.");
    // Any project member may schedule a meeting with teammates. Propose remains optional.
    const isAdmin = await isProjectAdministrator(c, actor, data.project_id);
    const status = data.propose === true && !isAdmin ? "proposed" : "scheduled";

    if (data.task_id) {
      const task = await maybeOne(
        c,
        `select 1 from tasks where id=$1 and project_id=$2 and workspace_id=$3 and deleted_at is null`,
        [data.task_id, data.project_id, actor.workspaceId],
      );
      if (!task) throw invalid("That task does not belong to this project.");
    }

    for (const pid of data.participant_ids ?? []) {
      const m = await maybeOne(c, `select 1 from project_members where project_id=$1 and member_id=$2`, [data.project_id, pid]);
      if (!m) throw invalid("Event participants must be project members.");
    }

    const row = await one(
      c,
      `insert into project_events (
         workspace_id, project_id, task_id, title, description, event_type, starts_at, ends_at,
         timezone, location, meeting_url, organizer_id, status
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
      [
        actor.workspaceId,
        data.project_id,
        data.task_id ?? null,
        data.title,
        data.description ?? "",
        data.event_type,
        data.starts_at,
        data.ends_at,
        data.timezone ?? "Africa/Cairo",
        data.location ?? null,
        data.meeting_url ?? null,
        actor.id,
        status,
      ],
    );
    const participantIds = data.participant_ids ?? [];
    for (const pid of participantIds) {
      await c.query(`insert into project_event_participants (event_id, member_id) values ($1,$2) on conflict do nothing`, [
        row.id,
        pid,
      ]);
    }
    const verb = status === "proposed" ? "proposed" : "scheduled";
    await notify(c, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: participantIds,
      kind: "event_changed",
      taskId: data.task_id ?? null,
      title: `${actor.displayName} ${verb} ${data.event_type}: ${data.title}`,
      payload: {
        project_id: data.project_id,
        event_id: row.id,
        task_id: data.task_id ?? null,
        starts_at: data.starts_at,
        event_type: data.event_type,
        status,
      },
      dedupe: `event-${verb}:${row.id}`,
    });
    await logActivity(c, actor, { action: "project_event.created", entityType: "project_event", entityId: row.id, projectId: data.project_id });
    return row;
  });
}

export async function cancelEvent(actor: Actor, eventId: string) {
  return tx(async (c) => {
    const e = await maybeOne(c, `select * from project_events where id=$1 and workspace_id=$2`, [eventId, actor.workspaceId]);
    if (!e) throw notFound("Event");
    const admin = await isProjectAdministrator(c, actor, e.project_id);
    if (!admin && e.organizer_id !== actor.id) {
      throw forbidden("Only the organizer or a project administrator can cancel this meeting.", "event_cancel_forbidden");
    }
    const row = await one(c, `update project_events set status='cancelled', updated_at=now() where id=$1 returning *`, [eventId]);
    const parts = await q(c, `select member_id from project_event_participants where event_id=$1`, [eventId]);
    await notify(c, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: parts.map((p) => p.member_id),
      kind: "event_changed",
      taskId: e.task_id ?? null,
      title: `${actor.displayName} cancelled ${e.event_type}: ${e.title}`,
      payload: {
        project_id: e.project_id,
        event_id: eventId,
        task_id: e.task_id ?? null,
        starts_at: e.starts_at,
        event_type: e.event_type,
        status: "cancelled",
      },
      dedupe: `event-cancel:${eventId}`,
    });
    await logActivity(c, actor, { action: "project_event.cancelled", entityType: "project_event", entityId: eventId });
    return row;
  });
}

export async function adminDashboard(actor: Actor, qy: Record<string, string>) {
  // Super Admin: company-wide. Dept admin: their managed sprints. Else: accessible only.
  const params: unknown[] = [actor.workspaceId];
  let sprintFilter = `s.workspace_id=$1 and s.deleted_at is null`;
  if (!isSuperAdmin(actor.role)) {
    params.push(actor.id);
    sprintFilter = `s.workspace_id=$1 and s.deleted_at is null and (
      exists (select 1 from sprint_admins sa where sa.sprint_id=s.id and sa.member_id=$2)
      or exists (select 1 from department_members dm where dm.department_id=s.managing_department_id and dm.member_id=$2 and dm.is_admin)
      or exists (select 1 from sprint_members sm where sm.sprint_id=s.id and sm.member_id=$2)
    )`;
  }

  if (qy.department_id) {
    params.push(qy.department_id);
    sprintFilter += ` and s.managing_department_id=$${params.length}`;
  }
  if (qy.sprint_status) {
    params.push(qy.sprint_status);
    sprintFilter += ` and s.status=$${params.length}`;
  }

  const sprintCounts = await one(
    pool(),
    `select count(*)::int as total,
            count(*) filter (where status='planning')::int as planning,
            count(*) filter (where status='current')::int as current,
            count(*) filter (where status='closed')::int as closed
       from sprints s where ${sprintFilter}`,
    params,
  );

  const taskParams = [...params];
  let taskFilter = `t.deleted_at is null and p.deleted_at is null and exists (select 1 from sprints s where s.id=p.sprint_id and ${sprintFilter})`;
  if (!isSuperAdmin(actor.role)) {
    taskFilter += ` and exists (select 1 from project_members pm where pm.project_id=t.project_id and pm.member_id=$2)`;
  }
  if (qy.project_id) {
    taskParams.push(qy.project_id);
    taskFilter += ` and t.project_id=$${taskParams.length}`;
  }
  if (qy.member_id) {
    taskParams.push(qy.member_id);
    taskFilter += ` and (t.assignee_id=$${taskParams.length} or exists (select 1 from task_assignees ta where ta.task_id=t.id and ta.member_id=$${taskParams.length}))`;
  }
  if (qy.priority) {
    taskParams.push(Number(qy.priority));
    taskFilter += ` and t.priority=$${taskParams.length}`;
  }

  const taskStats = await one(
    pool(),
    `select count(*)::int as total,
            count(*) filter (where t.stage='todo')::int as todo,
            count(*) filter (where t.stage='in_progress')::int as in_progress,
            count(*) filter (where t.stage='ready_for_review')::int as ready_for_review,
            count(*) filter (where t.stage='in_review')::int as in_review,
            count(*) filter (where t.stage='needs_changes')::int as needs_changes,
            count(*) filter (where t.stage='successfully_done')::int as successfully_done,
            count(*) filter (where t.due_date is not null and t.stage <> 'successfully_done' and t.due_date < current_date)::int as overdue
       from tasks t
       join projects p on p.id=t.project_id
      where ${taskFilter}`,
    taskParams,
  );

  const projectTotal = await one(
    pool(),
    `select count(*)::int as total from projects p
      where p.deleted_at is null and exists (select 1 from sprints s where s.id=p.sprint_id and ${sprintFilter})
        ${isSuperAdmin(actor.role) ? "" : "and exists (select 1 from project_members pm where pm.project_id=p.id and pm.member_id=$2)"}`,
    params,
  );

  const rolled = await one(
    pool(),
    `select count(distinct task_id)::int as n from rollover_events re
      where re.workspace_id=$1
        and exists (select 1 from sprints s where s.id=re.source_sprint_id and ${sprintFilter})`,
    params,
  );

  return {
    sprints: sprintCounts,
    projects: { total: projectTotal.total },
    tasks: taskStats,
    rolled_over_tasks: rolled.n,
  };
}

void isProjectMember;
void requireSuperAdmin;

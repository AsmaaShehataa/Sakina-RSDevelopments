import { Db, maybeOne, one, pool, q } from "./db";
import type { Actor } from "./auth";
import { notFound, invalid } from "./errors";
import { LIMITS, STAGES } from "../shared/constants";

// ------------------------------------------------------------------ workspace
export async function getWorkspace(db: Db, workspaceId: string) {
  return one(db, `select * from workspaces where id=$1`, [workspaceId]);
}

export function memberDto(m: any) {
  return {
    id: m.id,
    display_name: m.display_name,
    email: m.email,
    role: m.role,
    state: m.state,
    is_protected: m.is_protected,
    last_login_at: m.last_login_at,
    version: m.version,
    created_at: m.created_at,
  };
}

export async function listMembers(db: Db, actor: Actor) {
  const rows = await q(
    db,
    `select * from members where workspace_id=$1
      order by case role when 'super_admin' then 0 when 'manager' then 1 else 2 end, created_at`,
    [actor.workspaceId],
  );
  return rows.map(memberDto);
}

export async function sessionInfo(db: Db, actor: Actor) {
  const ws = await getWorkspace(db, actor.workspaceId);
  const members = await listMembers(db, actor);
  const me = members.find((m) => m.id === actor.id)!;
  const { loadAuthz } = await import("./authz");
  const authz = await loadAuthz(db, actor);
  const unread = await countUnreadNotifications(db, actor);
  return {
    me: { ...me, preferences: actor.preferences },
    workspace: {
      id: ws.id,
      name: ws.name,
      company_name: ws.company_name,
      primary_language: ws.primary_language,
      secondary_language: ws.secondary_language,
      timezone: ws.timezone,
      date_format: ws.date_format,
      time_format: ws.time_format,
      version: ws.version,
    },
    members,
    capabilities: {
      is_super_admin: authz.isSuperAdmin,
      department_admin_ids: authz.departmentAdminIds,
      sprint_admin_ids: authz.sprintAdminIds,
      primary_department_id: authz.primaryDepartmentId,
      home_path: "/today",
    },
    badges: { notifications_unread: unread },
  };
}

// ------------------------------------------------------------------ tasks
/** $ACCESS is replaced with a boolean SQL expr: whether the actor may see the project. */
const TASK_SELECT = `
  t.id, t.key, t.seq, t.project_id, t.milestone_id, t.sprint_id, t.title, t.description, t.expected_result, t.classification,
  t.assignee_id, t.assigned_by, t.priority, t.due_date, t.estimate_minutes, t.parent_task_id, t.stage, t.position, t.content_revision, t.review_version, t.version,
  t.details, t.notes_doc, t.tested_build, t.environment, t.approved_at, t.created_at, t.updated_at, t.is_sample,
  case when ($ACCESS) then p.name else null end as project_name,
  case when ($ACCESS) then p.key_prefix else null end as project_key,
  p.type as project_type, (p.archived_at is not null) as project_archived,
  ($ACCESS) as project_accessible,
  coalesce(t.sprint_id, p.sprint_id) as effective_sprint_id,
  (select s.name from sprints s where s.id = coalesce(t.sprint_id, p.sprint_id)) as sprint_name,
  case when ($ACCESS) then m.title else null end as milestone_title,
  asg.display_name as assignee_name, asg.role as assignee_role,
  ab.display_name as assigned_by_name, ab.role as assigned_by_role,
  pt.title as parent_task_title, pt.key as parent_task_key,
  (select count(*) from subtasks s where s.task_id=t.id and s.deleted_at is null)::int as sub_total,
  (select count(*) from subtasks s where s.task_id=t.id and s.deleted_at is null and s.status='done')::int as sub_done,
  (select count(*) from comments cm where cm.task_id=t.id and cm.deleted_at is null)::int as comment_count,
  (select count(*) from attachments a where a.task_id=t.id and a.deleted_at is null)::int as attachment_count,
  exists(select 1 from blockers b where b.task_id=t.id and b.deleted_at is null and b.resolved_at is null) as has_blocker,
  exists(
    select 1 from checks c
     where c.task_id=t.id and c.deleted_at is null and c.status='failed'
  ) as verify_failed,
  (t.due_date is not null and t.stage <> 'completed' and t.due_date < (now() at time zone $TZ)::date) as overdue`;

const TASK_FROM = `
  from tasks t
  left join projects p on p.id = t.project_id
  left join milestones m on m.id = t.milestone_id
  left join tasks pt on pt.id = t.parent_task_id and pt.deleted_at is null
  left join members asg on asg.id = t.assignee_id
  left join members ab on ab.id = t.assigned_by`;

export type TaskQuery = {
  project_id?: string;
  sprint_id?: string;
  milestone_id?: string;
  assignee?: string; // member id | "me" | "unassigned"
  stage?: string; // comma separated
  q?: string;
  priority?: string;
  overdue?: string;
  blocked?: string;
  scope?: string; // all | assigned | assigned_by | collaborating | mine | action | history | my_tasks
  archived?: string; // exclude (default) | include | only
  sort?: string; // manual | due | updated | priority | created
  limit?: string;
  cursor?: string;
  ids?: string;
};

function decodeCursor(c?: string) {
  if (!c) return 0;
  const n = Number(Buffer.from(c, "base64url").toString("utf8"));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
const encodeCursor = (n: number) => Buffer.from(String(n)).toString("base64url");

export async function workspaceTz(db: Db, workspaceId: string): Promise<string> {
  const r = await maybeOne(db, `select timezone from workspaces where id=$1`, [workspaceId]);
  return r?.timezone || "Africa/Cairo";
}

function renderTaskSelect(accessExpr: string, tzParam: string) {
  return TASK_SELECT.replaceAll("$ACCESS", accessExpr).replaceAll("$TZ", tzParam);
}

export async function listTasks(db: Db, actor: Actor, qy: TaskQuery) {
  const tz = await workspaceTz(db, actor.workspaceId);
  const params: unknown[] = [actor.workspaceId, tz];
  const p = (v: unknown) => (params.push(v), `$${params.length}`);
  const where: string[] = [
    "t.workspace_id = $1",
    "$2::text is not null",
    "t.deleted_at is null",
    "(p.id is null or p.deleted_at is null)",
    "(m.id is null or m.deleted_at is null)",
  ];

  const { projectVisibilityExistsSql } = await import("./authz");
  // Push actor id early so SELECT can reuse the same placeholder for project_accessible.
  const actorPh = actor.role === "super_admin" ? null : p(actor.id);
  const accessExpr =
    actor.role === "super_admin" || !actorPh
      ? "true"
      : `(t.project_id is null or ${projectVisibilityExistsSql(actorPh)})`;
  const sprintMemberSql = (sprintExpr: string, memberPh: string) => `(
    exists (select 1 from sprint_members sm where sm.sprint_id = ${sprintExpr} and sm.member_id = ${memberPh})
    or exists (select 1 from sprint_admins sa where sa.sprint_id = ${sprintExpr} and sa.member_id = ${memberPh})
    or exists (
      select 1 from sprints s
      join department_members dm on dm.department_id = s.managing_department_id and dm.member_id = ${memberPh} and dm.is_admin
      where s.id = ${sprintExpr}
    )
  )`;

  // Membership / collaborating dept-admin visibility (Super Admin sees all).
  // Sprint board: supervising admins see every task; assignees only see their own involvement
  // (assignee, collaborator, or parent of such a task). Project name stays redacted when not invited.
  if (actor.role !== "super_admin" && actorPh) {
    if (qy.sprint_id) {
      where.push(`(
        ${sprintMemberSql("coalesce(p.sprint_id, t.sprint_id)", actorPh)}
        or (t.project_id is not null and ${projectVisibilityExistsSql(actorPh)})
      )`);
      const { isSprintAdmin } = await import("./authz");
      if (!(await isSprintAdmin(db, actor, assertUuid(qy.sprint_id)))) {
        where.push(`(
          t.assignee_id = ${actorPh}
          or exists (select 1 from task_collaborators tc where tc.task_id = t.id and tc.member_id = ${actorPh})
          or exists (select 1 from task_assignees ta where ta.task_id = t.id and ta.member_id = ${actorPh})
          or exists (
            select 1 from tasks c
            where c.parent_task_id = t.id
              and c.deleted_at is null
              and c.workspace_id = t.workspace_id
              and (
                c.assignee_id = ${actorPh}
                or exists (select 1 from task_collaborators tc2 where tc2.task_id = c.id and tc2.member_id = ${actorPh})
                or exists (select 1 from task_assignees ta2 where ta2.task_id = c.id and ta2.member_id = ${actorPh})
              )
          )
        )`);
      }
    } else {
      where.push(`(
        (t.project_id is not null and ${projectVisibilityExistsSql(actorPh)})
        or (t.project_id is null and t.sprint_id is not null and ${sprintMemberSql("t.sprint_id", actorPh)})
      )`);
    }
  }

  const archived = qy.archived || "exclude";
  if (archived === "exclude") where.push("(p.id is null or p.archived_at is null)");
  else if (archived === "only") where.push("p.archived_at is not null");

  if (qy.project_id) where.push(`t.project_id = ${p(assertUuid(qy.project_id))}`);
  if (qy.sprint_id) {
    const sid = p(assertUuid(qy.sprint_id));
    where.push(`(p.sprint_id = ${sid} or (t.project_id is null and t.sprint_id = ${sid}))`);
  }
  if (qy.milestone_id) where.push(`t.milestone_id = ${p(assertUuid(qy.milestone_id))}`);
  if (qy.ids) where.push(`t.id = any(${p(qy.ids.split(",").map(assertUuid))}::uuid[])`);
  if (qy.assignee === "me") where.push(`t.assignee_id = ${p(actor.id)}`);
  else if (qy.assignee === "unassigned") where.push(`t.assignee_id is null`);
  else if (qy.assignee) where.push(`t.assignee_id = ${p(assertUuid(qy.assignee))}`);
  if (qy.priority) where.push(`t.priority = any(${p(qy.priority.split(",").map(Number))}::int[])`);
  if (qy.overdue === "1") where.push(`t.due_date is not null and t.stage <> 'completed' and t.due_date < (now() at time zone $2)::date`);
  if (qy.blocked === "1") where.push(`exists(select 1 from blockers b where b.task_id=t.id and b.deleted_at is null and b.resolved_at is null)`);
  if (qy.q?.trim()) {
    const term = qy.q.trim().slice(0, 100);
    const like = `%${term.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
    const ph = p(like);
    where.push(`(t.title ilike ${ph} or t.key ilike ${ph} or t.description ilike ${ph})`);
  }

  switch (qy.scope) {
    case "assigned":
    case "my_tasks": {
      const me = p(actor.id);
      where.push(
        `(t.assignee_id = ${me} or exists (select 1 from task_assignees ta where ta.task_id=t.id and ta.member_id=${me}))`,
      );
      break;
    }
    case "assigned_by":
      // Tasks this person assigned — keep completed ones in their history, same as assignee My Work.
      where.push(`t.assigned_by = ${p(actor.id)}`);
      break;
    case "collaborating": {
      const me = p(actor.id);
      where.push(`exists (select 1 from task_collaborators tc where tc.task_id=t.id and tc.member_id=${me})`);
      break;
    }
    case "mine": {
      // Assignee, assigner, or collaborator — employee's "all my tasks".
      const me = p(actor.id);
      where.push(
        `(t.assignee_id = ${me} or t.assigned_by = ${me} ` +
          `or exists (select 1 from task_assignees ta where ta.task_id=t.id and ta.member_id=${me}) ` +
          `or exists (select 1 from task_collaborators tc where tc.task_id=t.id and tc.member_id=${me}))`,
      );
      break;
    }
    case "action":
      // Tasks assigned to me that are overdue or blocked.
      where.push(
        `(t.assignee_id = ${p(actor.id)} and t.stage in ('todo','in_progress') and ` +
          `((t.due_date is not null and t.due_date < (now() at time zone $2)::date) or exists(select 1 from blockers b where b.task_id=t.id and b.deleted_at is null and b.resolved_at is null)))`,
      );
      break;
    case "history":
      // Completed history. Prefer involvement (assigned or completed by me)
      // so assigners keep the same completed record assignees see in My Work.
      where.push(`t.stage = 'completed'`);
      where.push(
        `(t.assigned_by = ${p(actor.id)} or t.approved_by = ${p(actor.id)} ` +
          `or t.assignee_id = ${p(actor.id)} or t.approved_at is not null)`,
      );
      break;
  }

  // Stage breakdown before applying an explicit stage= filter (used by boards).
  const countRows = await q(db, `select t.stage, count(*)::int as n ${TASK_FROM} where ${where.join(" and ")} group by t.stage`, params);
  const stage_counts: Record<string, number> = Object.fromEntries(STAGES.map((s) => [s, 0]));
  for (const r of countRows) stage_counts[r.stage] = r.n;

  if (qy.stage) {
    const st = qy.stage.split(",").filter((s) => (STAGES as readonly string[]).includes(s));
    if (!st.length) throw invalid("Unknown stage filter.");
    where.push(`t.stage = any(${p(st)}::text[])`);
  }

  const sort = qy.sort || (qy.milestone_id ? "manual" : "updated");
  const order =
    sort === "manual"
      ? "t.position asc, t.created_at asc"
      : sort === "due"
        ? "t.due_date asc nulls last, t.created_at asc"
        : sort === "priority"
          ? "t.priority desc, t.due_date asc nulls last"
          : sort === "created"
            ? "t.created_at desc"
            : "t.updated_at desc";

  const limit = Math.min(Math.max(Number(qy.limit) || LIMITS.pageSize, 1), 500);
  const offset = decodeCursor(qy.cursor);
  // Total must match the filtered list (including stage=), not the unfiltered stage breakdown.
  const totalRow = await one(db, `select count(*)::int as n ${TASK_FROM} where ${where.join(" and ")}`, params);
  const total = totalRow.n as number;
  const rows = await q(
    db,
    `select ${renderTaskSelect(accessExpr, "$2")} ${TASK_FROM} where ${where.join(" and ")} order by ${order}, t.id limit ${limit + 1} offset ${offset}`,
    params,
  );
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  await attachSubtasks(db, items);
  await attachCollaborators(db, items);
  return { items, stage_counts, total, next_cursor: hasMore ? encodeCursor(offset + limit) : null };
}

function assertUuid(v: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) throw invalid("Invalid identifier in filter.");
  return v;
}

async function attachSubtasks(db: Db, items: any[]) {
  if (!items.length) return;
  const subs = await q(
    db,
    `select s.id, s.task_id, s.title, s.assignee_id, s.status, s.position, s.version, a.display_name as assignee_name
       from subtasks s left join members a on a.id=s.assignee_id
      where s.task_id = any($1::uuid[]) and s.deleted_at is null order by s.position, s.created_at`,
    [items.map((i) => i.id)],
  );
  const by = new Map<string, any[]>();
  for (const s of subs) (by.get(s.task_id) ?? by.set(s.task_id, []).get(s.task_id)!).push(s);
  for (const i of items) i.subtasks = by.get(i.id) ?? [];
}

async function attachCollaborators(db: Db, items: any[]) {
  if (!items.length) return;
  const rows = await q(
    db,
    `select tc.task_id, tc.member_id as id, m.display_name
       from task_collaborators tc
       join members m on m.id = tc.member_id
      where tc.task_id = any($1::uuid[])
      order by m.display_name`,
    [items.map((i) => i.id)],
  );
  const by = new Map<string, { id: string; display_name: string }[]>();
  for (const r of rows) {
    const list = by.get(r.task_id) ?? [];
    list.push({ id: r.id, display_name: r.display_name });
    by.set(r.task_id, list);
  }
  for (const i of items) i.collaborators = by.get(i.id) ?? [];
}

/** Accepts a UUID or a readable key such as HR-005. */
export async function resolveTaskId(db: Db, actor: Actor, idOrKey: string): Promise<string> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(idOrKey);
  const r = await maybeOne(
    db,
    isUuid
      ? `select t.id from tasks t where t.id=$1 and t.workspace_id=$2`
      : `select t.id from tasks t where upper(t.key)=upper($1) and t.workspace_id=$2`,
    [idOrKey, actor.workspaceId],
  );
  if (!r) throw notFound("Task");
  return r.id;
}

export async function getTaskDetail(db: Db, actor: Actor, idOrKey: string) {
  const id = await resolveTaskId(db, actor, idOrKey);
  const tz = await workspaceTz(db, actor.workspaceId);
  const { projectVisibilityExistsSql, canViewProject } = await import("./authz");
  const accessExpr =
    actor.role === "super_admin"
      ? "true"
      : `(t.project_id is null or ${projectVisibilityExistsSql("$4")})`;
  // Super Admin select has no $4; only bind actor id when the access expr needs it.
  const detailParams =
    actor.role === "super_admin" ? [id, actor.workspaceId, tz] : [id, actor.workspaceId, tz, actor.id];
  const t = await maybeOne(
    db,
    `select ${renderTaskSelect(accessExpr, "$3")}, t.deleted_at, p.deleted_at as project_deleted_at, p.context_revision,
            (select display_name from members x where x.id=t.approved_by) as approved_by_name
       ${TASK_FROM} where t.id=$1 and t.workspace_id=$2`,
    detailParams,
  );
  if (!t) throw notFound("Task");
  // Project-backed tasks require project membership to open the full panel.
  if (t.project_id && actor.role !== "super_admin" && !(await canViewProject(db, actor, t.project_id))) {
    throw notFound("Task");
  }
  await attachSubtasks(db, [t]);
  await attachCollaborators(db, [t]);
  const child_tasks = await q(
    db,
    `select c.id, c.key, c.title, c.stage, c.assignee_id, c.priority, c.due_date, c.version,
            asg.display_name as assignee_name
       from tasks c
       left join members asg on asg.id = c.assignee_id
      where c.parent_task_id=$1 and c.workspace_id=$2 and c.deleted_at is null
      order by c.position, c.created_at`,
    [id, actor.workspaceId],
  );
  const checks = await q(
    db,
    `select c.*, u.display_name as tested_by_name from checks c left join members u on u.id=c.tested_by
      where c.task_id=$1 and c.deleted_at is null order by c.position, c.created_at`,
    [id],
  );
  for (const c of checks) c.outdated = c.status === "passed" && c.tested_content_revision !== t.content_revision;
  const links = await q(db, `select id, kind, label, url, created_at from task_links where task_id=$1 and deleted_at is null order by created_at`, [id]);
  const blockers = await q(
    db,
    `select b.*, a.display_name as accountable_name, cb.display_name as created_by_name, rb.display_name as resolved_by_name
       from blockers b left join members a on a.id=b.accountable_member_id left join members cb on cb.id=b.created_by left join members rb on rb.id=b.resolved_by
      where b.task_id=$1 and b.deleted_at is null order by b.created_at desc`,
    [id],
  );
  const crumbs = t.milestone_id
    ? await one(
        db,
        `select p.id as project_id, p.name as project_name, p.sprint_id,
                (select s.name from sprints s where s.id=p.sprint_id) as sprint_name,
                m.id as milestone_id, m.title as milestone_title
           from milestones m join projects p on p.id=m.project_id where m.id=$1`,
        [t.milestone_id],
      )
    : {
        project_id: t.project_id,
        project_name: t.project_name ?? null,
        sprint_id: t.effective_sprint_id ?? t.sprint_id ?? null,
        sprint_name: t.sprint_name ?? null,
        milestone_id: null,
        milestone_title: null,
      };
  const { isProjectAdministrator, isSprintAdmin } = await import("./authz");
  const isPrimaryAssignee = t.assignee_id === actor.id;
  const coAssignee = !isPrimaryAssignee
    ? await maybeOne(db, `select 1 as ok from task_assignees where task_id=$1 and member_id=$2`, [id, actor.id])
    : null;
  const isAssignee = isPrimaryAssignee || !!coAssignee;
  let can_edit_planning = isAssignee;
  if (!can_edit_planning && t.project_id) {
    can_edit_planning = await isProjectAdministrator(db, actor, t.project_id);
  } else if (!can_edit_planning && t.sprint_id && !t.project_id) {
    can_edit_planning = await isSprintAdmin(db, actor, t.sprint_id);
  }
  const notesWritable = !t.deleted_at && !t.project_deleted_at && !t.project_archived;
  return {
    task: { ...t, deleted: !!t.deleted_at || !!t.project_deleted_at, child_tasks },
    checks,
    links,
    blockers,
    crumbs,
    can_edit_planning,
    can_edit_as_assignee: isAssignee,
    can_edit_notes: notesWritable,
    child_tasks,
  };
}

// ------------------------------------------------------------------ projects
const PROJECT_SELECT = `
  p.id, p.key_prefix, p.name, p.type, p.purpose, p.status, p.archived_at, p.target_date, p.assignee_id, p.completed_at,
  p.is_sample, p.version, p.created_at, p.updated_at, p.context_revision, p.current_milestone_id as pinned_milestone_id,
  (select count(*) from milestones m where m.project_id=p.id and m.deleted_at is null)::int as milestone_count,
  (select count(*) from tasks t where t.project_id=p.id and t.deleted_at is null)::int as task_total,
  (select count(*) from tasks t where t.project_id=p.id and t.deleted_at is null and t.stage='completed')::int as task_approved,
  (select jsonb_build_object(
      'todo', count(*) filter (where t.stage='todo'),
      'in_progress', count(*) filter (where t.stage='in_progress'),
      'completed', count(*) filter (where t.stage='completed')
    ) from tasks t where t.project_id=p.id and t.deleted_at is null) as stage_counts,
  cm.id as current_milestone_id, cm.title as current_milestone_title,
  (select coalesce(array_agg(distinct x), '{}') from (
      select t.assignee_id as x from tasks t where t.project_id=p.id and t.deleted_at is null and t.assignee_id is not null
      union select p.assignee_id where p.assignee_id is not null
      union select pm.member_id from project_members pm where pm.project_id=p.id) s) as member_ids,
  p.sprint_id,
  p.department_id,
  (select d.name from departments d where d.id=p.department_id) as department_name,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name)
      from project_participating_departments ppd
      join departments d on d.id = ppd.department_id
     where ppd.project_id = p.id
  ), '[]'::jsonb) as collaborating_departments,
  (select s.name from sprints s where s.id=p.sprint_id) as sprint_name,
  (select s.status from sprints s where s.id=p.sprint_id) as sprint_status`;

const PROJECT_FROM = `
  from projects p
  left join lateral (
    select m.id, m.title from milestones m
     where m.project_id = p.id and m.deleted_at is null and m.completed_at is null
     order by (m.id = p.current_milestone_id) desc, m.position, m.created_at limit 1) cm on true`;

export async function listProjects(
  db: Db,
  actor: Actor,
  qy: { type?: string; status?: string; q?: string; archived?: string; sort?: string; sprint_id?: string },
) {
  const { projectVisibilityExistsSql } = await import("./authz");
  const params: unknown[] = [actor.workspaceId];
  const p = (v: unknown) => (params.push(v), `$${params.length}`);
  const where = ["p.workspace_id=$1", "p.deleted_at is null"];
  if (actor.role !== "super_admin") {
    where.push(projectVisibilityExistsSql(p(actor.id)));
  }
  const archived = qy.archived || "exclude";
  if (archived === "exclude") where.push("p.archived_at is null");
  if (archived === "only") where.push("p.archived_at is not null");
  if (qy.sprint_id) where.push(`p.sprint_id=${p(assertUuid(qy.sprint_id))}`);
  if (qy.type === "internal_software" || qy.type === "automation") where.push(`p.type=${p(qy.type)}`);
  if (qy.status === "completed") where.push("p.completed_at is not null");
  else if (qy.status === "planned" || qy.status === "active" || qy.status === "paused") where.push(`p.status=${p(qy.status)} and p.completed_at is null`);
  if (qy.q?.trim()) where.push(`(p.name ilike ${p("%" + qy.q.trim().replace(/[\\%_]/g, (c) => "\\" + c) + "%")} or p.purpose ilike $${params.length})`);
  const order = qy.sort === "name" ? "p.name asc" : qy.sort === "progress" ? "(case when (select count(*) from tasks t where t.project_id=p.id and t.deleted_at is null)=0 then 0 else (select count(*) filter (where stage='completed')::float/count(*) from tasks t where t.project_id=p.id and t.deleted_at is null) end) desc" : "p.created_at asc";
  const rows = await q(db, `select ${PROJECT_SELECT} ${PROJECT_FROM} where ${where.join(" and ")} order by ${order}`, params);
  const counts = await one(
    db,
    actor.role === "super_admin"
      ? `select count(*) filter (where type='internal_software')::int as software, count(*) filter (where type='automation')::int as automation, count(*)::int as total
           from projects where workspace_id=$1 and deleted_at is null and archived_at is null`
      : `select count(*) filter (where type='internal_software')::int as software, count(*) filter (where type='automation')::int as automation, count(*)::int as total
           from projects p where workspace_id=$1 and deleted_at is null and archived_at is null
             and ${projectVisibilityExistsSql("$2")}`,
    actor.role === "super_admin" ? [actor.workspaceId] : [actor.workspaceId, actor.id],
  );
  return { items: rows, counts };
}

export async function getProject(db: Db, actor: Actor, id: string) {
  const { canViewProject } = await import("./authz");
  if (!(await canViewProject(db, actor, id))) throw notFound("Project");
  const p = await maybeOne(db, `select ${PROJECT_SELECT}, p.context, p.context_links, p.deleted_at ${PROJECT_FROM} where p.id=$1 and p.workspace_id=$2`, [id, actor.workspaceId]);
  if (!p) throw notFound("Project");
  const milestones = await q(
    db,
    `select m.id, m.title, m.outcome, m.target_date, m.position, m.completed_at, m.archived_at, m.version, m.is_sample,
            (select count(*) from tasks t where t.milestone_id=m.id and t.deleted_at is null)::int as task_total,
            (select count(*) from tasks t where t.milestone_id=m.id and t.deleted_at is null and t.stage='completed')::int as task_approved,
            (select jsonb_build_object(
                'todo', count(*) filter (where t.stage='todo'),
                'in_progress', count(*) filter (where t.stage='in_progress'),
                'completed', count(*) filter (where t.stage='completed')
              ) from tasks t where t.milestone_id=m.id and t.deleted_at is null) as stage_counts
       from milestones m where m.project_id=$1 and m.deleted_at is null
       order by m.archived_at nulls first, m.position, m.created_at`,
    [id],
  );
  const decisions = await q(
    db,
    `select d.id, d.body, d.created_at, d.author_id, a.display_name as author_name from project_decisions d join members a on a.id=d.author_id
      where d.project_id=$1 and d.deleted_at is null order by d.created_at desc limit 100`,
    [id],
  );
  return { project: p, milestones, decisions };
}

// ------------------------------------------------------------------ comments queue / notifications / today
/** Notifications the actor may see: no project/task (e.g. sprint-level), a visible project, or a standalone sprint task in a sprint they can see. */
function notificationAccessSql(role: string, memberPh: string, projectVisibilityExistsSql: (p: string) => string): string {
  if (role === "super_admin") return "true";
  const sprintOk = `(
    exists (select 1 from sprint_members sm where sm.sprint_id = t.sprint_id and sm.member_id = ${memberPh})
    or exists (select 1 from sprint_admins sa where sa.sprint_id = t.sprint_id and sa.member_id = ${memberPh})
    or exists (
      select 1 from sprints s
      join department_members dm on dm.department_id = s.managing_department_id and dm.member_id = ${memberPh} and dm.is_admin
      where s.id = t.sprint_id
    )
  )`;
  return `(
    (n.task_id is null and nullif(n.payload->>'project_id', '') is null)
    or exists (
      select 1 from projects p
      where p.id = coalesce(
        nullif(n.payload->>'project_id', '')::uuid,
        (select t.project_id from tasks t where t.id = n.task_id)
      )
        and ${projectVisibilityExistsSql(memberPh)}
    )
    or exists (
      select 1 from tasks t
      where t.id = n.task_id and t.project_id is null and t.sprint_id is not null
        and ${sprintOk}
    )
  )`;
}

const NOTIFICATION_FROM = `
  from notifications n
  left join comments c on c.id = n.comment_id
  left join comment_recipient_state s on s.comment_id = n.comment_id and s.revision = n.comment_revision and s.recipient_id = n.recipient_id`;

function notificationsWhereSql(role: string, recipientPh: string, projectVisibilityExistsSql: (p: string) => string): string {
  return `n.recipient_id = ${recipientPh} and n.dismissed_at is null
        and (n.comment_id is null or (c.deleted_at is null and c.current_revision = n.comment_revision and s.opened_at is null and s.read_at is null))
        and ${notificationAccessSql(role, recipientPh, projectVisibilityExistsSql)}`;
}

async function countUnreadNotifications(db: Db, actor: Actor) {
  const { projectVisibilityExistsSql } = await import("./authz");
  const where = notificationsWhereSql(actor.role, "$1", projectVisibilityExistsSql);
  const unread = await one(
    db,
    `select count(*)::int as n ${NOTIFICATION_FROM}
      where ${where} and n.seen_at is null`,
    [actor.id],
  );
  return unread.n as number;
}

export async function recentComments(db: Db, actor: Actor, opts: { limit?: number; cursor?: string } = {}) {
  const limit = Math.min(opts.limit ?? 30, 100);
  const offset = decodeCursor(opts.cursor);
  const { projectVisibilityExistsSql } = await import("./authz");
  const vis = actor.role === "super_admin" ? "" : ` and ${projectVisibilityExistsSql("$1")}`;
  const base = `
    from comment_recipient_state s
    join comments c on c.id = s.comment_id and c.current_revision = s.revision and c.deleted_at is null
    join tasks t on t.id = c.task_id and t.deleted_at is null
    join projects p on p.id = t.project_id and p.deleted_at is null
    where s.recipient_id = $1 and s.opened_at is null and s.read_at is null and c.author_id <> $1${vis}`;
  const total = (await one(db, `select count(*)::int as n ${base}`, [actor.id])).n as number;
  const rows = await q(
    db,
    `select c.id as comment_id, s.revision, c.task_id, t.key as task_key, t.title as task_title, c.author_id,
            (select display_name from members a where a.id=c.author_id) as author_name,
            left((select body from comment_revisions r where r.comment_id=c.id and r.revision=s.revision), 160) as preview,
            s.created_at, (s.revision > 1) as edited
       ${base} order by s.created_at desc limit ${limit + 1} offset ${offset}`,
    [actor.id],
  );
  return { items: rows.slice(0, limit), total, next_cursor: rows.length > limit ? encodeCursor(offset + limit) : null };
}

export async function listNotifications(db: Db, actor: Actor) {
  const { projectVisibilityExistsSql } = await import("./authz");
  const where = notificationsWhereSql(actor.role, "$1", projectVisibilityExistsSql);
  const rows = await q(
    db,
    `select n.id, n.kind, n.task_id, n.comment_id, n.comment_revision, n.title, n.payload, n.created_at, n.seen_at, n.actor_id,
            (select display_name from members a where a.id=n.actor_id) as actor_name,
            (select key from tasks t where t.id=n.task_id) as task_key,
            coalesce(
              nullif(n.payload->>'project_id', '')::uuid,
              (select t.project_id from tasks t where t.id=n.task_id)
            ) as project_id,
            coalesce(
              (select p.name from projects p where p.id = coalesce(nullif(n.payload->>'project_id', '')::uuid, (select t.project_id from tasks t where t.id=n.task_id))),
              null
            ) as project_name,
            nullif(n.payload->>'sprint_id', '')::uuid as sprint_id,
            (select s.name from sprints s where s.id = nullif(n.payload->>'sprint_id', '')::uuid) as sprint_name,
            nullif(n.payload->>'event_id', '')::uuid as event_id
       ${NOTIFICATION_FROM}
      where ${where}
      order by n.created_at desc limit 60`,
    [actor.id],
  );
  const unread = await countUnreadNotifications(db, actor);
  return { items: rows, unread };
}

export async function todaySummary(db: Db, actor: Actor) {
  const { projectVisibilityExistsSql } = await import("./authz");
  const tz = await workspaceTz(db, actor.workspaceId);
  const base = `from tasks t join projects p on p.id=t.project_id where t.workspace_id=$1 and t.deleted_at is null and p.deleted_at is null and p.archived_at is null`;
  const isSuperAdmin = actor.role === "super_admin";
  const sprintMemberSql = (sprintExpr: string, memberPh: string) => `(
    exists (select 1 from sprint_members sm where sm.sprint_id = ${sprintExpr} and sm.member_id = ${memberPh})
    or exists (select 1 from sprint_admins sa where sa.sprint_id = ${sprintExpr} and sa.member_id = ${memberPh})
    or exists (
      select 1 from sprints s
      join department_members dm on dm.department_id = s.managing_department_id and dm.member_id = ${memberPh} and dm.is_admin
      where s.id = ${sprintExpr}
    )
  )`;
  // Same predicate listTasks uses when no sprint_id filter is set (Super Admin bypasses it).
  const taskAccessSql = (actorPh: string) => ` and (
        (t.project_id is not null and ${projectVisibilityExistsSql(actorPh)})
        or (t.project_id is null and t.sprint_id is not null and ${sprintMemberSql("t.sprint_id", actorPh)})
      )`;
  const assignedSql = (actorPh: string) =>
    ` and (t.assignee_id = ${actorPh} or exists (select 1 from task_assignees ta where ta.task_id=t.id and ta.member_id=${actorPh}))`;

  const counts = await one(
    db,
    `select count(*) filter (where t.stage='todo')::int as todo,
            count(*) filter (where t.stage='in_progress')::int as in_progress,
            count(*) filter (where t.stage='completed')::int as completed
       ${base}${isSuperAdmin ? "" : taskAccessSql("$2")}`,
    isSuperAdmin ? [actor.workspaceId] : [actor.workspaceId, actor.id],
  );
  const attention = await q(
    db,
    `select t.id, t.key, t.title, t.stage, t.due_date, t.project_id, p.name as project_name, t.assignee_id,
            exists(select 1 from blockers b where b.task_id=t.id and b.deleted_at is null and b.resolved_at is null) as has_blocker,
            (t.due_date is not null and t.due_date < (now() at time zone $2)::date) as overdue
       ${base}${isSuperAdmin ? "" : taskAccessSql("$3") + assignedSql("$3")} and t.stage <> 'completed'
        and ((t.due_date is not null and t.due_date < (now() at time zone $2)::date)
             or exists(select 1 from blockers b where b.task_id=t.id and b.deleted_at is null and b.resolved_at is null))
      order by t.due_date asc nulls last limit 30`,
    isSuperAdmin ? [actor.workspaceId, tz] : [actor.workspaceId, tz, actor.id],
  );
  const milestones = await q(
    db,
    `select p.id as project_id, p.name as project_name, p.type, p.key_prefix, cm.id, cm.title, cm.target_date,
            (select count(*) from tasks t where t.milestone_id=cm.id and t.deleted_at is null)::int as task_total,
            (select count(*) from tasks t where t.milestone_id=cm.id and t.deleted_at is null and t.stage='completed')::int as task_approved,
            (select jsonb_build_object(
                'todo', count(*) filter (where t.stage='todo'),
                'in_progress', count(*) filter (where t.stage='in_progress'),
                'completed', count(*) filter (where t.stage='completed')
              ) from tasks t where t.milestone_id=cm.id and t.deleted_at is null) as stage_counts
       from projects p
       join lateral (select m.id, m.title, m.target_date from milestones m where m.project_id=p.id and m.deleted_at is null and m.completed_at is null
                      order by (m.id=p.current_milestone_id) desc, m.position limit 1) cm on true
      where p.workspace_id=$1 and p.deleted_at is null and p.archived_at is null and p.status <> 'paused'${isSuperAdmin ? "" : ` and ${projectVisibilityExistsSql("$2")}`}
      order by p.created_at`,
    isSuperAdmin ? [actor.workspaceId] : [actor.workspaceId, actor.id],
  );
  const comments = await recentComments(db, actor, { limit: 50 });
  return { counts, needs_attention: attention, current_milestones: milestones, recent_comments: comments };
}

export async function search(db: Db, actor: Actor, term: string) {
  const t = term.trim().slice(0, 100);
  if (!t) return { projects: [], tasks: [] };
  const like = `%${t.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const projects = await q(db, `select id, name, type, key_prefix, archived_at from projects where workspace_id=$1 and deleted_at is null and (name ilike $2 or key_prefix ilike $2) order by name limit 6`, [actor.workspaceId, like]);
  const tasks = await q(
    db,
    `select t.id, t.key, t.title, t.stage, p.name as project_name from tasks t join projects p on p.id=t.project_id
      where t.workspace_id=$1 and t.deleted_at is null and p.deleted_at is null and (t.title ilike $2 or t.key ilike $2)
      order by (upper(t.key) = upper($3)) desc, t.updated_at desc limit 10`,
    [actor.workspaceId, like, t],
  );
  return { projects, tasks };
}

export async function listDeleted(db: Db, actor: Actor) {
  const projects = await q(db, `select p.id, p.name, 'project' as kind, p.deleted_at, (select display_name from members x where x.id=p.deleted_by) as deleted_by_name, null::text as parent_label from projects p where p.workspace_id=$1 and p.deleted_at is not null order by p.deleted_at desc limit 100`, [actor.workspaceId]);
  const milestones = await q(db, `select m.id, m.title as name, 'milestone' as kind, m.deleted_at, (select display_name from members x where x.id=m.deleted_by) as deleted_by_name, p.name as parent_label, (p.deleted_at is not null) as parent_deleted from milestones m join projects p on p.id=m.project_id where m.workspace_id=$1 and m.deleted_at is not null order by m.deleted_at desc limit 100`, [actor.workspaceId]);
  const tasks = await q(db, `select t.id, t.key, t.title as name, 'task' as kind, t.deleted_at, (select display_name from members x where x.id=t.deleted_by) as deleted_by_name, m.title as parent_label, (m.deleted_at is not null or p.deleted_at is not null) as parent_deleted from tasks t join milestones m on m.id=t.milestone_id join projects p on p.id=t.project_id where t.workspace_id=$1 and t.deleted_at is not null order by t.deleted_at desc limit 200`, [actor.workspaceId]);
  const subtasks = await q(db, `select s.id, s.title as name, 'subtask' as kind, s.deleted_at, (select display_name from members x where x.id=s.deleted_by) as deleted_by_name, t.key as parent_label, (t.deleted_at is not null) as parent_deleted from subtasks s join tasks t on t.id=s.task_id where s.workspace_id=$1 and s.deleted_at is not null order by s.deleted_at desc limit 200`, [actor.workspaceId]);
  const all = [...projects, ...milestones, ...tasks, ...subtasks].sort((a, b) => +new Date(b.deleted_at) - +new Date(a.deleted_at));
  return { items: all };
}

export { pool };

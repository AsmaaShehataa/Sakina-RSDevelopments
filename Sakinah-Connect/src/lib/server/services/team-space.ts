// Team Space — a team-level view of one sprint: header, KPIs, workload, board,
// review queue, blockers/overdue and activity. Read access reuses the existing
// task visibility rules (R.listTasks), so every number is computed only from tasks
// the signed-in person may already see. Stage changes are NOT handled here: the UI
// calls the existing POST /tasks/:id/stage (tasks.changeStage) and its transition rules.
import { z } from "zod";
import { maybeOne, one, pool, q, tx } from "../db";
import type { Actor } from "../auth";
import { forbidden, invalid, notFound, parse } from "../errors";
import { isDepartmentAdmin, isSupervisingAdmin, loadAuthz, requireSprintMember, visibleSprintsSql } from "../authz";
import { logActivity } from "../core";
import { isSuperAdmin } from "../../shared/roles";
import { STAGES, type Stage } from "../../shared/constants";
import * as R from "../readmodels";

export const TEAM_SPACE_DEFAULT_CAPACITY = 6;
/** A task waiting in Ready for Review / In Review longer than this is flagged as stuck. */
export const STUCK_REVIEW_HOURS = 48;
/** Unassigned open tasks are flagged when the sprint ends within this many days. */
export const UNASSIGNED_WARN_DAYS = 5;

const OPEN_STAGES: Stage[] = ["todo", "in_progress", "ready_for_review", "in_review", "needs_changes"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ------------------------------------------------------------------ date helpers (Africa/Cairo by default)
export function dateInTz(value: Date | string | null | undefined, tz: string): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
}
function dayNum(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}
export function daysBetween(fromYmd: string, toYmd: string) {
  return Math.round(dayNum(toYmd) - dayNum(fromYmd));
}
function addDays(ymd: string, n: number) {
  const t = new Date((dayNum(ymd) + n) * 86_400_000);
  return t.toISOString().slice(0, 10);
}
/** Work week in Egypt starts on Sunday. */
export function weekStart(todayYmd: string) {
  const dow = new Date(dayNum(todayYmd) * 86_400_000).getUTCDay(); // 0 = Sunday
  return addDays(todayYmd, -dow);
}

// ------------------------------------------------------------------ scopes
type Scope = { kind: "all" } | { kind: "department"; id: string } | { kind: "team"; id: string };

function parseScope(raw?: string | null): Scope {
  if (!raw || raw === "all") return { kind: "all" };
  const [k, id] = raw.split(":");
  if ((k === "dept" || k === "team") && id && UUID.test(id)) return { kind: k === "dept" ? "department" : "team", id };
  throw invalid("Unknown team filter.", undefined, "invalid_scope");
}

async function visibleDepartments(actor: Actor) {
  if (isSuperAdmin(actor.role)) {
    return q(pool(), `select id, name from departments where workspace_id=$1 and archived_at is null order by lower(name)`, [actor.workspaceId]);
  }
  return q(
    pool(),
    `select d.id, d.name from departments d
       join department_members dm on dm.department_id=d.id and dm.member_id=$2
      where d.workspace_id=$1 and d.archived_at is null order by lower(d.name)`,
    [actor.workspaceId, actor.id],
  );
}

async function visibleTeamRows(actor: Actor) {
  if (isSuperAdmin(actor.role)) {
    return q(
      pool(),
      `select t.*, d.name as department_name from teams t left join departments d on d.id=t.department_id
        where t.workspace_id=$1 and t.archived_at is null order by lower(t.name)`,
      [actor.workspaceId],
    );
  }
  return q(
    pool(),
    `select t.*, d.name as department_name from teams t left join departments d on d.id=t.department_id
      where t.workspace_id=$1 and t.archived_at is null and (
        exists (select 1 from team_members tm where tm.team_id=t.id and tm.member_id=$2)
        or exists (select 1 from department_members dm where dm.department_id=t.department_id and dm.member_id=$2 and dm.is_admin)
      ) order by lower(t.name)`,
    [actor.workspaceId, actor.id],
  );
}

// ------------------------------------------------------------------ overview
export type TeamSpaceQuery = { sprint_id?: string; scope?: string };

function cardDto(t: any, tz: string, todayYmd: string) {
  const readyHours = t.ready_at ? Math.max(0, Math.floor((Date.now() - new Date(t.ready_at).getTime()) / 3_600_000)) : null;
  return {
    id: t.id,
    key: t.key,
    title: t.title,
    stage: t.stage as Stage,
    version: t.version,
    review_version: t.review_version,
    priority: t.priority,
    project_id: t.project_id,
    project_name: t.project_name ?? null,
    assignee_id: t.assignee_id ?? null,
    assignee_name: t.assignee_name ?? null,
    due_date: t.due_date ?? null,
    overdue: !!t.overdue,
    days_late: t.overdue && t.due_date ? daysBetween(t.due_date, todayYmd) : 0,
    has_blocker: !!t.has_blocker,
    comment_count: Number(t.comment_count ?? 0),
    ready_at: t.ready_at ?? null,
    waiting_hours: readyHours,
    approved_at: t.approved_at ?? null,
    approved_on: dateInTz(t.approved_at, tz),
  };
}
type Card = ReturnType<typeof cardDto>;

export async function getOverview(actor: Actor, qy: TeamSpaceQuery = {}) {
  const db = pool();
  const tz = await R.workspaceTz(db, actor.workspaceId);
  const today = dateInTz(new Date(), tz)!;
  const scope = parseScope(qy.scope);

  const vis = visibleSprintsSql(actor, 1);
  const sprintRows = await q(
    db,
    `select s.id, s.name, s.status, s.starts_on, s.ends_on, s.description, s.managing_department_id, d.name as managing_department_name
       from sprints s left join departments d on d.id = s.managing_department_id
      where ${vis.sql}
      order by case s.status when 'current' then 0 when 'planning' then 1 else 2 end, s.starts_on desc nulls last, s.created_at desc`,
    vis.params,
  );
  const departments = await visibleDepartments(actor);
  const teams = (await visibleTeamRows(actor)).map((t) => ({ id: t.id, name: t.name, department_id: t.department_id, department_name: t.department_name }));
  const sa = isSuperAdmin(actor.role);
  const deptAdmin = !sa && !!(await maybeOne(db, `select 1 from department_members where member_id=$1 and is_admin limit 1`, [actor.id]));

  const base = {
    timezone: tz,
    today,
    sprints: sprintRows.map((s) => ({ id: s.id, name: s.name, status: s.status })),
    scopes: {
      departments: departments.map((d) => ({ id: d.id, name: d.name })),
      teams,
    },
    scope: scope.kind === "all" ? "all" : `${scope.kind === "department" ? "dept" : "team"}:${scope.id}`,
    can_manage_teams: sa || deptAdmin,
  };

  // Validate the requested scope against what this person may see.
  if (scope.kind === "department" && !departments.some((d) => d.id === scope.id)) throw forbidden("You cannot view that team.", "team_space_forbidden");
  if (scope.kind === "team" && !teams.some((t) => t.id === scope.id)) throw forbidden("You cannot view that team.", "team_space_forbidden");

  let sprintRow: any = null;
  if (qy.sprint_id) {
    if (!UUID.test(qy.sprint_id)) throw invalid("Invalid sprint id.");
    await requireSprintMember(db, actor, qy.sprint_id);
    sprintRow = sprintRows.find((s) => s.id === qy.sprint_id) ?? null;
    if (!sprintRow) throw notFound("Sprint");
  } else {
    sprintRow = sprintRows[0] ?? null;
  }

  if (!sprintRow) {
    return { ...base, sprint: null, kpis: emptyKpis(), members: [], board: STAGES.map((s) => ({ stage: s, count: 0, items: [] as Card[] })), review_queue: [], attention: [], activity: [], filters: emptyFilters() };
  }

  const sprintId: string = sprintRow.id;
  const supervising = await isSupervisingAdmin(db, actor, sprintId);

  // Tasks this person may see in the sprint (existing visibility rules).
  const listed = await R.listTasks(db, actor, { sprint_id: sprintId, limit: "500", sort: "due" });
  let scopeMemberIds: Set<string> | null = null;
  let teamCaps = new Map<string, number | null>();
  let teamDefaultCap = TEAM_SPACE_DEFAULT_CAPACITY;
  if (scope.kind === "department") {
    const rows = await q(db, `select member_id from department_members where department_id=$1`, [scope.id]);
    scopeMemberIds = new Set(rows.map((r) => r.member_id));
  } else if (scope.kind === "team") {
    const team = await one(db, `select default_capacity from teams where id=$1 and workspace_id=$2`, [scope.id, actor.workspaceId]);
    teamDefaultCap = team.default_capacity;
    const rows = await q(db, `select member_id, capacity_open_tasks from team_members where team_id=$1`, [scope.id]);
    scopeMemberIds = new Set(rows.map((r) => r.member_id));
    teamCaps = new Map(rows.map((r) => [r.member_id, r.capacity_open_tasks]));
  }
  const inScope = (t: any) => !scopeMemberIds || !t.assignee_id || scopeMemberIds.has(t.assignee_id);
  const cards: Card[] = listed.items.filter(inScope).map((t: any) => cardDto(t, tz, today));

  // ---- header
  const approved = cards.filter((c) => c.stage === "successfully_done").length;
  const stageCounts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
  for (const c of cards) stageCounts[c.stage]++;
  const projectNames = new Map<string, string>();
  for (const c of cards) if (c.project_id && c.project_name) projectNames.set(c.project_id, c.project_name);
  const daysLeft = sprintRow.ends_on ? daysBetween(today, sprintRow.ends_on) : null;

  // ---- members / workload
  let memberRows: any[];
  if (supervising || sa) {
    memberRows = await q(
      db,
      `select m.id, m.display_name, m.role,
              (select d.name from department_members dm join departments d on d.id=dm.department_id where dm.member_id=m.id and dm.is_primary limit 1) as department_name
         from members m
        where m.workspace_id=$2 and m.state in ('active','pending') and (
          exists (select 1 from sprint_members sm where sm.sprint_id=$1 and sm.member_id=m.id)
          or exists (select 1 from sprint_admins sa where sa.sprint_id=$1 and sa.member_id=m.id)
          or exists (select 1 from tasks t left join projects p on p.id=t.project_id
                      where t.assignee_id=m.id and t.deleted_at is null and coalesce(p.sprint_id, t.sprint_id)=$1)
        )
        order by m.display_name`,
      [sprintId, actor.workspaceId],
    );
  } else {
    const ids = new Set<string>([actor.id]);
    for (const c of cards) if (c.assignee_id) ids.add(c.assignee_id);
    memberRows = await q(
      db,
      `select m.id, m.display_name, m.role,
              (select d.name from department_members dm join departments d on d.id=dm.department_id where dm.member_id=m.id and dm.is_primary limit 1) as department_name
         from members m where m.workspace_id=$1 and m.id = any($2::uuid[]) order by m.display_name`,
      [actor.workspaceId, [...ids]],
    );
  }
  if (scopeMemberIds) memberRows = memberRows.filter((m) => scopeMemberIds!.has(m.id));
  const capRows = scope.kind === "team" ? [] : await q(
    db,
    `select tm.member_id, min(coalesce(tm.capacity_open_tasks, t.default_capacity))::int as cap
       from team_members tm join teams t on t.id=tm.team_id and t.archived_at is null and t.workspace_id=$1
      where tm.member_id = any($2::uuid[]) group by tm.member_id`,
    [actor.workspaceId, memberRows.map((m) => m.id)],
  );
  const capByMember = new Map(capRows.map((r) => [r.member_id, r.cap as number]));

  const members = memberRows.map((m) => {
    const mine = cards.filter((c) => c.assignee_id === m.id);
    const counts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
    for (const c of mine) counts[c.stage]++;
    const open = mine.filter((c) => OPEN_STAGES.includes(c.stage)).length;
    const capacity =
      scope.kind === "team" ? (teamCaps.get(m.id) ?? teamDefaultCap) : (capByMember.get(m.id) ?? TEAM_SPACE_DEFAULT_CAPACITY);
    const overdue = mine.filter((c) => c.overdue).length;
    const reviewing = cards.filter((c) => c.stage === "ready_for_review" || c.stage === "in_review").length;
    const load = open > capacity ? "over" : open <= Math.floor(capacity / 3) ? "light" : "balanced";
    return {
      id: m.id,
      display_name: m.display_name,
      role: m.role,
      department_name: m.department_name ?? null,
      counts,
      open,
      capacity,
      overdue,
      blocked: mine.filter((c) => c.has_blocker).length,
      over_capacity: open > capacity,
      load,
      to_review: m.role === "super_admin" ? reviewing : 0,
    };
  });

  // ---- KPIs
  const ready = cards.filter((c) => c.stage === "ready_for_review");
  const inReview = cards.filter((c) => c.stage === "in_review");
  const ws = weekStart(today);
  const lastWs = addDays(ws, -7);
  const approvedThisWeek = cards.filter((c) => c.stage === "successfully_done" && c.approved_on && c.approved_on >= ws).length;
  const approvedLastWeek = cards.filter((c) => c.stage === "successfully_done" && c.approved_on && c.approved_on >= lastWs && c.approved_on < ws).length;
  const oldestReadyHours = ready.reduce<number | null>((a, c) => (c.waiting_hours == null ? a : a == null ? c.waiting_hours : Math.max(a, c.waiting_hours)), null);
  const overdueCards = cards.filter((c) => c.overdue);
  const overdueByMember = new Map<string, number>();
  for (const c of overdueCards) if (c.assignee_id) overdueByMember.set(c.assignee_id, (overdueByMember.get(c.assignee_id) ?? 0) + 1);
  const topOverdue = [...overdueByMember.entries()].sort((a, b) => b[1] - a[1])[0];
  const kpis = {
    ready_for_review: ready.length,
    oldest_ready_hours: oldestReadyHours,
    in_review: inReview.length,
    needs_changes: cards.filter((c) => c.stage === "needs_changes").length,
    overdue: overdueCards.length,
    overdue_top_member: topOverdue ? { id: topOverdue[0], name: members.find((m) => m.id === topOverdue[0])?.display_name ?? cards.find((c) => c.assignee_id === topOverdue[0])?.assignee_name ?? "", count: topOverdue[1] } : null,
    approved_this_week: approvedThisWeek,
    approved_last_week: approvedLastWeek,
    week_starts_on: ws,
  };

  // ---- board
  const board = STAGES.map((s) => {
    const items = cards.filter((c) => c.stage === s);
    if (s === "successfully_done") items.sort((a, b) => String(b.approved_at ?? "").localeCompare(String(a.approved_at ?? "")));
    return { stage: s, count: items.length, items };
  });

  // ---- review queue (oldest first) with a hint whether this person may review
  const authz = await loadAuthz(db, actor);
  const managingDept = sprintRow.managing_department_id as string | null;
  const sprintAdminHere = sa || authz.sprintAdminIds.includes(sprintId) || (!!managingDept && authz.departmentAdminIds.includes(managingDept));
  const review_queue = [...ready, ...inReview]
    .sort((a, b) => String(a.ready_at ?? "").localeCompare(String(b.ready_at ?? "")))
    .map((c) => ({
      ...c,
      can_review: c.assignee_id !== actor.id && (sprintAdminHere || (!!c.project_id && authz.projectOwnerIds.includes(c.project_id))),
    }));

  // ---- blockers & overdue
  const ids = cards.map((c) => c.id);
  const blockerRows = ids.length
    ? await q(
        db,
        `select b.task_id, b.reason, b.created_at, am.display_name as accountable_name
           from blockers b left join members am on am.id=b.accountable_member_id
          where b.task_id = any($1::uuid[]) and b.deleted_at is null and b.resolved_at is null
          order by b.created_at asc`,
        [ids],
      )
    : [];
  const blockerByTask = new Map<string, any>();
  for (const b of blockerRows) if (!blockerByTask.has(b.task_id)) blockerByTask.set(b.task_id, b);
  const attention: any[] = [];
  const seen = new Set<string>();
  const push = (c: Card, kind: string, extra: Record<string, unknown> = {}) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    attention.push({ kind, task: c, ...extra });
  };
  for (const c of cards) if (c.has_blocker && c.stage !== "successfully_done") {
    const b = blockerByTask.get(c.id);
    push(c, "blocked", { reason: b?.reason ?? null, accountable_name: b?.accountable_name ?? null, since: b?.created_at ?? null });
  }
  for (const c of [...overdueCards].sort((a, b) => b.days_late - a.days_late)) push(c, "overdue");
  for (const c of [...ready, ...inReview]) if ((c.waiting_hours ?? 0) >= STUCK_REVIEW_HOURS) push(c, "stuck_review");
  if (daysLeft != null && daysLeft <= UNASSIGNED_WARN_DAYS) {
    for (const c of cards) if (!c.assignee_id && OPEN_STAGES.includes(c.stage)) push(c, "unassigned", { days_left: Math.max(daysLeft, 0) });
  }

  // ---- activity (only for visible, in-scope tasks, plus the sprint itself)
  const actRows = await q(
    db,
    `select a.id, a.action, a.entity_type, a.task_id, a.new_values, a.note, a.created_at,
            m.display_name as actor_name, t.key as task_key, t.title as task_title
       from activity a
       left join members m on m.id=a.actor_id
       left join tasks t on t.id=a.task_id
      where a.workspace_id=$1 and (a.task_id = any($2::uuid[]) or (a.entity_type='sprint' and a.entity_id=$3))
      order by a.created_at desc limit 25`,
    [actor.workspaceId, ids, sprintId],
  );
  const commentRows = ids.length
    ? await q(
        db,
        `select c.id, c.task_id, c.created_at, m.display_name as actor_name, t.key as task_key, t.title as task_title
           from comments c join members m on m.id=c.author_id join tasks t on t.id=c.task_id
          where c.task_id = any($1::uuid[]) and c.deleted_at is null
          order by c.created_at desc limit 25`,
        [ids],
      )
    : [];
  const activity = [
    ...actRows.map((a) => ({
      id: a.id,
      kind: a.action === "task.stage_changed" ? "stage" : a.entity_type === "sprint" ? "sprint" : "task",
      action: a.action,
      actor_name: a.actor_name ?? null,
      task_key: a.task_key ?? null,
      task_title: a.task_title ?? null,
      to_stage: (a.new_values && (a.new_values as any).stage) || null,
      created_at: a.created_at,
      day: dateInTz(a.created_at, tz),
    })),
    ...commentRows.map((c) => ({
      id: c.id,
      kind: "comment",
      action: "comment.created",
      actor_name: c.actor_name,
      task_key: c.task_key,
      task_title: c.task_title,
      to_stage: null,
      created_at: c.created_at,
      day: dateInTz(c.created_at, tz),
    })),
  ]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 20);

  return {
    ...base,
    sprint: {
      id: sprintId,
      name: sprintRow.name,
      status: sprintRow.status,
      goal: sprintRow.description ?? "",
      starts_on: sprintRow.starts_on,
      ends_on: sprintRow.ends_on,
      days_left: daysLeft,
      managing_department_name: sprintRow.managing_department_name ?? null,
      task_total: cards.length,
      task_approved: approved,
      progress_pct: cards.length ? Math.round((approved / cards.length) * 100) : 0,
      stage_counts: stageCounts,
      projects: [...projectNames.entries()].map(([id, name]) => ({ id, name })),
      member_count: members.length,
      can_manage: supervising,
      limited_view: !(supervising || sa),
    },
    kpis,
    members,
    board,
    review_queue,
    attention,
    activity,
    filters: {
      all: cards.length,
      mine: cards.filter((c) => c.assignee_id === actor.id).length,
      overdue: overdueCards.length,
      waiting_review: ready.length + inReview.length,
      needs_changes: kpis.needs_changes,
      unassigned: cards.filter((c) => !c.assignee_id).length,
    },
  };
}

function emptyKpis() {
  return { ready_for_review: 0, oldest_ready_hours: null, in_review: 0, needs_changes: 0, overdue: 0, overdue_top_member: null, approved_this_week: 0, approved_last_week: 0, week_starts_on: null };
}
function emptyFilters() {
  return { all: 0, mine: 0, overdue: 0, waiting_review: 0, needs_changes: 0, unassigned: 0 };
}

// ------------------------------------------------------------------ teams (ready for people later)
const teamCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().max(2000).optional(),
    department_id: z.string().uuid().nullable().optional(),
    default_capacity: z.number().int().min(1).max(100).optional(),
  })
  .strict();
const teamUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().max(2000).optional(),
    default_capacity: z.number().int().min(1).max(100).optional(),
    archived: z.boolean().optional(),
    expected_version: z.number().int().min(1).optional(),
  })
  .strict();
const teamMembersSchema = z
  .object({
    members: z
      .array(
        z
          .object({
            member_id: z.string().uuid(),
            role: z.enum(["lead", "member"]).optional(),
            capacity_open_tasks: z.number().int().min(1).max(100).nullable().optional(),
          })
          .strict(),
      )
      .max(200),
  })
  .strict();

async function canManageTeam(actor: Actor, team: { id: string; department_id: string | null }) {
  if (isSuperAdmin(actor.role)) return true;
  if (team.department_id && (await isDepartmentAdmin(pool(), actor, team.department_id))) return true;
  const lead = await maybeOne(pool(), `select 1 from team_members where team_id=$1 and member_id=$2 and role='lead'`, [team.id, actor.id]);
  return !!lead;
}

async function loadTeam(actor: Actor, id: string) {
  if (!UUID.test(id)) throw notFound("Team");
  const t = await maybeOne(pool(), `select * from teams where id=$1 and workspace_id=$2`, [id, actor.workspaceId]);
  if (!t) throw notFound("Team");
  return t;
}

export async function listTeams(actor: Actor) {
  const rows = await visibleTeamRows(actor);
  const members = rows.length
    ? await q(
        pool(),
        `select tm.team_id, tm.member_id, tm.role, tm.capacity_open_tasks, m.display_name
           from team_members tm join members m on m.id=tm.member_id
          where tm.team_id = any($1::uuid[]) order by m.display_name`,
        [rows.map((r) => r.id)],
      )
    : [];
  return {
    items: rows.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      department_id: t.department_id,
      department_name: t.department_name ?? null,
      default_capacity: t.default_capacity,
      version: t.version,
      members: members
        .filter((m) => m.team_id === t.id)
        .map((m) => ({ id: m.member_id, display_name: m.display_name, role: m.role, capacity_open_tasks: m.capacity_open_tasks })),
    })),
  };
}

export async function createTeam(actor: Actor, input: unknown) {
  const d = parse(teamCreateSchema, input);
  const departmentId = d.department_id ?? null;
  if (!isSuperAdmin(actor.role)) {
    if (!departmentId || !(await isDepartmentAdmin(pool(), actor, departmentId)))
      throw forbidden("Only a Super Admin or that department's admin can create a team.", "team_manage_forbidden");
  }
  return tx(async (c) => {
    if (departmentId) {
      const dep = await maybeOne(c, `select 1 from departments where id=$1 and workspace_id=$2 and archived_at is null`, [departmentId, actor.workspaceId]);
      if (!dep) throw invalid("Department was not found.");
    }
    const t = await one(
      c,
      `insert into teams (workspace_id, department_id, name, description, default_capacity, created_by)
       values ($1,$2,$3,$4,$5,$6) returning *`,
      [actor.workspaceId, departmentId, d.name, d.description ?? "", d.default_capacity ?? TEAM_SPACE_DEFAULT_CAPACITY, actor.id],
    );
    await logActivity(c, actor, { action: "team.created", entityType: "team", entityId: t.id, newValues: { name: t.name, department_id: departmentId } });
    return t;
  });
}

export async function updateTeam(actor: Actor, id: string, input: unknown) {
  const d = parse(teamUpdateSchema, input);
  const team = await loadTeam(actor, id);
  if (!(await canManageTeam(actor, team))) throw forbidden("You cannot manage this team.", "team_manage_forbidden");
  if (d.expected_version && d.expected_version !== team.version) throw invalid("This team changed since you opened it. Reload and try again.", undefined, "version_conflict");
  return tx(async (c) => {
    const row = await one(
      c,
      `update teams set name=coalesce($2,name), description=coalesce($3,description), default_capacity=coalesce($4,default_capacity),
              archived_at = case when $5::boolean is null then archived_at when $5 then coalesce(archived_at, now()) else null end,
              archived_by = case when $5::boolean is null then archived_by when $5 then $6 else null end,
              version=version+1, updated_at=now()
        where id=$1 returning *`,
      [id, d.name ?? null, d.description ?? null, d.default_capacity ?? null, d.archived ?? null, actor.id],
    );
    await logActivity(c, actor, { action: "team.updated", entityType: "team", entityId: id, newValues: d });
    return row;
  });
}

export async function setTeamMembers(actor: Actor, id: string, input: unknown) {
  const d = parse(teamMembersSchema, input);
  const team = await loadTeam(actor, id);
  if (!(await canManageTeam(actor, team))) throw forbidden("You cannot manage this team.", "team_manage_forbidden");
  const ids = [...new Set(d.members.map((m) => m.member_id))];
  if (ids.length !== d.members.length) throw invalid("Each person can be listed once.");
  await tx(async (c) => {
    if (ids.length) {
      const ok = await q(c, `select id from members where workspace_id=$1 and id = any($2::uuid[]) and state in ('active','pending')`, [actor.workspaceId, ids]);
      if (ok.length !== ids.length) throw invalid("Some people were not found in this workspace.");
    }
    await c.query(`delete from team_members where team_id=$1`, [id]);
    for (const m of d.members) {
      await c.query(`insert into team_members (team_id, member_id, role, capacity_open_tasks) values ($1,$2,$3,$4)`, [id, m.member_id, m.role ?? "member", m.capacity_open_tasks ?? null]);
    }
    await c.query(`update teams set version=version+1, updated_at=now() where id=$1`, [id]);
    await logActivity(c, actor, { action: "team.members_set", entityType: "team", entityId: id, newValues: { member_ids: ids } });
  });
  return (await listTeams(actor)).items.find((t) => t.id === id) ?? { id };
}

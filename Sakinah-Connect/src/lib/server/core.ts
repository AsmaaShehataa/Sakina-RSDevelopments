import type { PoolClient } from "pg";
import { Db, maybeOne, one, q } from "./db";
import type { Actor } from "./auth";
import { AppError, conflict, forbidden, invalid, notFound } from "./errors";
import { type NotificationKind } from "../shared/constants";

type C = PoolClient;

// ------------------------------------------------------------------ activity (append-only)
export async function logActivity(
  c: Db,
  actor: Pick<Actor, "id" | "workspaceId"> | null,
  p: {
    workspaceId?: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    projectId?: string | null;
    milestoneId?: string | null;
    taskId?: string | null;
    oldValues?: unknown;
    newValues?: unknown;
    note?: string | null;
  },
) {
  await c.query(
    `insert into activity (workspace_id, actor_id, action, entity_type, entity_id, project_id, milestone_id, task_id, old_values, new_values, note)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      p.workspaceId ?? actor?.workspaceId,
      actor?.id ?? null,
      p.action,
      p.entityType,
      p.entityId ?? null,
      p.projectId ?? null,
      p.milestoneId ?? null,
      p.taskId ?? null,
      p.oldValues === undefined ? null : JSON.stringify(p.oldValues),
      p.newValues === undefined ? null : JSON.stringify(p.newValues),
      p.note ?? null,
    ],
  );
}

/** Return only the keys of `after` whose value differs from `before`. */
export function diff(before: Record<string, any>, after: Record<string, any>) {
  const o: Record<string, any> = {};
  const n: Record<string, any> = {};
  for (const k of Object.keys(after)) {
    if (JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)) {
      o[k] = before[k] ?? null;
      n[k] = after[k] ?? null;
    }
  }
  return { oldValues: o, newValues: n, changed: Object.keys(n).length > 0 };
}

// ------------------------------------------------------------------ notifications
const PREF_FOR_KIND: Partial<Record<NotificationKind, "assigned" | "review" | "comments" | "blockers" | "events">> = {
  assigned: "assigned",
  completed: "review",
  comment: "comments",
  mention: "comments",
  blocker_resolved: "blockers",
  project_request: "review",
  project_request_decision: "review",
  sprint_assignment: "assigned",
  sprint_closed: "review",
  project_assignment: "assigned",
  rollover: "review",
  event_reminder: "events",
  event_changed: "events",
  password_reset_request: "review",
};

export async function activeMembers(c: Db, workspaceId: string) {
  return q(c, `select id, role, display_name, email, preferences, state from members where workspace_id=$1 and state in ('active','pending')`, [workspaceId]);
}

/** Notify recipients (never the actor). Deduplicated per recipient by dedupe key. */
export async function notify(
  c: Db,
  p: {
    workspaceId: string;
    actorId: string | null;
    recipients: string[];
    kind: NotificationKind;
    taskId?: string | null;
    commentId?: string | null;
    commentRevision?: number | null;
    title: string;
    payload?: Record<string, unknown>;
    dedupe: string;
  },
) {
  const ids = [...new Set(p.recipients)].filter((id) => id && id !== p.actorId);
  if (!ids.length) return;
  const rows = await q(c, `select id, preferences, state from members where id = any($1::uuid[]) and workspace_id=$2 and state <> 'inactive'`, [ids, p.workspaceId]);
  for (const r of rows) {
    const pref = (r.preferences?.notifications ?? {}) as Record<string, boolean>;
    const prefKey = PREF_FOR_KIND[p.kind];
    if (prefKey && pref[prefKey] === false) continue;
    await c.query(
      `insert into notifications (workspace_id, recipient_id, kind, task_id, comment_id, comment_revision, title, payload, dedupe_key, actor_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (recipient_id, dedupe_key) do nothing`,
      [
        p.workspaceId,
        r.id,
        p.kind,
        p.taskId ?? null,
        p.commentId ?? null,
        p.commentRevision ?? null,
        p.title,
        JSON.stringify(p.payload ?? {}),
        p.dedupe,
        p.actorId,
      ],
    );
  }
}

/** Reviewers: Super Admins and Managers (active). */
export async function ownerIds(c: Db, workspaceId: string) {
  return (
    await q(
      c,
      `select id from members where workspace_id=$1 and role = 'super_admin' and state='active'`,
      [workspaceId],
    )
  ).map((r) => r.id as string);
}
export async function engineerIds(c: Db, workspaceId: string) {
  return (
    await q(
      c,
      `select id from members where workspace_id=$1 and role='employee' and state in ('active','pending')`,
      [workspaceId],
    )
  ).map((r) => r.id as string);
}
/** Assignees for implementation work: the task assignee, else every employee. */
export async function taskEngineers(c: Db, task: { workspace_id: string; assignee_id: string | null }) {
  if (task.assignee_id) return [task.assignee_id];
  return engineerIds(c, task.workspace_id);
}

// ------------------------------------------------------------------ loaders & guards
export type TaskRow = {
  id: string;
  workspace_id: string;
  project_id: string | null;
  milestone_id: string | null;
  sprint_id?: string | null;
  seq: number;
  key: string;
  title: string;
  description: string;
  expected_result: string;
  classification: string | null;
  assignee_id: string | null;
  priority: string;
  due_date: string | null;
  stage: string;
  position: number;
  content_revision: number;
  review_version: number;
  version: number;
  details: Record<string, string>;
  tested_build: string | null;
  environment: string | null;
  ready_at: string | null;
  approved_at: string | null;
  deleted_at: string | null;
  project_archived: boolean;
  sprint_closed?: boolean;
  [k: string]: any;
};

/** Lock a (non-deleted) task row in the actor's workspace. */
export async function lockTask(c: Db, actor: Actor, taskId: string, opts: { allowDeleted?: boolean } = {}): Promise<TaskRow> {
  const row = await maybeOne(
    c,
    `select t.*,
            (p.archived_at is not null) as project_archived,
            (s.status = 'closed') as sprint_closed
       from tasks t
       left join projects p on p.id = t.project_id
       left join sprints s on s.id = coalesce(t.sprint_id, p.sprint_id)
      where t.id = $1 and t.workspace_id = $2
        ${opts.allowDeleted ? "" : "and t.deleted_at is null and (p.id is null or p.deleted_at is null)"}
      for update of t`,
    [taskId, actor.workspaceId],
  );
  if (!row) throw notFound("Task");
  return row as TaskRow;
}

export function assertWritable(task: { project_archived: boolean; sprint_closed?: boolean }) {
  if (task.project_archived) throw conflict("Archived work is read-only. Restore the project to edit it.", "project_archived");
  if (task.sprint_closed) throw conflict("This sprint is closed and read-only.", "sprint_closed");
}

export function checkVersion(current: number, expected: number | undefined, what = "record") {
  if (expected !== undefined && current !== expected)
    throw conflict(`This ${what} was changed by someone else. Reload to see the latest version; your unsaved text is kept.`, "conflict", {
      current_version: current,
    });
}

export async function lockProject(c: Db, actor: Actor, projectId: string, opts: { allowDeleted?: boolean; allowArchived?: boolean } = {}) {
  const p = await maybeOne(
    c,
    `select * from projects where id=$1 and workspace_id=$2 ${opts.allowDeleted ? "" : "and deleted_at is null"} for update`,
    [projectId, actor.workspaceId],
  );
  if (!p) throw notFound("Project");
  if (p.archived_at && !opts.allowArchived) throw conflict("Archived work is read-only. Restore the project to edit it.", "project_archived");
  return p;
}

export async function lockMilestone(c: Db, actor: Actor, id: string, opts: { allowDeleted?: boolean; allowArchived?: boolean } = {}) {
  const m = await maybeOne(
    c,
    `select m.*, (p.archived_at is not null) as project_archived
       from milestones m join projects p on p.id = m.project_id
      where m.id=$1 and m.workspace_id=$2 ${opts.allowDeleted ? "" : "and m.deleted_at is null and p.deleted_at is null"} for update of m`,
    [id, actor.workspaceId],
  );
  if (!m) throw notFound("Milestone");
  if (m.project_archived && !opts.allowArchived) throw conflict("Archived work is read-only. Restore the project to edit it.", "project_archived");
  if (m.archived_at && !opts.allowArchived) throw conflict("This milestone is archived. Restore it to edit.", "milestone_archived");
  return m;
}

/** Assignee must belong to this workspace and not be Inactive. When projectId is set, also must be in owning or collaborating department. */
export async function assertAssignable(
  c: Db,
  workspaceId: string,
  memberId: string | null | undefined,
  opts?: { projectId?: string },
) {
  if (!memberId) return;
  const m = await maybeOne(c, `select state from members where id=$1 and workspace_id=$2`, [memberId, workspaceId]);
  if (!m) throw invalid("That assignee does not exist in this workspace.", { fields: { assignee_id: "Unknown member" } });
  if (m.state === "inactive") throw invalid("Inactive members cannot be assigned work.", { fields: { assignee_id: "Member is inactive" } });
  if (opts?.projectId) {
    const inDept = await maybeOne(
      c,
      `select 1
         from projects p
         join department_members dm on dm.member_id = $2
        where p.id = $1 and p.workspace_id = $3 and (
          dm.department_id = p.department_id
          or exists (
            select 1 from project_participating_departments ppd
             where ppd.project_id = p.id and ppd.department_id = dm.department_id
          )
        )`,
      [opts.projectId, memberId, workspaceId],
    );
    if (!inDept) {
      throw invalid("Assignee must belong to the project's owning or collaborating department.", {
        fields: { assignee_id: "Not in project departments" },
      });
    }
  }
}

// ------------------------------------------------------------------ parent progress
/** Recalculate a milestone's completion, then its project's. Records completion events on change. */
export async function recomputeMilestone(c: Db, workspaceId: string, milestoneId: string) {
  const m = await maybeOne(c, `select id, project_id, completed_at, deleted_at from milestones where id=$1`, [milestoneId]);
  if (!m) return;
  if (!m.deleted_at) {
    const t = await one(
      c,
      `select count(*)::int as total, count(*) filter (where stage='completed')::int as approved
         from tasks where milestone_id=$1 and deleted_at is null`,
      [milestoneId],
    );
    const complete = t.total > 0 && t.approved === t.total;
    if (complete && !m.completed_at) {
      await c.query(`update milestones set completed_at=now() where id=$1`, [milestoneId]);
      await c.query(`insert into completion_events (workspace_id, entity_type, entity_id, event) values ($1,'milestone',$2,'completed')`, [workspaceId, milestoneId]);
    } else if (!complete && m.completed_at) {
      await c.query(`update milestones set completed_at=null where id=$1`, [milestoneId]);
      await c.query(`insert into completion_events (workspace_id, entity_type, entity_id, event) values ($1,'milestone',$2,'reopened')`, [workspaceId, milestoneId]);
    }
  }
  await recomputeProject(c, workspaceId, m.project_id);
}

export async function recomputeProject(c: Db, workspaceId: string, projectId: string) {
  const p = await maybeOne(c, `select id, completed_at from projects where id=$1`, [projectId]);
  if (!p) return;
  const ms = await one(
    c,
    `select count(*)::int as total, count(*) filter (where completed_at is not null)::int as done
       from milestones where project_id=$1 and deleted_at is null`,
    [projectId],
  );
  const complete = ms.total > 0 && ms.done === ms.total;
  if (complete && !p.completed_at) {
    await c.query(`update projects set completed_at=now() where id=$1`, [projectId]);
    await c.query(`insert into completion_events (workspace_id, entity_type, entity_id, event) values ($1,'project',$2,'completed')`, [workspaceId, projectId]);
  } else if (!complete && p.completed_at) {
    await c.query(`update projects set completed_at=null where id=$1`, [projectId]);
    await c.query(`insert into completion_events (workspace_id, entity_type, entity_id, event) values ($1,'project',$2,'reopened')`, [workspaceId, projectId]);
  }
}

// ------------------------------------------------------------------ revisions
export type ImpactOpts = {
  material?: boolean; // advances the content revision (requested behaviour / criteria changed)
  integrity?: boolean; // results / evidence changed without changing the requested behaviour
  reason: string;
  /** @deprecated ignored — there is no reopen confirmation any more. */
  confirm?: boolean;
};

/**
 * Bump the task's revision counters after a change to its content (acceptance conditions, subtasks, blockers…).
 * It never changes the stage: editing a Completed task does not reopen it.
 */
export async function touchRevision(c: C, _actor: Actor, task: TaskRow, o: ImpactOpts): Promise<TaskRow> {
  if (!o.material && !o.integrity) return task;
  const row = await one(
    c,
    `update tasks set content_revision = content_revision + $2, review_version = review_version + 1,
            version = version + 1, updated_at = now()
      where id=$1 returning *, ${task.project_archived ? "true" : "false"} as project_archived`,
    [task.id, o.material ? 1 : 0],
  );
  return row as TaskRow;
}

// ------------------------------------------------------------------ misc
export function assertOwnerOnly(actor: Actor, msg = "Only the Super Admin can do that.") {
  if (actor.role !== "super_admin") throw forbidden(msg, "owner_only");
}

export async function nextPosition(c: Db, table: "tasks" | "subtasks" | "milestones" | "checks", col: string, id: string) {
  const r = await one(c, `select coalesce(max(position), -1) + 1 as n from ${table} where ${col} = $1`, [id]);
  return r.n as number;
}

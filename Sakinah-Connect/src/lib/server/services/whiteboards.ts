import { tx, one, maybeOne, q, pool } from "../db";
import type { Actor } from "../auth";
import { conflict, invalid, notFound, parse } from "../errors";
import { assertWritable, checkVersion, lockTask, logActivity } from "../core";
import {
  assertProjectSprintOpen,
  assertSprintOpen,
  canViewProject,
  isProjectMember,
  isSprintMember,
  requireProjectMember,
  requireSprintMember,
} from "../authz";
import { resolveTaskId } from "../readmodels";
import { whiteboardCreateSchema, whiteboardUpdateSchema } from "../../shared/validation";
import { isSuperAdmin } from "../../shared/roles";
import { WHITEBOARD_MAX_PER_TASK } from "../../shared/constants";

const EMPTY_SCENE = {
  type: "excalidraw",
  version: 2,
  source: "sakinah-connect",
  elements: [],
  appState: {},
  files: {},
};

type TaskAccess = {
  id: string;
  project_id: string | null;
  sprint_id: string | null;
  workspace_id: string;
  milestone_id: string | null;
  project_archived: boolean;
  sprint_status: string | null;
};

async function loadTaskAccess(actor: Actor, idOrKey: string): Promise<TaskAccess> {
  const taskId = await resolveTaskId(pool(), actor, idOrKey);
  const t = await maybeOne(
    pool(),
    `select t.id, t.project_id, t.sprint_id, t.workspace_id, t.deleted_at, t.milestone_id,
            (p.archived_at is not null) as project_archived,
            s.status as sprint_status
       from tasks t
       left join projects p on p.id = t.project_id
       left join sprints s on s.id = coalesce(t.sprint_id, p.sprint_id)
      where t.id=$1 and t.workspace_id=$2`,
    [taskId, actor.workspaceId],
  );
  if (!t || t.deleted_at) throw notFound("Task");
  if (t.project_id) {
    if (!(await canViewProject(pool(), actor, t.project_id))) throw notFound("Task");
  } else if (t.sprint_id) {
    if (!(await isSprintMember(pool(), actor, t.sprint_id))) throw notFound("Task");
  } else {
    throw notFound("Task");
  }
  return t as TaskAccess;
}

async function assertTaskWritableAccess(
  c: any,
  actor: Actor,
  t: { project_id?: string | null; sprint_id?: string | null },
) {
  if (t.project_id) {
    await requireProjectMember(c, actor, t.project_id);
    await assertProjectSprintOpen(c, t.project_id);
  } else if (t.sprint_id) {
    await requireSprintMember(c, actor, t.sprint_id);
    await assertSprintOpen(c, t.sprint_id);
  } else {
    throw invalid("This task is missing a project or sprint.");
  }
}

function editFlags(actor: Actor, t: TaskAccess, isMember: boolean) {
  const hasAccess = isSuperAdmin(actor.role) || isMember;
  const canEdit = hasAccess && !t.project_archived && t.sprint_status !== "closed";
  const read_only_reason = t.project_archived
    ? "project_archived"
    : t.sprint_status === "closed"
      ? "sprint_closed"
      : canEdit
        ? null
        : "view_only";
  return { can_edit: canEdit, read_only_reason };
}

function boardDto(row: any, flags: { can_edit: boolean; read_only_reason: string | null }, includeScene = true) {
  return {
    id: row.id,
    task_id: row.task_id,
    name: row.name,
    version: row.version,
    updated_at: row.updated_at,
    updated_by: row.updated_by,
    created_at: row.created_at,
    can_edit: flags.can_edit,
    read_only_reason: flags.read_only_reason,
    ...(includeScene ? { scene: row.scene } : {}),
  };
}

async function requireBoard(c: any, taskId: string, boardId: string, forUpdate = false) {
  const row = await maybeOne(
    c,
    `select * from task_whiteboards where id=$1 and task_id=$2${forUpdate ? " for update" : ""}`,
    [boardId, taskId],
  );
  if (!row) throw notFound("Whiteboard");
  return row;
}

async function memberForTask(actor: Actor, t: TaskAccess) {
  if (t.project_id) return isProjectMember(pool(), actor, t.project_id);
  if (t.sprint_id) return isSprintMember(pool(), actor, t.sprint_id);
  return false;
}

export async function listWhiteboards(actor: Actor, idOrKey: string) {
  const t = await loadTaskAccess(actor, idOrKey);
  const isMember = await memberForTask(actor, t);
  const flags = editFlags(actor, t, isMember);
  const items = await q(
    pool(),
    `select id, task_id, name, version, updated_at, updated_by, created_at
       from task_whiteboards
      where task_id=$1
      order by lower(name), created_at`,
    [t.id],
  );
  return {
    task_id: t.id,
    can_edit: flags.can_edit,
    read_only_reason: flags.read_only_reason,
    items: items.map((r) => boardDto(r, flags, false)),
  };
}

export async function getWhiteboard(actor: Actor, idOrKey: string, boardId: string) {
  const t = await loadTaskAccess(actor, idOrKey);
  const isMember = await memberForTask(actor, t);
  const flags = editFlags(actor, t, isMember);
  const row = await requireBoard(pool(), t.id, boardId);
  return boardDto(row, flags, true);
}

export async function createWhiteboard(actor: Actor, idOrKey: string, input: unknown) {
  const d = parse(whiteboardCreateSchema, input);
  const taskId = await resolveTaskId(pool(), actor, idOrKey);
  return tx(async (c) => {
    const t = await lockTask(c, actor, taskId);
    assertWritable(t);
    await assertTaskWritableAccess(c, actor, t);

    const count = await one(c, `select count(*)::int as n from task_whiteboards where task_id=$1`, [taskId]);
    if (count.n >= WHITEBOARD_MAX_PER_TASK) {
      throw invalid(`A task can have at most ${WHITEBOARD_MAX_PER_TASK} whiteboards.`, {
        fields: { name: "Limit reached" },
      });
    }
    const clash = await maybeOne(
      c,
      `select 1 from task_whiteboards where task_id=$1 and lower(name)=lower($2)`,
      [taskId, d.name],
    );
    if (clash) throw conflict("A whiteboard with that name already exists on this task.", "duplicate_name");

    const row = await one(
      c,
      `insert into task_whiteboards (task_id, workspace_id, name, scene)
       values ($1,$2,$3,$4::jsonb) returning *`,
      [taskId, actor.workspaceId, d.name, JSON.stringify(EMPTY_SCENE)],
    );
    await logActivity(c, actor, {
      action: "task.whiteboard_created",
      entityType: "task",
      entityId: taskId,
      projectId: t.project_id,
      milestoneId: t.milestone_id,
      taskId,
      newValues: { whiteboard_id: row.id, name: row.name },
    });
    return boardDto(row, { can_edit: true, read_only_reason: null }, true);
  });
}

export async function updateWhiteboard(actor: Actor, idOrKey: string, boardId: string, input: unknown) {
  const d = parse(whiteboardUpdateSchema, input);
  const taskId = await resolveTaskId(pool(), actor, idOrKey);
  return tx(async (c) => {
    const t = await lockTask(c, actor, taskId);
    assertWritable(t);
    await assertTaskWritableAccess(c, actor, t);

    const row = await requireBoard(c, taskId, boardId, true);
    checkVersion(row.version, d.expected_version, "whiteboard");

    if (d.name !== undefined && d.name.toLowerCase() !== String(row.name).toLowerCase()) {
      const clash = await maybeOne(
        c,
        `select 1 from task_whiteboards where task_id=$1 and lower(name)=lower($2) and id<>$3`,
        [taskId, d.name, boardId],
      );
      if (clash) throw conflict("A whiteboard with that name already exists on this task.", "duplicate_name");
    }

    const updated = await one(
      c,
      `update task_whiteboards
          set scene = coalesce($2::jsonb, scene),
              name = coalesce($3, name),
              version = version + 1,
              updated_by = $4,
              updated_at = now()
        where id=$1
        returning *`,
      [boardId, d.scene !== undefined ? JSON.stringify(d.scene) : null, d.name ?? null, actor.id],
    );

    await logActivity(c, actor, {
      action: "task.whiteboard_updated",
      entityType: "task",
      entityId: taskId,
      projectId: t.project_id,
      milestoneId: t.milestone_id,
      taskId,
      newValues: { whiteboard_id: boardId, version: updated.version, name: updated.name },
    });

    return boardDto(updated, { can_edit: true, read_only_reason: null }, true);
  });
}

export async function deleteWhiteboard(actor: Actor, idOrKey: string, boardId: string) {
  const taskId = await resolveTaskId(pool(), actor, idOrKey);
  return tx(async (c) => {
    const t = await lockTask(c, actor, taskId);
    assertWritable(t);
    await assertTaskWritableAccess(c, actor, t);

    const row = await requireBoard(c, taskId, boardId, true);
    await c.query(`delete from task_whiteboards where id=$1`, [boardId]);
    await logActivity(c, actor, {
      action: "task.whiteboard_deleted",
      entityType: "task",
      entityId: taskId,
      projectId: t.project_id,
      milestoneId: t.milestone_id,
      taskId,
      oldValues: { whiteboard_id: boardId, name: row.name },
    });
    return { ok: true };
  });
}

/** Compat for older clients that still call singular `/whiteboard`. */
export async function getDefaultWhiteboard(actor: Actor, idOrKey: string) {
  const list = await listWhiteboards(actor, idOrKey);
  if (list.items[0]) return getWhiteboard(actor, idOrKey, list.items[0].id);
  return createWhiteboard(actor, idOrKey, { name: "Whiteboard" });
}

export async function updateDefaultWhiteboard(actor: Actor, idOrKey: string, input: unknown) {
  const list = await listWhiteboards(actor, idOrKey);
  if (list.items[0]) return updateWhiteboard(actor, idOrKey, list.items[0].id, input);
  const created = await createWhiteboard(actor, idOrKey, { name: "Whiteboard" });
  return updateWhiteboard(actor, idOrKey, created.id, input);
}

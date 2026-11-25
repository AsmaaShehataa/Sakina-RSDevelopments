import { tx, one, maybeOne, q, pool } from "../db";
import type { Actor } from "../auth";
import { forbidden, invalid, notFound, parse } from "../errors";
import { checkVersion, logActivity } from "../core";
import {
  personalNoteCreateSchema,
  personalNoteUpdateSchema,
  personalProjectCreateSchema,
  personalProjectLinkSchema,
  personalProjectUpdateSchema,
  personalTaskCreateSchema,
  personalTaskUpdateSchema,
} from "../../shared/validation";

const EMPTY_DOC = { type: "doc" as const, content: [{ type: "paragraph" }] };

function projectDto(row: any) {
  return {
    id: row.id,
    name: row.name,
    purpose: row.purpose ?? "",
    status: row.status,
    accent: row.accent,
    position: row.position,
    notes_doc: row.notes_doc,
    archived_at: row.archived_at,
    version: row.version,
    created_at: row.created_at,
    updated_at: row.updated_at,
    task_total: Number(row.task_total ?? 0),
    task_done: Number(row.task_done ?? 0),
    linked_total: Number(row.linked_total ?? 0),
  };
}

function personalTaskDto(row: any) {
  return {
    id: row.id,
    source: "personal" as const,
    title: row.title,
    stage: row.stage,
    priority: row.priority,
    due_date: row.due_date,
    estimate_minutes: row.estimate_minutes,
    item_type: row.item_type ?? "task",
    personal_project_id: row.personal_project_id,
    personal_project_name: row.personal_project_name ?? null,
    notes_doc: row.notes_doc,
    version: row.version,
    created_at: row.created_at,
    updated_at: row.updated_at,
    key: `PT-${String(row.id).replace(/-/g, "").slice(0, 8).toUpperCase()}`,
    assignee_name: null,
    project_name: row.personal_project_name ?? null,
    sprint_name: null,
    sub_done: 0,
    sub_total: 0,
  };
}

function noteDto(row: any) {
  return {
    id: row.id,
    title: row.title,
    notes_doc: row.notes_doc,
    position: row.position,
    version: row.version,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function requirePersonalProject(c: any, actor: Actor, id: string, forUpdate = false) {
  const sql = forUpdate
    ? `select * from personal_projects where id=$1 and workspace_id=$2 and owner_id=$3 for update`
    : `select * from personal_projects where id=$1 and workspace_id=$2 and owner_id=$3`;
  const row = await maybeOne(c, sql, [id, actor.workspaceId, actor.id]);
  if (!row) throw notFound("Personal project");
  return row;
}

async function requirePersonalTask(c: any, actor: Actor, id: string, forUpdate = false) {
  const sql = forUpdate
    ? `select * from personal_tasks where id=$1 and workspace_id=$2 and owner_id=$3 for update`
    : `select * from personal_tasks where id=$1 and workspace_id=$2 and owner_id=$3`;
  const row = await maybeOne(c, sql, [id, actor.workspaceId, actor.id]);
  if (!row) throw notFound("Personal task");
  return row;
}

async function requirePersonalNote(c: any, actor: Actor, id: string, forUpdate = false) {
  const sql = forUpdate
    ? `select * from personal_notes where id=$1 and workspace_id=$2 and owner_id=$3 for update`
    : `select * from personal_notes where id=$1 and workspace_id=$2 and owner_id=$3`;
  const row = await maybeOne(c, sql, [id, actor.workspaceId, actor.id]);
  if (!row) throw notFound("Note");
  return row;
}

async function assertAssignedWorkspaceTask(c: any, actor: Actor, taskId: string) {
  const row = await maybeOne(
    c,
    `select t.id from tasks t
      where t.id=$1 and t.workspace_id=$2 and t.deleted_at is null
        and (
          t.assignee_id=$3
          or exists (select 1 from task_assignees ta where ta.task_id=t.id and ta.member_id=$3)
        )`,
    [taskId, actor.workspaceId, actor.id],
  );
  if (!row) throw forbidden("You can only link tasks assigned to you.");
  return row;
}

// ------------------------------------------------------------------ personal projects
export async function listPersonalProjects(actor: Actor, qy: { archived?: string; q?: string } = {}) {
  const archived = qy.archived === "1" || qy.archived === "true";
  const search = (qy.q ?? "").trim();
  const params: unknown[] = [actor.workspaceId, actor.id];
  let sql = `
    select p.*,
           (select count(*)::int from personal_tasks t where t.personal_project_id=p.id) as task_total,
           (select count(*)::int from personal_tasks t where t.personal_project_id=p.id and t.stage='successfully_done') as task_done,
           (select count(*)::int from personal_project_task_links l where l.personal_project_id=p.id) as linked_total
      from personal_projects p
     where p.workspace_id=$1 and p.owner_id=$2
       and ${archived ? "p.archived_at is not null" : "p.archived_at is null"}`;
  if (search) {
    params.push(`%${search.replace(/[%_]/g, "\\$&")}%`);
    sql += ` and (p.name ilike $${params.length} escape '\\' or p.purpose ilike $${params.length} escape '\\')`;
  }
  sql += ` order by p.position, p.updated_at desc`;
  const items = await q(pool(), sql, params);
  return { items: items.map(projectDto) };
}

export async function getPersonalProject(actor: Actor, id: string) {
  const row = await one(
    pool(),
    `select p.*,
            (select count(*)::int from personal_tasks t where t.personal_project_id=p.id) as task_total,
            (select count(*)::int from personal_tasks t where t.personal_project_id=p.id and t.stage='successfully_done') as task_done,
            (select count(*)::int from personal_project_task_links l where l.personal_project_id=p.id) as linked_total
       from personal_projects p
      where p.id=$1 and p.workspace_id=$2 and p.owner_id=$3`,
    [id, actor.workspaceId, actor.id],
  );
  const personalTasks = await q(
    pool(),
    `select t.*, pp.name as personal_project_name
       from personal_tasks t
       left join personal_projects pp on pp.id=t.personal_project_id
      where t.personal_project_id=$1 and t.owner_id=$2
      order by t.position, t.updated_at desc`,
    [id, actor.id],
  );
  const linked = await q(
    pool(),
    `select t.id, t.key, t.title, t.stage, t.priority, t.due_date, t.estimate_minutes,
            t.assignee_id, m.display_name as assignee_name,
            p.name as project_name,
            (select s.name from sprints s where s.id = coalesce(t.sprint_id, p.sprint_id)) as sprint_name,
            t.version, t.updated_at
       from personal_project_task_links l
       join tasks t on t.id = l.workspace_task_id
       left join projects p on p.id = t.project_id
       left join members m on m.id = t.assignee_id
      where l.personal_project_id=$1 and t.deleted_at is null
      order by t.updated_at desc`,
    [id],
  );
  return {
    project: projectDto(row),
    personal_tasks: personalTasks.map(personalTaskDto),
    linked_tasks: linked.map((t) => ({ ...t, source: "workspace" as const, sub_done: 0, sub_total: 0 })),
  };
}

export async function createPersonalProject(actor: Actor, input: unknown) {
  const d = parse(personalProjectCreateSchema, input);
  return tx(async (c) => {
    const pos = await one(
      c,
      `select coalesce(max(position), -1) + 1 as n from personal_projects where owner_id=$1 and workspace_id=$2`,
      [actor.id, actor.workspaceId],
    );
    const row = await one(
      c,
      `insert into personal_projects (workspace_id, owner_id, name, purpose, accent, status, position, notes_doc)
       values ($1,$2,$3,$4,$5,$6,$7,$8)
       returning *`,
      [
        actor.workspaceId,
        actor.id,
        d.name,
        d.purpose ?? "",
        d.accent ?? "#111310",
        d.status ?? "active",
        pos.n,
        JSON.stringify(EMPTY_DOC),
      ],
    );
    await logActivity(c, actor, {
      action: "personal_project.created",
      entityType: "personal_project",
      entityId: row.id,
      newValues: { name: row.name },
    });
    return projectDto({ ...row, task_total: 0, task_done: 0, linked_total: 0 });
  });
}

export async function updatePersonalProject(actor: Actor, id: string, input: unknown) {
  const d = parse(personalProjectUpdateSchema, input);
  await tx(async (c) => {
    const row = await requirePersonalProject(c, actor, id, true);
    checkVersion(row.version, d.expected_version, "project");
    const next = {
      name: d.name ?? row.name,
      purpose: d.purpose !== undefined ? d.purpose : row.purpose,
      accent: d.accent ?? row.accent,
      status: d.status ?? row.status,
      notes_doc: d.notes_doc !== undefined ? d.notes_doc : row.notes_doc,
      archived_at: d.archived === undefined ? row.archived_at : d.archived ? new Date().toISOString() : null,
    };
    const updated = await one(
      c,
      `update personal_projects
          set name=$1, purpose=$2, accent=$3, status=$4, notes_doc=$5, archived_at=$6,
              version=version+1, updated_at=now()
        where id=$7
        returning *`,
      [
        next.name,
        next.purpose,
        next.accent,
        next.status,
        JSON.stringify(next.notes_doc),
        next.archived_at,
        id,
      ],
    );
    await logActivity(c, actor, {
      action: "personal_project.updated",
      entityType: "personal_project",
      entityId: id,
      newValues: { name: updated.name, status: updated.status },
    });
  });
  return getPersonalProject(actor, id);
}

export async function deletePersonalProject(actor: Actor, id: string) {
  return tx(async (c) => {
    await requirePersonalProject(c, actor, id, true);
    await c.query(`delete from personal_projects where id=$1`, [id]);
    await logActivity(c, actor, {
      action: "personal_project.deleted",
      entityType: "personal_project",
      entityId: id,
    });
    return { ok: true };
  });
}

export async function linkWorkspaceTask(actor: Actor, projectId: string, input: unknown) {
  const d = parse(personalProjectLinkSchema, input);
  await tx(async (c) => {
    await requirePersonalProject(c, actor, projectId, true);
    await assertAssignedWorkspaceTask(c, actor, d.workspace_task_id);
    await c.query(
      `insert into personal_project_task_links (personal_project_id, workspace_task_id)
       values ($1,$2) on conflict do nothing`,
      [projectId, d.workspace_task_id],
    );
  });
  return getPersonalProject(actor, projectId);
}

export async function unlinkWorkspaceTask(actor: Actor, projectId: string, taskId: string) {
  await tx(async (c) => {
    await requirePersonalProject(c, actor, projectId, true);
    await c.query(
      `delete from personal_project_task_links where personal_project_id=$1 and workspace_task_id=$2`,
      [projectId, taskId],
    );
  });
  return getPersonalProject(actor, projectId);
}

// ------------------------------------------------------------------ personal tasks
export async function listPersonalTasks(
  actor: Actor,
  qy: { personal_project_id?: string; q?: string } = {},
) {
  const params: unknown[] = [actor.workspaceId, actor.id];
  let sql = `
    select t.*, pp.name as personal_project_name
      from personal_tasks t
      left join personal_projects pp on pp.id=t.personal_project_id
     where t.workspace_id=$1 and t.owner_id=$2`;
  if (qy.personal_project_id) {
    params.push(qy.personal_project_id);
    sql += ` and t.personal_project_id=$${params.length}`;
  }
  if (qy.q?.trim()) {
    params.push(`%${qy.q.trim().replace(/[%_]/g, "\\$&")}%`);
    sql += ` and t.title ilike $${params.length} escape '\\'`;
  }
  sql += ` order by t.updated_at desc`;
  const items = await q(pool(), sql, params);
  return { items: items.map(personalTaskDto) };
}

function notesDocFromDescription(text: string | undefined | null) {
  const trimmed = text?.trim();
  if (!trimmed) return EMPTY_DOC;
  return {
    type: "doc" as const,
    content: [{ type: "paragraph", content: [{ type: "text", text: trimmed }] }],
  };
}

export async function createPersonalTask(actor: Actor, input: unknown) {
  const d = parse(personalTaskCreateSchema, input);
  return tx(async (c) => {
    if (d.personal_project_id) {
      await requirePersonalProject(c, actor, d.personal_project_id);
    }
    const pos = await one(
      c,
      `select coalesce(max(position), -1) + 1 as n from personal_tasks where owner_id=$1`,
      [actor.id],
    );
    const notesDoc = d.notes_doc ?? notesDocFromDescription(d.description);
    const row = await one(
      c,
      `insert into personal_tasks
         (workspace_id, owner_id, personal_project_id, title, stage, priority, due_date, estimate_minutes, item_type, position, notes_doc)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       returning *`,
      [
        actor.workspaceId,
        actor.id,
        d.personal_project_id ?? null,
        d.title,
        d.stage ?? "todo",
        d.priority ?? 3,
        d.due_date ?? null,
        d.estimate_minutes ?? null,
        d.item_type ?? "task",
        pos.n,
        JSON.stringify(notesDoc),
      ],
    );
    let projectName: string | null = null;
    if (row.personal_project_id) {
      const p = await maybeOne(c, `select name from personal_projects where id=$1`, [row.personal_project_id]);
      projectName = p?.name ?? null;
    }
    await logActivity(c, actor, {
      action: "personal_task.created",
      entityType: "personal_task",
      entityId: row.id,
      newValues: { title: row.title },
    });
    return personalTaskDto({ ...row, personal_project_name: projectName });
  });
}

export async function updatePersonalTask(actor: Actor, id: string, input: unknown) {
  const d = parse(personalTaskUpdateSchema, input);
  return tx(async (c) => {
    const row = await requirePersonalTask(c, actor, id, true);
    checkVersion(row.version, d.expected_version, "task");
    if (d.personal_project_id) {
      await requirePersonalProject(c, actor, d.personal_project_id);
    }
    const updated = await one(
      c,
      `update personal_tasks
          set title=coalesce($1, title),
              personal_project_id=case when $2::boolean then $3 else personal_project_id end,
              priority=coalesce($4, priority),
              due_date=case when $5::boolean then $6 else due_date end,
              estimate_minutes=case when $7::boolean then $8 else estimate_minutes end,
              stage=coalesce($9, stage),
              notes_doc=case when $10::boolean then $11 else notes_doc end,
              version=version+1, updated_at=now()
        where id=$12
        returning *`,
      [
        d.title ?? null,
        d.personal_project_id !== undefined,
        d.personal_project_id ?? null,
        d.priority ?? null,
        d.due_date !== undefined,
        d.due_date ?? null,
        d.estimate_minutes !== undefined,
        d.estimate_minutes ?? null,
        d.stage ?? null,
        d.notes_doc !== undefined,
        d.notes_doc !== undefined ? JSON.stringify(d.notes_doc) : null,
        id,
      ],
    );
    let projectName: string | null = null;
    if (updated.personal_project_id) {
      const p = await maybeOne(c, `select name from personal_projects where id=$1`, [updated.personal_project_id]);
      projectName = p?.name ?? null;
    }
    return personalTaskDto({ ...updated, personal_project_name: projectName });
  });
}

export async function deletePersonalTask(actor: Actor, id: string) {
  return tx(async (c) => {
    await requirePersonalTask(c, actor, id, true);
    await c.query(`delete from personal_tasks where id=$1`, [id]);
    return { ok: true };
  });
}

// ------------------------------------------------------------------ merged My Space tasks feed
export async function listMySpaceTasks(actor: Actor, qy: { tab?: string; q?: string } = {}) {
  const tab = qy.tab === "personal" || qy.tab === "assigned" ? qy.tab : "all";
  const search = (qy.q ?? "").trim().toLowerCase();

  let workspaceItems: any[] = [];
  if (tab === "assigned" || tab === "all") {
    const { listTasks } = await import("../readmodels");
    const res = await listTasks(pool(), actor, { scope: "assigned", limit: "200", sort: "updated" });
    workspaceItems = (res.items ?? []).map((t: any) => ({
      ...t,
      source: "workspace" as const,
    }));
  }

  let personalItems: any[] = [];
  if (tab === "personal" || tab === "all") {
    const res = await listPersonalTasks(actor, {});
    personalItems = res.items;
  }

  let items = [...personalItems, ...workspaceItems];
  if (search) {
    items = items.filter(
      (t) =>
        String(t.title ?? "").toLowerCase().includes(search) ||
        String(t.key ?? "").toLowerCase().includes(search) ||
        String(t.project_name ?? "").toLowerCase().includes(search),
    );
  }
  items.sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")));
  return { items, total: items.length };
}

// ------------------------------------------------------------------ personal notes
export async function listPersonalNotes(actor: Actor, qy: { q?: string } = {}) {
  const search = (qy.q ?? "").trim();
  const params: unknown[] = [actor.workspaceId, actor.id];
  let sql = `
    select id, title, notes_doc, position, version, created_at, updated_at
      from personal_notes
     where workspace_id=$1 and owner_id=$2`;
  if (search) {
    params.push(`%${search.replace(/[%_]/g, "\\$&")}%`);
    sql += ` and title ilike $${params.length} escape '\\'`;
  }
  sql += ` order by updated_at desc`;
  const items = await q(pool(), sql, params);
  return { items: items.map(noteDto) };
}

export async function getPersonalNote(actor: Actor, id: string) {
  const row = await requirePersonalNote(pool(), actor, id);
  return noteDto(row);
}

export async function createPersonalNote(actor: Actor, input: unknown) {
  const d = parse(personalNoteCreateSchema, input);
  return tx(async (c) => {
    const pos = await one(
      c,
      `select coalesce(max(position), -1) + 1 as n from personal_notes where owner_id=$1`,
      [actor.id],
    );
    const row = await one(
      c,
      `insert into personal_notes (workspace_id, owner_id, title, notes_doc, position)
       values ($1,$2,$3,$4,$5)
       returning *`,
      [actor.workspaceId, actor.id, d.title?.trim() || "Untitled", JSON.stringify(EMPTY_DOC), pos.n],
    );
    return noteDto(row);
  });
}

export async function updatePersonalNote(actor: Actor, id: string, input: unknown) {
  const d = parse(personalNoteUpdateSchema, input);
  return tx(async (c) => {
    const row = await requirePersonalNote(c, actor, id, true);
    checkVersion(row.version, d.expected_version, "note");
    if (d.title === undefined && d.notes_doc === undefined) throw invalid("Nothing to update.");
    const updated = await one(
      c,
      `update personal_notes
          set title=coalesce($1, title),
              notes_doc=case when $2::boolean then $3 else notes_doc end,
              version=version+1, updated_at=now()
        where id=$4
        returning *`,
      [d.title ?? null, d.notes_doc !== undefined, d.notes_doc !== undefined ? JSON.stringify(d.notes_doc) : null, id],
    );
    return noteDto(updated);
  });
}

export async function deletePersonalNote(actor: Actor, id: string) {
  return tx(async (c) => {
    await requirePersonalNote(c, actor, id, true);
    await c.query(`delete from personal_notes where id=$1`, [id]);
    return { ok: true };
  });
}

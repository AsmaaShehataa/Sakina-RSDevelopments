import { tx, one, maybeOne, q, pool } from "../db";
import type { Actor } from "../auth";
import { conflict, invalid, notFound, parse } from "../errors";
import { checkVersion, logActivity } from "../core";
import {
  workspaceWhiteboardCreateSchema,
  workspaceWhiteboardRenameSchema,
  workspaceWhiteboardUpdateSchema,
} from "../../shared/validation";
import { WHITEBOARD_MAX_PER_WORKSPACE } from "../../shared/constants";
import {
  sceneForTemplate,
  WHITEBOARD_TEMPLATE_META,
  type WhiteboardTemplateKey,
} from "../../shared/whiteboard-templates";

function boardDto(row: any, opts: { includeScene?: boolean; favorited?: boolean } = {}) {
  const includeScene = opts.includeScene !== false;
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    template_key: row.template_key ?? null,
    created_by: row.created_by,
    created_by_name: row.created_by_name ?? null,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
    created_at: row.created_at,
    favorited: Boolean(opts.favorited ?? row.favorited),
    can_edit: true,
    ...(includeScene ? { scene: row.scene } : {}),
  };
}

async function requireBoard(c: any, actor: Actor, boardId: string, forUpdate = false) {
  if (forUpdate) {
    const row = await maybeOne(
      c,
      `select * from workspace_whiteboards where id=$1 and workspace_id=$2 for update`,
      [boardId, actor.workspaceId],
    );
    if (!row) throw notFound("Whiteboard");
    return row;
  }
  const row = await maybeOne(
    c,
    `select w.*, m.display_name as created_by_name
       from workspace_whiteboards w
       left join members m on m.id = w.created_by
      where w.id=$1 and w.workspace_id=$2`,
    [boardId, actor.workspaceId],
  );
  if (!row) throw notFound("Whiteboard");
  return row;
}

export async function listWorkspaceWhiteboards(
  actor: Actor,
  qy: { scope?: string; q?: string; sort?: string; favorites?: string },
) {
  const scope = qy.scope === "mine" ? "mine" : "all";
  const sort = qy.sort === "name" ? "name" : "updated";
  const favoritesOnly = qy.favorites === "1" || qy.favorites === "true";
  const search = (qy.q ?? "").trim();

  const params: unknown[] = [actor.workspaceId, actor.id];
  let sql = `
    select w.id, w.name, w.version, w.template_key, w.created_by, w.updated_by, w.updated_at, w.created_at,
           m.display_name as created_by_name,
           exists(
             select 1 from workspace_whiteboard_favorites f
              where f.whiteboard_id=w.id and f.member_id=$2
           ) as favorited
      from workspace_whiteboards w
      left join members m on m.id = w.created_by
     where w.workspace_id=$1`;

  if (scope === "mine") {
    sql += ` and w.created_by=$2`;
  }
  if (favoritesOnly) {
    sql += ` and exists(
      select 1 from workspace_whiteboard_favorites f
       where f.whiteboard_id=w.id and f.member_id=$2
    )`;
  }
  if (search) {
    params.push(`%${search.replace(/[%_]/g, "\\$&")}%`);
    sql += ` and w.name ilike $${params.length} escape '\\'`;
  }
  sql +=
    sort === "name"
      ? ` order by lower(w.name), w.created_at`
      : ` order by w.updated_at desc, w.created_at desc`;

  const items = await q(pool(), sql, params);

  const recents = await q(
    pool(),
    `select w.id, w.name, w.updated_at, w.template_key
       from workspace_whiteboards w
      where w.workspace_id=$1
      order by w.updated_at desc
      limit 8`,
    [actor.workspaceId],
  );

  const favs = await q(
    pool(),
    `select w.id, w.name, w.updated_at, w.template_key
       from workspace_whiteboard_favorites f
       join workspace_whiteboards w on w.id = f.whiteboard_id
      where f.member_id=$1 and w.workspace_id=$2
      order by f.created_at desc
      limit 20`,
    [actor.id, actor.workspaceId],
  );

  return {
    items: items.map((r) => boardDto(r, { includeScene: false })),
    favorites: favs,
    recents,
    templates: (Object.keys(WHITEBOARD_TEMPLATE_META) as WhiteboardTemplateKey[]).map((key) => ({
      key,
      name: WHITEBOARD_TEMPLATE_META[key].name,
      description_key: WHITEBOARD_TEMPLATE_META[key].descriptionKey,
      tone: WHITEBOARD_TEMPLATE_META[key].tone,
    })),
  };
}

function sceneElementCount(scene: unknown): number {
  const els = (scene as { elements?: unknown })?.elements;
  return Array.isArray(els) ? els.filter((e: any) => e && !e.isDeleted).length : 0;
}

export async function getWorkspaceWhiteboard(actor: Actor, boardId: string) {
  let row = await requireBoard(pool(), actor, boardId);
  // Older template boards may have been saved empty or with a sparse seed —
  // refresh once from the current starter scene so Org Chart etc. look complete.
  const key = row.template_key as WhiteboardTemplateKey | null;
  if (key && sceneElementCount(row.scene) < 8) {
    const fresh = sceneForTemplate(key);
    row = await one(
      pool(),
      `update workspace_whiteboards
          set scene=$2::jsonb, version = version + 1, updated_at=now()
        where id=$1
        returning *, (select display_name from members where id=created_by) as created_by_name`,
      [boardId, JSON.stringify(fresh)],
    );
  }
  const fav = await maybeOne(
    pool(),
    `select 1 from workspace_whiteboard_favorites where whiteboard_id=$1 and member_id=$2`,
    [boardId, actor.id],
  );
  return boardDto(row, { includeScene: true, favorited: Boolean(fav) });
}

export async function createWorkspaceWhiteboard(actor: Actor, input: unknown) {
  const d = parse(workspaceWhiteboardCreateSchema, input);
  const templateKey = d.template_key ?? null;
  const defaultName = templateKey ? WHITEBOARD_TEMPLATE_META[templateKey].name : "Untitled Whiteboard";
  let name = (d.name ?? defaultName).trim();

  return tx(async (c) => {
    const count = await one(
      c,
      `select count(*)::int as n from workspace_whiteboards where workspace_id=$1`,
      [actor.workspaceId],
    );
    if (count.n >= WHITEBOARD_MAX_PER_WORKSPACE) {
      throw invalid(`A workspace can have at most ${WHITEBOARD_MAX_PER_WORKSPACE} whiteboards.`, {
        fields: { name: "Limit reached" },
      });
    }

    // Unique name: append " 2", " 3", … if needed.
    let candidate = name;
    for (let i = 2; i < 50; i++) {
      const clash = await maybeOne(
        c,
        `select 1 from workspace_whiteboards where workspace_id=$1 and lower(name)=lower($2)`,
        [actor.workspaceId, candidate],
      );
      if (!clash) break;
      candidate = `${name} ${i}`;
    }
    name = candidate;

    const scene = sceneForTemplate(templateKey);
    const row = await one(
      c,
      `insert into workspace_whiteboards (workspace_id, name, scene, template_key, created_by, updated_by)
       values ($1,$2,$3::jsonb,$4,$5,$5) returning *`,
      [actor.workspaceId, name, JSON.stringify(scene), templateKey, actor.id],
    );
    const withName = { ...row, created_by_name: actor.displayName };
    await logActivity(c, actor, {
      action: "workspace.whiteboard_created",
      entityType: "workspace_whiteboard",
      entityId: row.id,
      newValues: { name: row.name, template_key: templateKey },
    });
    return boardDto(withName, { includeScene: true, favorited: false });
  });
}

export async function updateWorkspaceWhiteboard(actor: Actor, boardId: string, input: unknown) {
  const d = parse(workspaceWhiteboardUpdateSchema, input);
  return tx(async (c) => {
    const row = await requireBoard(c, actor, boardId, true);
    checkVersion(row.version, d.expected_version, "whiteboard");

    if (d.name !== undefined && d.name.toLowerCase() !== String(row.name).toLowerCase()) {
      const clash = await maybeOne(
        c,
        `select 1 from workspace_whiteboards where workspace_id=$1 and lower(name)=lower($2) and id<>$3`,
        [actor.workspaceId, d.name, boardId],
      );
      if (clash) throw conflict("A whiteboard with that name already exists.", "duplicate_name");
    }

    const updated = await one(
      c,
      `update workspace_whiteboards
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
      action: "workspace.whiteboard_updated",
      entityType: "workspace_whiteboard",
      entityId: boardId,
      newValues: { version: updated.version, name: updated.name },
    });

    const fav = await maybeOne(
      c,
      `select 1 from workspace_whiteboard_favorites where whiteboard_id=$1 and member_id=$2`,
      [boardId, actor.id],
    );
    return boardDto(
      { ...updated, created_by_name: row.created_by_name },
      { includeScene: true, favorited: Boolean(fav) },
    );
  });
}

export async function renameWorkspaceWhiteboard(actor: Actor, boardId: string, input: unknown) {
  const d = parse(workspaceWhiteboardRenameSchema, input);
  return tx(async (c) => {
    const row = await requireBoard(c, actor, boardId, true);
    if (d.name.toLowerCase() !== String(row.name).toLowerCase()) {
      const clash = await maybeOne(
        c,
        `select 1 from workspace_whiteboards where workspace_id=$1 and lower(name)=lower($2) and id<>$3`,
        [actor.workspaceId, d.name, boardId],
      );
      if (clash) throw conflict("A whiteboard with that name already exists.", "duplicate_name");
    }
    const updated = await one(
      c,
      `update workspace_whiteboards
          set name=$2, version = version + 1, updated_by=$3, updated_at=now()
        where id=$1
        returning *`,
      [boardId, d.name, actor.id],
    );
    await logActivity(c, actor, {
      action: "workspace.whiteboard_renamed",
      entityType: "workspace_whiteboard",
      entityId: boardId,
      newValues: { name: updated.name },
    });
    const fav = await maybeOne(
      c,
      `select 1 from workspace_whiteboard_favorites where whiteboard_id=$1 and member_id=$2`,
      [boardId, actor.id],
    );
    return boardDto(updated, { includeScene: false, favorited: Boolean(fav) });
  });
}

export async function deleteWorkspaceWhiteboard(actor: Actor, boardId: string) {
  return tx(async (c) => {
    const row = await requireBoard(c, actor, boardId, true);
    await c.query(`delete from workspace_whiteboards where id=$1`, [boardId]);
    await logActivity(c, actor, {
      action: "workspace.whiteboard_deleted",
      entityType: "workspace_whiteboard",
      entityId: boardId,
      oldValues: { name: row.name },
    });
    return { ok: true };
  });
}

export async function duplicateWorkspaceWhiteboard(actor: Actor, boardId: string) {
  return tx(async (c) => {
    const row = await requireBoard(c, actor, boardId, true);
    const count = await one(
      c,
      `select count(*)::int as n from workspace_whiteboards where workspace_id=$1`,
      [actor.workspaceId],
    );
    if (count.n >= WHITEBOARD_MAX_PER_WORKSPACE) {
      throw invalid(`A workspace can have at most ${WHITEBOARD_MAX_PER_WORKSPACE} whiteboards.`, {
        fields: { name: "Limit reached" },
      });
    }

    const baseName = `${row.name} (copy)`;
    let candidate = baseName;
    for (let i = 2; i < 50; i++) {
      const clash = await maybeOne(
        c,
        `select 1 from workspace_whiteboards where workspace_id=$1 and lower(name)=lower($2)`,
        [actor.workspaceId, candidate],
      );
      if (!clash) break;
      candidate = `${row.name} (copy ${i})`;
    }

    const created = await one(
      c,
      `insert into workspace_whiteboards (workspace_id, name, scene, template_key, created_by, updated_by)
       values ($1,$2,$3::jsonb,$4,$5,$5) returning *`,
      [actor.workspaceId, candidate, JSON.stringify(row.scene ?? {}), row.template_key, actor.id],
    );
    await logActivity(c, actor, {
      action: "workspace.whiteboard_duplicated",
      entityType: "workspace_whiteboard",
      entityId: created.id,
      newValues: { name: created.name, from: boardId },
    });
    return boardDto(
      { ...created, created_by_name: actor.displayName },
      { includeScene: false, favorited: false },
    );
  });
}

export async function favoriteWorkspaceWhiteboard(actor: Actor, boardId: string) {
  await requireBoard(pool(), actor, boardId);
  await pool().query(
    `insert into workspace_whiteboard_favorites (member_id, whiteboard_id) values ($1,$2) on conflict do nothing`,
    [actor.id, boardId],
  );
  return { ok: true, favorited: true };
}

export async function unfavoriteWorkspaceWhiteboard(actor: Actor, boardId: string) {
  await requireBoard(pool(), actor, boardId);
  await pool().query(`delete from workspace_whiteboard_favorites where member_id=$1 and whiteboard_id=$2`, [
    actor.id,
    boardId,
  ]);
  return { ok: true, favorited: false };
}

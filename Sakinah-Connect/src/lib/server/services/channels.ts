// Channels — ClickUp-style chat for Team Space: channels, DMs, threads, reactions, unread counts, live events.
//
// Visibility ($1 = workspace, $2 = actor):
//   DM               -> participants only (no admin override; DMs are private).
//   private channel  -> its members (+ Super Admin).
//   public channel   -> unscoped: everyone; scoped to a department / team / project: people in that scope
//                       (projects via projectVisibilityExistsSql), its members and creator, plus moderators
//                       (Super Admin, department admins, sprint admins) — the same rule Sparks uses.
// Channel management (create / edit name-topic-privacy / archive / add or remove members) is Super Admin only.
// Everyone else may only mute or unmute a conversation for themselves (muted = no unread badge).
// Messages: only the author edits; author or Super Admin deletes (admins never act inside DMs).
// Live updates: an in-process event bus feeds a Server-Sent Events stream (GET /channels/stream);
// each event is re-checked against the listener's access before it is sent. Clients fall back to polling.
import { EventEmitter } from "node:events";
import { z } from "zod";
import { maybeOne, one, pool, q, tx } from "../db";
import type { Actor } from "../auth";
import { conflict, forbidden, invalid, notFound, parse } from "../errors";
import { canViewProject, projectVisibilityExistsSql } from "../authz";
import { logActivity, notify } from "../core";
import { isSuperAdmin } from "../../shared/roles";
import { canUseAllMention, parseMentions, type MentionPerson } from "../../shared/channel-mentions";

type DB = Parameters<typeof q>[0];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DM_MAX_PEOPLE = 8;

// ------------------------------------------------------------------ live event bus
export type ChannelEvent = { workspaceId: string; channelId: string; type: "message" | "reaction" | "channel"; parentId?: string | null };
const g = globalThis as unknown as { __sakinahChannelBus?: EventEmitter };
export const channelBus: EventEmitter = g.__sakinahChannelBus ?? (g.__sakinahChannelBus = new EventEmitter());
channelBus.setMaxListeners(0);
function emit(e: ChannelEvent) {
  channelBus.emit("evt", e);
}

// ------------------------------------------------------------------ access helpers
async function isModerator(db: DB, actor: Actor): Promise<boolean> {
  if (isSuperAdmin(actor.role)) return true;
  const r = await maybeOne(
    db,
    `select 1 as ok where exists (select 1 from department_members where member_id=$1 and is_admin)
                       or exists (select 1 from sprint_admins where member_id=$1)`,
    [actor.id],
  );
  return !!r;
}

/** Boolean SQL over alias `c` (channels). Params: $1 workspace id, $2 actor id. */
function accessSql(sa: boolean, mod: boolean): string {
  const member = `exists (select 1 from channel_members cm where cm.channel_id = c.id and cm.member_id = $2)`;
  const scoped = mod
    ? "true"
    : `(
        (c.department_id is null and c.team_id is null and c.project_id is null)
        or c.created_by = $2
        or ${member}
        or exists (select 1 from department_members dpm where dpm.department_id = c.department_id and dpm.member_id = $2)
        or exists (select 1 from team_members tmm where tmm.team_id = c.team_id and tmm.member_id = $2)
        or exists (select 1 from projects p where p.id = c.project_id and p.deleted_at is null and ${projectVisibilityExistsSql("$2")})
      )`;
  return `c.workspace_id = $1 and c.archived_at is null and (
    (c.kind = 'dm' and ${member})
    or (c.kind = 'channel' and c.visibility = 'private' and ${sa ? "true" : member})
    or (c.kind = 'channel' and c.visibility = 'public' and ${scoped})
  )`;
}

async function ctxFor(db: DB, actor: Actor) {
  return { sa: isSuperAdmin(actor.role), mod: await isModerator(db, actor) };
}

async function getChannel(db: DB, actor: Actor, id: string) {
  if (!UUID.test(id)) throw notFound("Channel");
  const { sa, mod } = await ctxFor(db, actor);
  const row = await maybeOne(db, `select c.* from channels c where c.id = $3 and ${accessSql(sa, mod)}`, [actor.workspaceId, actor.id, id]);
  if (!row) throw notFound("Channel");
  return { row, sa, mod };
}

export async function canAccessChannel(actor: Actor, channelId: string): Promise<boolean> {
  try {
    await getChannel(pool(), actor, channelId);
    return true;
  } catch {
    return false;
  }
}

function canManage(c: { kind: string }, sa: boolean) {
  return c.kind === "channel" && sa;
}

function requireChannelAdmin(actor: Actor) {
  if (!isSuperAdmin(actor.role)) throw forbidden("Only the Super Admin can manage channels.", "channel_manage_forbidden");
}

// ------------------------------------------------------------------ defaults
async function ensureDefaults(workspaceId: string) {
  const db = pool();
  const has = await maybeOne(db, `select 1 from channels where workspace_id=$1 and is_default limit 1`, [workspaceId]);
  if (has) return;
  await db.query(
    `insert into channels (workspace_id, kind, name, topic, visibility, is_default) values
       ($1,'channel','General','Announcements and conversation for everyone','public',true),
       ($1,'channel','Welcome','Say hello and introduce yourself','public',true)
     on conflict do nothing`,
    [workspaceId],
  );
}

// ------------------------------------------------------------------ list
async function scopesFor(db: DB, actor: Actor) {
  const sa = isSuperAdmin(actor.role);
  const departments = sa
    ? await q(db, `select id, name from departments where workspace_id=$1 and archived_at is null order by lower(name) limit 100`, [actor.workspaceId])
    : await q(db, `select d.id, d.name from departments d join department_members dm on dm.department_id=d.id and dm.member_id=$2 where d.workspace_id=$1 and d.archived_at is null order by lower(d.name) limit 100`, [actor.workspaceId, actor.id]);
  const teams = sa
    ? await q(db, `select id, name from teams where workspace_id=$1 and archived_at is null order by lower(name) limit 100`, [actor.workspaceId])
    : await q(db, `select t.id, t.name from teams t join team_members tm on tm.team_id=t.id and tm.member_id=$2 where t.workspace_id=$1 and t.archived_at is null order by lower(t.name) limit 100`, [actor.workspaceId, actor.id]);
  const projects = await q(
    db,
    `select p.id, p.name from projects p where p.workspace_id=$1 and p.deleted_at is null and p.archived_at is null ${sa ? "" : `and ${projectVisibilityExistsSql("$2")}`} order by lower(p.name) limit 100`,
    sa ? [actor.workspaceId] : [actor.workspaceId, actor.id],
  );
  return { departments, teams, projects };
}

const MENTIONS = `(select count(distinct m.id)::int from messages m
   join message_mentions mm on mm.message_id = m.id and mm.member_id = $2
  where m.channel_id = c.id and m.deleted_at is null and m.author_id <> $2
    and m.created_at > coalesce((select r.last_read_at from channel_reads r where r.channel_id = c.id and r.member_id = $2), '-infinity'::timestamptz)
    and (mm.via = 'name' or (mm.via = 'all' and not exists (select 1 from channel_mutes mu where mu.channel_id = c.id and mu.member_id = $2))))`;

const UNREAD = `(select count(*)::int from messages m
   where m.channel_id = c.id and m.parent_id is null and m.deleted_at is null and m.author_id <> $2
     and m.created_at > coalesce((select r.last_read_at from channel_reads r where r.channel_id = c.id and r.member_id = $2), '-infinity'::timestamptz))`;

export async function listChannels(actor: Actor) {
  await ensureDefaults(actor.workspaceId);
  const db = pool();
  const { sa, mod } = await ctxFor(db, actor);
  const rows = await q(
    db,
    `select c.id, c.kind, c.name, c.topic, c.visibility, c.is_default, c.created_by,
            c.department_id, d.name as department_name, c.team_id, t.name as team_name, c.project_id, pr.name as project_name,
            case when exists (select 1 from channel_mutes mu where mu.channel_id = c.id and mu.member_id = $2) then 0 else ${UNREAD} end as unread,
            exists (select 1 from channel_mutes mu where mu.channel_id = c.id and mu.member_id = $2) as muted,
            ${MENTIONS} as mention_count,
            (select max(m.created_at) from messages m where m.channel_id = c.id and m.deleted_at is null) as last_message_at
       from channels c
       left join departments d on d.id = c.department_id
       left join teams t on t.id = c.team_id
       left join projects pr on pr.id = c.project_id
      where ${accessSql(sa, mod)}
      order by c.is_default desc, lower(coalesce(c.name, '')), c.created_at`,
    [actor.workspaceId, actor.id],
  );
  const memberIds = rows.filter((r) => r.kind === "dm" || r.visibility === "private").map((r) => r.id);
  const peopleRows = memberIds.length
    ? await q(db, `select cm.channel_id, m.id, m.display_name from channel_members cm join members m on m.id = cm.member_id where cm.channel_id = any($1::uuid[]) order by m.display_name`, [memberIds])
    : [];
  const of = (id: string) => peopleRows.filter((p) => p.channel_id === id).map((p) => ({ id: p.id, display_name: p.display_name }));
  const channels = rows
    .filter((r) => r.kind === "channel")
    .map((r) => ({
      id: r.id,
      name: r.name,
      topic: r.topic,
      visibility: r.visibility,
      is_default: r.is_default,
      scope: r.department_id ? { kind: "department", name: r.department_name } : r.team_id ? { kind: "team", name: r.team_name } : r.project_id ? { kind: "project", name: r.project_name } : null,
      unread: r.unread,
      muted: !!r.muted,
      mention_count: r.mention_count,
      last_message_at: r.last_message_at,
      can_manage: sa,
      members: r.visibility === "private" ? of(r.id) : [],
    }));
  const dms = rows
    .filter((r) => r.kind === "dm")
    .map((r) => ({
      id: r.id,
      members: of(r.id),
      unread: r.unread,
      muted: !!r.muted,
      mention_count: r.mention_count,
      last_message_at: r.last_message_at,
    }))
    .sort((a, b) => String(b.last_message_at ?? "").localeCompare(String(a.last_message_at ?? "")));
  const people = await q(db, `select id, display_name from members where workspace_id=$1 and state='active' order by display_name`, [actor.workspaceId]);
  return { channels, dms, people, can_manage_channels: sa, can_moderate: sa, scopes: await scopesFor(db, actor) };
}

// ------------------------------------------------------------------ channels
const createSchema = z
  .object({
    name: z.string().trim().min(1, "Give the channel a name.").max(80),
    topic: z.string().trim().max(250).optional(),
    visibility: z.enum(["public", "private"]).optional(),
    department_id: z.string().uuid().nullable().optional(),
    team_id: z.string().uuid().nullable().optional(),
    project_id: z.string().uuid().nullable().optional(),
    member_ids: z.array(z.string().uuid()).max(200).optional(),
  })
  .strict()
  .refine((d) => [d.department_id, d.team_id, d.project_id].filter(Boolean).length <= 1, { message: "Pick one scope for a channel." })
  .refine((d) => d.visibility !== "private" || ![d.department_id, d.team_id, d.project_id].some(Boolean), { message: "Private channels are shared by adding people, not by scope." });

async function activeMemberIds(db: DB, workspaceId: string, ids: string[]) {
  if (!ids.length) return [];
  const rows = await q(db, `select id from members where workspace_id=$1 and state='active' and id = any($2::uuid[])`, [workspaceId, ids]);
  if (rows.length !== ids.length) throw invalid("Some people were not found in this workspace.");
  return rows.map((r) => r.id as string);
}

export async function createChannel(actor: Actor, input: unknown) {
  requireChannelAdmin(actor);
  const d = parse(createSchema, input);
  const db = pool();
  const sa = isSuperAdmin(actor.role);
  if (d.department_id) {
    const ok = await maybeOne(db, `select 1 from departments x where x.id=$1 and x.workspace_id=$2 and x.archived_at is null and ($3::boolean or exists (select 1 from department_members dm where dm.department_id=x.id and dm.member_id=$4))`, [d.department_id, actor.workspaceId, sa, actor.id]);
    if (!ok) throw forbidden("You can only share a channel with a department you belong to.", "channel_scope_forbidden");
  }
  if (d.team_id) {
    const ok = await maybeOne(db, `select 1 from teams x where x.id=$1 and x.workspace_id=$2 and x.archived_at is null and ($3::boolean or exists (select 1 from team_members tm where tm.team_id=x.id and tm.member_id=$4))`, [d.team_id, actor.workspaceId, sa, actor.id]);
    if (!ok) throw forbidden("You can only share a channel with a team you belong to.", "channel_scope_forbidden");
  }
  if (d.project_id) {
    const ok = await maybeOne(db, `select 1 from projects where id=$1 and workspace_id=$2 and deleted_at is null`, [d.project_id, actor.workspaceId]);
    if (!ok || !(await canViewProject(db, actor, d.project_id))) throw forbidden("You can only share a channel with a project you can see.", "channel_scope_forbidden");
  }
  const taken = await maybeOne(db, `select 1 from channels where workspace_id=$1 and kind='channel' and archived_at is null and lower(name)=lower($2)`, [actor.workspaceId, d.name]);
  if (taken) throw conflict("A channel with that name already exists.", "channel_name_taken");
  const extra = (d.visibility === "private" ? await activeMemberIds(db, actor.workspaceId, [...new Set(d.member_ids ?? [])].filter((x) => x !== actor.id)) : []);
  const id = await tx(async (c) => {
    const row = await one(
      c,
      `insert into channels (workspace_id, kind, name, topic, visibility, department_id, team_id, project_id, created_by)
       values ($1,'channel',$2,$3,$4,$5,$6,$7,$8) returning id`,
      [actor.workspaceId, d.name, d.topic ?? "", d.visibility ?? "public", d.department_id ?? null, d.team_id ?? null, d.project_id ?? null, actor.id],
    );
    await c.query(`insert into channel_members (channel_id, member_id, role) values ($1,$2,'admin')`, [row.id, actor.id]);
    for (const m of extra) await c.query(`insert into channel_members (channel_id, member_id) values ($1,$2) on conflict do nothing`, [row.id, m]);
    await logActivity(c, actor, { action: "channel.created", entityType: "channel", entityId: row.id, newValues: { name: d.name, visibility: d.visibility ?? "public" } });
    return row.id as string;
  });
  emit({ workspaceId: actor.workspaceId, channelId: id, type: "channel" });
  return { id, name: d.name };
}

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    topic: z.string().trim().max(250).optional(),
    visibility: z.enum(["public", "private"]).optional(),
  })
  .strict()
  .refine((d) => d.name !== undefined || d.topic !== undefined || d.visibility !== undefined, { message: "Nothing to update." });

export async function updateChannel(actor: Actor, id: string, input: unknown) {
  const d = parse(updateSchema, input);
  const db = pool();
  const { row, sa } = await getChannel(db, actor, id);
  if (!canManage(row, sa)) throw forbidden("Only the Super Admin can manage channels.", "channel_manage_forbidden");
  if (d.name && d.name.toLowerCase() !== String(row.name).toLowerCase()) {
    const taken = await maybeOne(db, `select 1 from channels where workspace_id=$1 and kind='channel' and archived_at is null and lower(name)=lower($2) and id<>$3`, [actor.workspaceId, d.name, id]);
    if (taken) throw conflict("A channel with that name already exists.", "channel_name_taken");
  }
  await db.query(
    `update channels set name=coalesce($2,name), topic=coalesce($3,topic), visibility=coalesce($4,visibility), version=version+1, updated_at=now() where id=$1`,
    [id, d.name ?? null, d.topic ?? null, d.visibility ?? null],
  );
  emit({ workspaceId: actor.workspaceId, channelId: id, type: "channel" });
  return { ok: true };
}

export async function archiveChannel(actor: Actor, id: string) {
  const db = pool();
  const { row, sa } = await getChannel(db, actor, id);
  if (!canManage(row, sa)) throw forbidden("Only the Super Admin can manage channels.", "channel_manage_forbidden");
  if (row.is_default) throw forbidden("The default General and Welcome channels cannot be deleted.", "channel_default_protected");
  await tx(async (c) => {
    await c.query(`update channels set archived_at=now(), archived_by=$2, updated_at=now() where id=$1`, [id, actor.id]);
    await logActivity(c, actor, { action: "channel.archived", entityType: "channel", entityId: id, oldValues: { name: row.name } });
  });
  emit({ workspaceId: actor.workspaceId, channelId: id, type: "channel" });
  return { ok: true };
}

const membersSchema = z.object({ member_ids: z.array(z.string().uuid()).min(1).max(200) }).strict();
export async function addChannelMembers(actor: Actor, id: string, input: unknown) {
  const d = parse(membersSchema, input);
  const db = pool();
  const { row, sa } = await getChannel(db, actor, id);
  if (!canManage(row, sa)) throw forbidden("Only the Super Admin can manage channels.", "channel_manage_forbidden");
  if (row.visibility !== "private") throw invalid("Public channels are open to everyone who can see them.");
  const ids = await activeMemberIds(db, actor.workspaceId, [...new Set(d.member_ids)]);
  for (const m of ids) await db.query(`insert into channel_members (channel_id, member_id) values ($1,$2) on conflict do nothing`, [id, m]);
  emit({ workspaceId: actor.workspaceId, channelId: id, type: "channel" });
  return { ok: true, added: ids.length };
}

export async function removeChannelMembers(actor: Actor, id: string, input: unknown) {
  const d = parse(membersSchema, input);
  const db = pool();
  const { row, sa } = await getChannel(db, actor, id);
  if (!canManage(row, sa)) throw forbidden("Only the Super Admin can manage channels.", "channel_manage_forbidden");
  if (row.kind !== "channel" || row.visibility !== "private") throw invalid("Members can only be removed from a private channel.");
  const ids = [...new Set(d.member_ids)];
  await db.query(`delete from channel_members where channel_id=$1 and member_id = any($2::uuid[])`, [id, ids]);
  emit({ workspaceId: actor.workspaceId, channelId: id, type: "channel" });
  return { ok: true, removed: ids.length };
}

const muteSchema = z.object({ muted: z.boolean() }).strict();
/** Per-user mute: hides unread badges and notifications for this conversation only. */
export async function muteChannel(actor: Actor, id: string, input: unknown) {
  const d = parse(muteSchema, input);
  const db = pool();
  await getChannel(db, actor, id);
  if (d.muted) {
    await db.query(`insert into channel_mutes (channel_id, member_id) values ($1,$2) on conflict do nothing`, [id, actor.id]);
  } else {
    await db.query(`delete from channel_mutes where channel_id=$1 and member_id=$2`, [id, actor.id]);
  }
  return { ok: true, muted: d.muted };
}

// ------------------------------------------------------------------ direct messages
const dmSchema = z.object({ member_ids: z.array(z.string().uuid()).max(DM_MAX_PEOPLE - 1) }).strict();

/** Find or create the DM for exactly these people (+ me). An empty list is a note-to-self. */
export async function openDm(actor: Actor, input: unknown) {
  const d = parse(dmSchema, input);
  const db = pool();
  const others = [...new Set(d.member_ids)].filter((x) => x !== actor.id);
  await activeMemberIds(db, actor.workspaceId, others);
  const ids = [...others, actor.id].sort();
  const key = ids.join(",");
  const existing = await maybeOne(db, `select id from channels where workspace_id=$1 and kind='dm' and dm_key=$2`, [actor.workspaceId, key]);
  if (existing) return { id: existing.id as string, created: false };
  const id = await tx(async (c) => {
    const row = await one(c, `insert into channels (workspace_id, kind, visibility, dm_key, created_by) values ($1,'dm','private',$2,$3) on conflict do nothing returning id`, [actor.workspaceId, key, actor.id]).catch(() => null);
    if (!row) return null;
    for (const m of ids) await c.query(`insert into channel_members (channel_id, member_id) values ($1,$2)`, [row.id, m]);
    return row.id as string;
  });
  if (!id) {
    const again = await one(db, `select id from channels where workspace_id=$1 and kind='dm' and dm_key=$2`, [actor.workspaceId, key]);
    return { id: again.id as string, created: false };
  }
  emit({ workspaceId: actor.workspaceId, channelId: id, type: "channel" });
  return { id, created: true };
}


async function audienceMembers(db: DB, ch: any): Promise<MentionPerson[]> {
  if (ch.kind === "dm" || ch.visibility === "private") {
    return q(db, `select m.id, m.display_name from channel_members cm join members m on m.id = cm.member_id and m.state = 'active' where cm.channel_id = $1 order by m.display_name`, [ch.id]);
  }
  if (ch.department_id) {
    return q(db, `select m.id, m.display_name from department_members dm join members m on m.id = dm.member_id and m.state = 'active' where dm.department_id = $1 order by m.display_name`, [ch.department_id]);
  }
  if (ch.team_id) {
    return q(db, `select m.id, m.display_name from team_members tm join members m on m.id = tm.member_id and m.state = 'active' where tm.team_id = $1 order by m.display_name`, [ch.team_id]);
  }
  if (ch.project_id) {
    return q(db, `select m.id, m.display_name from project_members pm join members m on m.id = pm.member_id and m.state = 'active' where pm.project_id = $1 order by m.display_name`, [ch.project_id]);
  }
  return q(db, `select id, display_name from members where workspace_id = $1 and state = 'active' order by display_name`, [ch.workspace_id]);
}

/** Persist mention rows and fan out inbox notifications. Returns the parsed mention set. */
async function writeMentions(db: DB, actor: Actor, ch: any, messageId: string, body: string, parentId: string | null, previous: Set<string> = new Set()) {
  const allowAll = canUseAllMention(ch.kind, isSuperAdmin(actor.role));
  const people = await audienceMembers(db, ch);
  const parsed = parseMentions(body, people, { allowAll });
  await db.query(`delete from message_mentions where message_id = $1`, [messageId]);
  const allRecipients = parsed.all ? people.map((p) => p.id).filter((id) => id !== actor.id) : [];
  for (const id of allRecipients) {
    await db.query(`insert into message_mentions (message_id, member_id, via) values ($1,$2,'all') on conflict do nothing`, [messageId, id]);
  }
  const direct = parsed.member_ids.filter((id) => id !== actor.id);
  for (const id of direct) {
    await db.query(`insert into message_mentions (message_id, member_id, via) values ($1,$2,'name') on conflict do nothing`, [messageId, id]);
  }
  const mutedRows = await q(db, `select member_id from channel_mutes where channel_id = $1`, [ch.id]);
  const muted = new Set(mutedRows.map((r) => r.member_id as string));
  // Direct @name always notifies (even if muted). @all respects mute.
  // If a message is both @all and a direct @name, that person gets one notification: the mention.
  const freshDirect = direct.filter((id) => !previous.has(id));
  const freshPost = allRecipients.filter((id) => !muted.has(id) && !direct.includes(id) && !previous.has(id));
  const base = { channel_id: ch.id, message_id: messageId, parent_id: parentId, channel_name: ch.name ?? "", author_name: actor.displayName };
  if (ch.kind === "dm") {
    // DMs stay on the existing mention kind and wording.
    await notify(db, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: freshDirect,
      kind: "mention",
      title: `${actor.displayName} mentioned you in a direct message`,
      payload: { ...base, all: false },
      dedupe: `channel-mention:${messageId}`,
    });
    return parsed;
  }
  if (freshDirect.length) {
    await notify(db, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: freshDirect,
      kind: "channel_mention",
      title: `${actor.displayName} mentioned you in #${ch.name}`,
      payload: { ...base, all: parsed.all },
      dedupe: `channel-mention:${messageId}`,
    });
  }
  if (freshPost.length) {
    await notify(db, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: freshPost,
      kind: "channel_post",
      title: `${actor.displayName} posted in #${ch.name}`,
      payload: { ...base, all: true },
      dedupe: `channel-post:${messageId}`,
    });
  }
  return parsed;
}

// ------------------------------------------------------------------ messages
const MSG_SELECT = `
  select m.id, m.parent_id, m.body, m.author_id, a.display_name as author_name, m.created_at, m.edited_at, m.deleted_at,
         (select count(*)::int from messages r where r.parent_id = m.id and r.deleted_at is null) as reply_count,
         (select max(r.created_at) from messages r where r.parent_id = m.id and r.deleted_at is null) as last_reply_at,
         coalesce((
           select json_agg(json_build_object('emoji', x.emoji, 'count', x.n, 'mine', x.mine) order by x.first_at)
             from (select emoji, count(*)::int as n, bool_or(member_id = $2) as mine, min(created_at) as first_at
                     from message_reactions where message_id = m.id group by emoji) x
         ), '[]'::json) as reactions,
         coalesce((
           select json_build_object(
             'all', coalesce(bool_or(mm.via = 'all'), false),
             'people', coalesce((
               select json_agg(json_build_object('id', p.id, 'display_name', p.display_name) order by p.display_name)
                 from (
                   select distinct mem.id, mem.display_name
                     from message_mentions x
                     join members mem on mem.id = x.member_id
                    where x.message_id = m.id and x.via = 'name'
                 ) p
             ), '[]'::json)
           )
           from message_mentions mm where mm.message_id = m.id
         ), '{"all":false,"people":[]}'::json) as mentions
    from messages m join members a on a.id = m.author_id`;

function msgDto(r: any, actor: Actor, sa: boolean, kind: string) {
  const deleted = !!r.deleted_at;
  return {
    id: r.id as string,
    parent_id: (r.parent_id ?? null) as string | null,
    body: deleted ? "" : (r.body as string),
    author_id: r.author_id as string,
    author_name: r.author_name as string,
    created_at: r.created_at,
    edited_at: r.edited_at ?? null,
    deleted,
    reply_count: r.reply_count as number,
    last_reply_at: r.last_reply_at ?? null,
    reactions: deleted ? [] : ((r.reactions ?? []) as { emoji: string; count: number; mine: boolean }[]),
    can_edit: !deleted && r.author_id === actor.id,
    can_delete: !deleted && (r.author_id === actor.id || (sa && kind === "channel")),
    mentions: mentionDto(r, actor),
  };
}

function mentionDto(r: any, actor: Actor) {
  const raw = (r.mentions ?? { all: false, people: [] }) as { all: boolean; people: MentionPerson[] };
  const all = !!raw.all;
  const people = Array.isArray(raw.people) ? raw.people : [];
  const mentionsMe = r.author_id !== actor.id && (all || people.some((p) => p.id === actor.id));
  const tokens = r.deleted_at ? [] : parseMentions(String(r.body ?? ""), people, { allowAll: all }).tokens;
  return { all, people, mentions_me: mentionsMe, tokens };
}

export async function listMessages(actor: Actor, channelId: string, opts: { parent?: string | null } = {}) {
  const db = pool();
  const { row: ch, sa } = await getChannel(db, actor, channelId);
  let parent: ReturnType<typeof msgDto> | null = null;
  if (opts.parent) {
    if (!UUID.test(opts.parent)) throw notFound("Message");
    const p = await maybeOne(db, `${MSG_SELECT} where m.id = $3 and m.channel_id = $1 and m.parent_id is null`, [channelId, actor.id, opts.parent]);
    if (!p) throw notFound("Message");
    parent = msgDto(p, actor, sa, ch.kind);
  }
  const rows = await q(
    db,
    `${MSG_SELECT} where m.channel_id = $1 and ${opts.parent ? "m.parent_id = $3" : "m.parent_id is null"}
        and (m.deleted_at is null or exists (select 1 from messages r where r.parent_id = m.id and r.deleted_at is null))
      order by m.created_at desc limit 200`,
    opts.parent ? [channelId, actor.id, opts.parent] : [channelId, actor.id],
  );
  const mentionables = await audienceMembers(db, ch);
  const members = ch.kind === "dm" || ch.visibility === "private" ? mentionables : (ch.members ?? []);
  return {
    channel: {
      id: ch.id, kind: ch.kind, name: ch.name, topic: ch.topic, visibility: ch.visibility, is_default: ch.is_default, members,
      mentionables,
      allow_all_mention: canUseAllMention(ch.kind, sa),
    },
    parent,
    items: rows.reverse().map((r) => msgDto(r, actor, sa, ch.kind)),
  };
}

const postSchema = z.object({ body: z.string().trim().min(1, "Write a message first.").max(4000), parent_id: z.string().uuid().nullable().optional() }).strict();

export async function postMessage(actor: Actor, channelId: string, input: unknown) {
  const d = parse(postSchema, input);
  const db = pool();
  const { row: ch, sa } = await getChannel(db, actor, channelId);
  if (d.parent_id) {
    const p = await maybeOne(db, `select parent_id, deleted_at from messages where id=$1 and channel_id=$2`, [d.parent_id, channelId]);
    if (!p) throw invalid("That thread was not found in this conversation.", undefined, "thread_not_found");
    if (p.parent_id) throw invalid("Replies stay in one thread level.", undefined, "thread_too_deep");
    if (p.deleted_at) throw invalid("That message was deleted.", undefined, "thread_not_found");
  }
  const row = await tx(async (c) => {
    const m = await one(c, `insert into messages (workspace_id, channel_id, parent_id, author_id, body) values ($1,$2,$3,$4,$5) returning id`, [actor.workspaceId, channelId, d.parent_id ?? null, actor.id, d.body]);
    await c.query(`update channels set updated_at=now() where id=$1`, [channelId]);
    await c.query(
      `insert into channel_reads (channel_id, member_id, last_read_at) values ($1,$2,now())
       on conflict (channel_id, member_id) do update set last_read_at = excluded.last_read_at`,
      [channelId, actor.id],
    );
    await writeMentions(c, actor, ch, m.id as string, d.body, d.parent_id ?? null);
    return m;
  });
  emit({ workspaceId: actor.workspaceId, channelId, type: "message", parentId: d.parent_id ?? null });
  const full = await one(db, `${MSG_SELECT} where m.id = $1`, [row.id, actor.id]);
  return msgDto(full, actor, sa, ch.kind);
}

async function getMessage(db: DB, actor: Actor, id: string) {
  if (!UUID.test(id)) throw notFound("Message");
  const { sa, mod } = await ctxFor(db, actor);
  const row = await maybeOne(db, `select m.*, c.kind from messages m join channels c on c.id = m.channel_id where m.id = $3 and ${accessSql(sa, mod)}`, [actor.workspaceId, actor.id, id]);
  if (!row) throw notFound("Message");
  return { row, sa, mod };
}

const editSchema = z.object({ body: z.string().trim().min(1).max(4000) }).strict();
export async function editMessage(actor: Actor, id: string, input: unknown) {
  const d = parse(editSchema, input);
  const db = pool();
  const { row } = await getMessage(db, actor, id);
  if (row.author_id !== actor.id) throw forbidden("Only the author can edit this message.", "message_author_only");
  if (row.deleted_at) throw notFound("Message");
  const prev = await q(db, `select member_id from message_mentions where message_id = $1`, [id]);
  const previous = new Set(prev.map((r) => r.member_id as string));
  await db.query(`update messages set body=$2, edited_at=now() where id=$1`, [id, d.body]);
  const ch = await one(db, `select * from channels where id = $1`, [row.channel_id]);
  await writeMentions(db, actor, ch, id, d.body, row.parent_id ?? null, previous);
  emit({ workspaceId: actor.workspaceId, channelId: row.channel_id, type: "message", parentId: row.parent_id });
  return { ok: true };
}

export async function deleteMessage(actor: Actor, id: string) {
  const db = pool();
  const { row, sa } = await getMessage(db, actor, id);
  if (row.deleted_at) return { ok: true };
  if (!(row.author_id === actor.id || (sa && row.kind === "channel"))) throw forbidden("Only the author or an admin can delete this message.", "message_delete_forbidden");
  await db.query(`update messages set deleted_at=now(), deleted_by=$2 where id=$1`, [id, actor.id]);
  emit({ workspaceId: actor.workspaceId, channelId: row.channel_id, type: "message", parentId: row.parent_id });
  return { ok: true };
}

const emojiSchema = z.object({ emoji: z.string().trim().min(1).max(16).regex(/^\S+$/, "One emoji, no spaces.") }).strict();
/** Idempotent toggle: adding twice keeps one reaction; removing twice is a no-op. */
export async function react(actor: Actor, messageId: string, input: unknown, on: boolean) {
  const d = parse(emojiSchema, input);
  const db = pool();
  const { row } = await getMessage(db, actor, messageId);
  if (row.deleted_at) throw notFound("Message");
  if (on) await db.query(`insert into message_reactions (message_id, member_id, emoji) values ($1,$2,$3) on conflict do nothing`, [messageId, actor.id, d.emoji]);
  else await db.query(`delete from message_reactions where message_id=$1 and member_id=$2 and emoji=$3`, [messageId, actor.id, d.emoji]);
  emit({ workspaceId: actor.workspaceId, channelId: row.channel_id, type: "reaction", parentId: row.parent_id });
  const reactions = await q(
    db,
    `select emoji, count(*)::int as count, bool_or(member_id=$2) as mine from message_reactions where message_id=$1 group by emoji order by min(created_at)`,
    [messageId, actor.id],
  );
  return { reactions };
}

export async function markRead(actor: Actor, channelId: string) {
  const db = pool();
  await getChannel(db, actor, channelId);
  await db.query(
    `insert into channel_reads (channel_id, member_id, last_read_at) values ($1,$2,now())
     on conflict (channel_id, member_id) do update set last_read_at = excluded.last_read_at`,
    [channelId, actor.id],
  );
  return { ok: true };
}

// ------------------------------------------------------------------ Server-Sent Events
export function openStream(actor: Actor, signal?: AbortSignal): Response {
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (s: string) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          cleanup();
        }
      };
      const access = new Map<string, boolean>();
      const onEvt = async (e: ChannelEvent) => {
        if (e.workspaceId !== actor.workspaceId) return;
        let ok = access.get(e.channelId);
        if (ok === undefined || e.type === "channel") {
          ok = await canAccessChannel(actor, e.channelId);
          access.set(e.channelId, ok);
        }
        if (ok) send(`event: ${e.type}\ndata: ${JSON.stringify({ channel_id: e.channelId, parent_id: e.parentId ?? null })}\n\n`);
      };
      const hb = setInterval(() => send(`: ping\n\n`), 25_000);
      channelBus.on("evt", onEvt);
      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(hb);
        channelBus.off("evt", onEvt);
        try {
          controller.close();
        } catch {}
      };
      signal?.addEventListener("abort", () => cleanup());
      send(`retry: 5000\n: connected\n\n`);
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}

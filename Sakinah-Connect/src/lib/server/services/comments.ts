import type { PoolClient } from "pg";
import { tx, one, q, maybeOne, pool, Db } from "../db";
import type { Actor } from "../auth";
import { AppError, forbidden, invalid, notFound, parse } from "../errors";
import { assertWritable, logActivity, lockTask, notify, activeMembers, type TaskRow } from "../core";
import { commentCreateSchema, commentUpdateSchema } from "../../shared/validation";
import { resolveTaskId } from "../readmodels";

type MentionMember = { id: string; display_name: string; email?: string | null };

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Rewrite `@email` tokens to `@Display Name` so stored comments stay readable. */
function normalizeMentions(body: string, members: MentionMember[]) {
  let out = body;
  const withEmail = members
    .filter((m) => m.email)
    .slice()
    .sort((a, b) => (b.email!.length - a.email!.length));
  for (const m of withEmail) {
    out = out.replace(new RegExp("@" + escapeRegExp(m.email!), "gi"), "@" + m.display_name);
  }
  return out;
}

function findMentions(body: string, members: MentionMember[]) {
  const lower = body.toLowerCase();
  return members
    .filter((m) => {
      if (lower.includes(("@" + m.display_name).toLowerCase())) return true;
      if (m.email && lower.includes(("@" + m.email).toLowerCase())) return true;
      return false;
    })
    .map((m) => m.id);
}

async function fanOut(c: PoolClient, actor: Actor, task: TaskRow, commentId: string, revision: number, body: string, mentions: string[]) {
  const members = await activeMembers(c, task.workspace_id);
  const recipients = members.filter((m) => m.id !== actor.id);
  for (const r of recipients) {
    await c.query(
      `insert into comment_recipient_state (comment_id, revision, recipient_id, workspace_id, task_id) values ($1,$2,$3,$4,$5) on conflict do nothing`,
      [commentId, revision, r.id, task.workspace_id, task.id],
    );
  }
  const preview = body.length > 120 ? body.slice(0, 119) + "…" : body;
  for (const r of recipients) {
    const mentioned = mentions.includes(r.id);
    await notify(c, {
      workspaceId: task.workspace_id,
      actorId: actor.id,
      recipients: [r.id],
      kind: mentioned ? "mention" : "comment",
      taskId: task.id,
      commentId,
      commentRevision: revision,
      title: `${actor.displayName} ${mentioned ? "mentioned you on" : "commented on"} ${task.key}: ${preview}`,
      dedupe: `comment:${commentId}:${revision}`,
    });
  }
}

/** Post a comment inside an existing transaction (also used for the optional Stage-change note). */
export async function postCommentTx(
  c: PoolClient,
  actor: Actor,
  task: TaskRow,
  d: { body: string; subtask_id?: string | null; parent_comment_id?: string | null; attachment_ids?: string[] },
) {
  if (d.subtask_id) {
    const s = await maybeOne(c, `select 1 from subtasks where id=$1 and task_id=$2 and deleted_at is null`, [d.subtask_id, task.id]);
    if (!s) throw invalid("That subtask does not belong to this task.");
  }
  if (d.parent_comment_id) {
    const p = await maybeOne(c, `select 1 from comments where id=$1 and task_id=$2`, [d.parent_comment_id, task.id]);
    if (!p) throw invalid("That comment is not part of this task.");
  }
  const members = (await activeMembers(c, task.workspace_id)) as MentionMember[];
  const body = normalizeMentions(d.body, members);
  const mentions = findMentions(body, members);
  const cm = await one(c, `insert into comments (workspace_id, task_id, subtask_id, parent_comment_id, author_id) values ($1,$2,$3,$4,$5) returning *`, [task.workspace_id, task.id, d.subtask_id ?? null, d.parent_comment_id ?? null, actor.id]);
  await c.query(`insert into comment_revisions (comment_id, revision, body, mentions) values ($1,1,$2,$3)`, [cm.id, body, mentions]);
  if (d.attachment_ids?.length) {
    const r = await c.query(`update attachments set comment_id=$1 where id = any($2::uuid[]) and task_id=$3 and uploader_id=$4 and comment_id is null and deleted_at is null`, [cm.id, d.attachment_ids, task.id, actor.id]);
    if (r.rowCount !== d.attachment_ids.length) throw invalid("One or more attachments are not available to attach to this comment.");
  }
  await fanOut(c, actor, task, cm.id, 1, body, mentions);
  await logActivity(c, actor, { action: "comment.created", entityType: "comment", entityId: cm.id, projectId: task.project_id, milestoneId: task.milestone_id, taskId: task.id });
  return cm;
}

export async function createComment(actor: Actor, taskId: string, input: unknown) {
  const d = parse(commentCreateSchema, input);
  return tx(async (c) => {
    const t = await lockTask(c, actor, taskId);
    assertWritable(t);
    const cm = await postCommentTx(c, actor, t, d);
    return cm;
  });
}

export async function editComment(actor: Actor, commentId: string, input: unknown) {
  const d = parse(commentUpdateSchema, input);
  return tx(async (c) => {
    const cm = await maybeOne(c, `select * from comments where id=$1 and workspace_id=$2 for update`, [commentId, actor.workspaceId]);
    if (!cm) throw notFound("Comment");
    if (cm.deleted_at) throw new AppError(410, "comment_removed", "This comment was deleted.");
    // Authorship is immutable: nobody can rewrite another person's text.
    if (cm.author_id !== actor.id) throw forbidden("You can only edit your own comments.", "not_author");
    const t = await lockTask(c, actor, cm.task_id);
    assertWritable(t);
    const cur = await one(c, `select body from comment_revisions where comment_id=$1 and revision=$2`, [commentId, cm.current_revision]);
    if (cur.body === d.body) return cm;
    const rev = cm.current_revision + 1;
    const members = (await activeMembers(c, t.workspace_id)) as MentionMember[];
    const body = normalizeMentions(d.body, members);
    if (cur.body === body) return cm;
    const mentions = findMentions(body, members);
    await c.query(`insert into comment_revisions (comment_id, revision, body, mentions) values ($1,$2,$3,$4)`, [commentId, rev, body, mentions]);
    const row = await one(c, `update comments set current_revision=$2, edited_at=now() where id=$1 returning *`, [commentId, rev]);
    // New wording is new to every recipient again; prior revision receipts stay as history only.
    await fanOut(c, actor, t, commentId, rev, body, mentions);
    await logActivity(c, actor, { action: "comment.edited", entityType: "comment", entityId: commentId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, note: `Revision ${rev}` });
    return row;
  });
}

export async function deleteComment(actor: Actor, commentId: string) {
  return tx(async (c) => {
    const cm = await maybeOne(c, `select * from comments where id=$1 and workspace_id=$2 for update`, [commentId, actor.workspaceId]);
    if (!cm) throw notFound("Comment");
    if (cm.deleted_at) return { ok: true };
    const t = await lockTask(c, actor, cm.task_id);
    assertWritable(t);
    await c.query(`update comments set deleted_at=now(), deleted_by=$2 where id=$1`, [commentId, actor.id]);
    await logActivity(c, actor, { action: "comment.deleted", entityType: "comment", entityId: commentId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id });
    return { ok: true };
  });
}

export async function restoreComment(actor: Actor, commentId: string) {
  return tx(async (c) => {
    const cm = await maybeOne(c, `select * from comments where id=$1 and workspace_id=$2 for update`, [commentId, actor.workspaceId]);
    if (!cm || !cm.deleted_at) throw notFound("Deleted comment");
    const t = await lockTask(c, actor, cm.task_id);
    assertWritable(t);
    await c.query(`update comments set deleted_at=null, deleted_by=null where id=$1`, [commentId]);
    await logActivity(c, actor, { action: "comment.restored", entityType: "comment", entityId: commentId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id });
    return { ok: true };
  });
}

// ------------------------------------------------------------------ reading
function commentDto(r: any, me: string) {
  const deleted = !!r.deleted_at;
  return {
    id: r.id,
    task_id: r.task_id,
    subtask_id: r.subtask_id,
    subtask_title: r.subtask_title,
    parent_comment_id: r.parent_comment_id,
    author_id: r.author_id,
    author_name: r.author_name,
    created_at: r.created_at,
    edited_at: r.edited_at,
    revision: r.current_revision,
    deleted,
    deleted_at: r.deleted_at,
    deleted_by_name: r.deleted_by_name,
    body: deleted ? null : r.body,
    mine: r.author_id === me,
    attachments: deleted ? [] : r.attachments ?? [],
    // viewer-specific receipt for the current revision (only meaningful for incoming comments)
    receipt: r.author_id === me ? null : { opened_at: r.opened_at, read_at: r.read_at },
    read_by: r.author_id === me ? r.read_by ?? [] : [],
  };
}

export async function listComments(db: Db, actor: Actor, idOrKey: string, opts: { limit?: number } = {}) {
  const taskId = await resolveTaskId(db, actor, idOrKey);
  const limit = Math.min(opts.limit ?? 200, 500);
  const rows = await q(
    db,
    `select c.*, r.body, a.display_name as author_name, d.display_name as deleted_by_name, st.title as subtask_title,
            s.opened_at, s.read_at,
            (select coalesce(jsonb_agg(jsonb_build_object('id', at.id, 'name', at.name, 'mime', at.mime, 'size', at.size)), '[]'::jsonb) from attachments at where at.comment_id=c.id and at.deleted_at is null) as attachments,
            (select coalesce(jsonb_agg(jsonb_build_object('member_id', rs.recipient_id, 'name', m.display_name, 'read_at', rs.read_at) order by rs.read_at), '[]'::jsonb)
               from comment_recipient_state rs join members m on m.id=rs.recipient_id
              where rs.comment_id=c.id and rs.revision=c.current_revision and rs.read_at is not null) as read_by
       from comments c
       join comment_revisions r on r.comment_id=c.id and r.revision=c.current_revision
       join members a on a.id=c.author_id
       left join members d on d.id=c.deleted_by
       left join subtasks st on st.id=c.subtask_id
       left join comment_recipient_state s on s.comment_id=c.id and s.revision=c.current_revision and s.recipient_id=$2
      where c.task_id=$1 and c.workspace_id=$3
      order by c.created_at asc limit ${limit}`,
    [taskId, actor.id, actor.workspaceId],
  );
  return { items: rows.map((r) => commentDto(r, actor.id)) };
}

/** Lookup for deep links: reports tombstones and stale links instead of failing silently. */
export async function getCommentStatus(db: Db, actor: Actor, commentId: string) {
  const r = await maybeOne(
    db,
    `select c.id, c.task_id, c.deleted_at, c.current_revision, t.key as task_key, t.deleted_at as task_deleted_at
       from comments c join tasks t on t.id=c.task_id where c.id=$1 and c.workspace_id=$2`,
    [commentId, actor.workspaceId],
  );
  if (!r) throw notFound("Comment");
  return { id: r.id, task_id: r.task_id, task_key: r.task_key, revision: r.current_revision, removed: !!r.deleted_at || !!r.task_deleted_at };
}

/** Recipient reached the exact visible comment. Never touches read receipts. Idempotent. */
export async function openComment(actor: Actor, commentId: string, revision: number) {
  const cm = await maybeOne(pool(), `select id, deleted_at, current_revision from comments where id=$1 and workspace_id=$2`, [commentId, actor.workspaceId]);
  if (!cm) throw notFound("Comment");
  if (cm.deleted_at) throw new AppError(410, "comment_removed", "This comment was removed.");
  await pool().query(
    `update comment_recipient_state set opened_at = coalesce(opened_at, now()) where comment_id=$1 and revision=$2 and recipient_id=$3`,
    [commentId, revision, actor.id],
  );
  return { ok: true };
}

/** Explicit "Mark as read" by the recipient for one revision. Not produced by opening or dismissing notifications. */
export async function markCommentRead(actor: Actor, commentId: string, revision: number) {
  const cm = await maybeOne(pool(), `select id, author_id, deleted_at from comments where id=$1 and workspace_id=$2`, [commentId, actor.workspaceId]);
  if (!cm) throw notFound("Comment");
  if (cm.deleted_at) throw new AppError(410, "comment_removed", "This comment was removed.");
  if (cm.author_id === actor.id) throw invalid("You cannot mark your own comment as read.");
  const r = await pool().query(
    `update comment_recipient_state set read_at = coalesce(read_at, now()) where comment_id=$1 and revision=$2 and recipient_id=$3 returning read_at`,
    [commentId, revision, actor.id],
  );
  if (!r.rowCount) throw notFound("Comment revision");
  return { ok: true, read_at: r.rows[0].read_at };
}

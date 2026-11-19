import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { tx, one, q, maybeOne, pool, Db } from "../db";
import type { Actor } from "../auth";
import { AppError, invalid, notFound } from "../errors";
import { applyReviewImpact, assertWritable, logActivity, lockTask } from "../core";
import { ALLOWED_UPLOADS, LIMITS } from "../../shared/constants";
import { resolveTaskId } from "../readmodels";

export function storageDir() {
  return path.resolve(process.env.STORAGE_DIR || "./storage");
}

const EXT_TO_MIME: Record<string, string> = {};
for (const [mime, exts] of Object.entries(ALLOWED_UPLOADS)) for (const e of exts) if (!EXT_TO_MIME[e]) EXT_TO_MIME[e] = mime;

export function safeFileName(name: string) {
  // eslint-disable-next-line no-control-regex
  const base = path.basename(name.replace(/\\/g, "/")).replace(/[\u0000-\u001F\u007F"<>|:*?]/g, "_").trim();
  const n = base.slice(-200);
  return n || "file";
}

function sniffOk(mime: string, b: Buffer): boolean {
  const starts = (...bytes: number[]) => bytes.every((v, i) => b[i] === v);
  const ascii = (off: number, s: string) => b.subarray(off, off + s.length).toString("latin1") === s;
  switch (mime) {
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47);
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/gif":
      return ascii(0, "GIF8");
    case "image/webp":
      return ascii(0, "RIFF") && ascii(8, "WEBP");
    case "application/pdf":
      return ascii(0, "%PDF");
    case "application/zip":
    case "application/x-zip-compressed":
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
      return starts(0x50, 0x4b, 0x03, 0x04) || starts(0x50, 0x4b, 0x05, 0x06);
    case "application/msword":
    case "application/vnd.ms-excel":
    case "application/vnd.ms-powerpoint":
      return starts(0xd0, 0xcf, 0x11, 0xe0);
    case "audio/mpeg":
      return ascii(0, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
    case "audio/wav":
    case "audio/x-wav":
      return ascii(0, "RIFF") && ascii(8, "WAVE");
    case "video/mp4":
      return ascii(4, "ftyp");
    case "video/webm":
      return starts(0x1a, 0x45, 0xdf, 0xa3);
    default:
      // text-like: reject binary content
      return !b.subarray(0, 8192).includes(0);
  }
}

export function resolveMime(name: string, declared: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const byExt = EXT_TO_MIME[ext];
  const d = (declared || "").split(";")[0].trim().toLowerCase();
  if (d && ALLOWED_UPLOADS[d] && ALLOWED_UPLOADS[d].includes(ext)) return d;
  if (byExt && (!d || d === "application/octet-stream" || d === "text/plain" || d === "text/x-markdown" || d === "application/x-zip-compressed")) return byExt;
  throw new AppError(415, "unsupported_type", `This file type is not allowed (${d || "unknown"}, .${ext}). Allowed: images, PDF, Office documents, CSV, text, Markdown, JSON, ZIP, MP3, WAV, MP4 and WebM.`);
}

export type Upload = { name: string; type: string; bytes: Buffer };

async function writeBytes(bytes: Buffer) {
  const id = crypto.randomUUID();
  const key = path.join(String(new Date().getUTCFullYear()), id.slice(0, 2), id);
  const full = path.join(storageDir(), key);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, bytes, { mode: 0o600 });
  return key;
}

function validate(u: Upload) {
  if (!u.bytes.length) throw invalid("The file is empty.", { fields: { file: "Empty file" } });
  if (u.bytes.length > LIMITS.maxUploadBytes)
    throw new AppError(413, "file_too_large", `This file is ${(u.bytes.length / 1048576).toFixed(1)} MiB. The limit is ${LIMITS.maxUploadBytes / 1048576} MiB per file; add a reference link instead.`);
  const name = safeFileName(u.name);
  const mime = resolveMime(name, u.type);
  if (!sniffOk(mime, u.bytes)) throw new AppError(415, "content_mismatch", "The file contents do not match its type.");
  return { name, mime };
}

export async function uploadAttachment(actor: Actor, idOrKey: string, u: Upload, opts: { forComment?: boolean; confirmReopen?: boolean } = {}) {
  const { name, mime } = validate(u);
  const taskId = await resolveTaskId(pool(), actor, idOrKey);
  const checksum = crypto.createHash("sha256").update(u.bytes).digest("hex");
  // Write bytes first; remove them again if the database transaction fails (no orphaned or false-success files).
  const key = await writeBytes(u.bytes);
  try {
    return await tx(async (c) => {
      let t = await lockTask(c, actor, taskId);
      assertWritable(t);
      const evidence = !opts.forComment;
      if (evidence) t = await applyReviewImpact(c, actor, t, { integrity: true, reason: "Evidence file added", confirm: opts.confirmReopen });
      const row = await one(
        c,
        `insert into attachments (workspace_id, task_id, name, mime, size, checksum, storage_key, is_evidence, uploader_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, name, mime, size, checksum, version, is_evidence, created_at`,
        [actor.workspaceId, taskId, name, mime, u.bytes.length, checksum, key, evidence, actor.id],
      );
      await logActivity(c, actor, { action: "attachment.added", entityType: "attachment", entityId: row.id, projectId: t.project_id, milestoneId: t.milestone_id, taskId, newValues: { name, size: u.bytes.length, mime } });
      return row;
    });
  } catch (e) {
    fs.rmSync(path.join(storageDir(), key), { force: true });
    throw e;
  }
}

/** Replace a file with a new version. The previous version stays recoverable in storage. */
export async function replaceAttachment(actor: Actor, attachmentId: string, u: Upload, confirmReopen?: boolean) {
  const { name, mime } = validate(u);
  const checksum = crypto.createHash("sha256").update(u.bytes).digest("hex");
  const key = await writeBytes(u.bytes);
  try {
    return await tx(async (c) => {
      const old = await maybeOne(c, `select * from attachments where id=$1 and workspace_id=$2 and deleted_at is null for update`, [attachmentId, actor.workspaceId]);
      if (!old) throw notFound("File");
      let t = await lockTask(c, actor, old.task_id);
      assertWritable(t);
      if (old.is_evidence) t = await applyReviewImpact(c, actor, t, { integrity: true, reason: "Evidence file replaced", confirm: confirmReopen });
      await c.query(`update attachments set deleted_at=now(), deleted_by=$2 where id=$1`, [attachmentId, actor.id]);
      const row = await one(
        c,
        `insert into attachments (workspace_id, task_id, comment_id, name, mime, size, checksum, storage_key, version, replaces_id, is_evidence, uploader_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id, name, mime, size, checksum, version, is_evidence, created_at`,
        [actor.workspaceId, old.task_id, old.comment_id, name, mime, u.bytes.length, checksum, key, old.version + 1, old.id, old.is_evidence, actor.id],
      );
      await logActivity(c, actor, { action: "attachment.replaced", entityType: "attachment", entityId: row.id, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, oldValues: { name: old.name, version: old.version }, newValues: { name, version: row.version } });
      return row;
    });
  } catch (e) {
    fs.rmSync(path.join(storageDir(), key), { force: true });
    throw e;
  }
}

export async function deleteAttachment(actor: Actor, attachmentId: string, confirmReopen?: boolean) {
  return tx(async (c) => {
    const a = await maybeOne(c, `select * from attachments where id=$1 and workspace_id=$2 and deleted_at is null for update`, [attachmentId, actor.workspaceId]);
    if (!a) throw notFound("File");
    let t = await lockTask(c, actor, a.task_id);
    assertWritable(t);
    // Removing relevant evidence invalidates review; unrelated (comment) attachments do not.
    if (a.is_evidence) t = await applyReviewImpact(c, actor, t, { integrity: true, reason: "Evidence file removed", confirm: confirmReopen });
    await c.query(`update attachments set deleted_at=now(), deleted_by=$2 where id=$1`, [attachmentId, actor.id]);
    await logActivity(c, actor, { action: "attachment.deleted", entityType: "attachment", entityId: attachmentId, projectId: t.project_id, milestoneId: t.milestone_id, taskId: t.id, oldValues: { name: a.name } });
    return { ok: true };
  });
}

export async function listAttachments(db: Db, actor: Actor, idOrKey: string) {
  const taskId = await resolveTaskId(db, actor, idOrKey);
  const rows = await q(
    db,
    `select a.id, a.name, a.mime, a.size, a.checksum, a.version, a.is_evidence, a.comment_id, a.created_at,
            a.kind, a.drive_url, u.display_name as uploader_name
       from attachments a left join members u on u.id=a.uploader_id
      where a.task_id=$1 and a.workspace_id=$2 and a.deleted_at is null and a.comment_id is null order by a.created_at`,
    [taskId, actor.workspaceId],
  );
  return { items: rows, limit_bytes: LIMITS.maxUploadBytes };
}

/** Authorised read of a stored file. Never exposes the storage key. */
export async function openAttachment(db: Db, actor: Actor, attachmentId: string) {
  const a = await maybeOne(
    db,
    `select a.* from attachments a join tasks t on t.id=a.task_id join projects p on p.id=t.project_id
      where a.id=$1 and a.workspace_id=$2 and a.deleted_at is null and t.deleted_at is null and p.deleted_at is null`,
    [attachmentId, actor.workspaceId],
  );
  if (!a) throw notFound("File");
  const full = path.join(storageDir(), a.storage_key);
  if (!full.startsWith(storageDir()) || !fs.existsSync(full)) throw notFound("File");
  return { attachment: a, path: full };
}

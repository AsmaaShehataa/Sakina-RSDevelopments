import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Db, maybeOne, one, pool, q, tx } from "./db";
import { AppError, forbidden, invalid, unauthenticated } from "./errors";
import { loginSchema, forgotPasswordSchema, activateSchema, setPasswordSchema } from "../shared/validation";
import { parse } from "./errors";
import { notify } from "./core";
import type { Role, MemberState } from "../shared/constants";

function appUrl() {
  return (process.env.APP_URL || "http://localhost:3100").replace(/\/$/, "");
}

/**
 * Opt-in only: return reset_url in the forgot-password HTTP response.
 * Never enable in production — anyone who knows an email could then set that user's password.
 * Tests may set AUTH_RETURN_RESET_URL=1; local ops should use Super Admin in-app notices or server logs.
 */
function exposeResetUrl() {
  return process.env.AUTH_RETURN_RESET_URL === "1";
}

export const SESSION_COOKIE = "sb_session";
export const SESSION_TTL_MS = 14 * 24 * 3600 * 1000;
const BCRYPT_COST = process.env.NODE_ENV === "test" ? 4 : 12;

export type Actor = {
  id: string;
  workspaceId: string;
  role: Role;
  state: MemberState;
  displayName: string;
  email: string | null;
  isProtected: boolean;
  preferences: Record<string, unknown>;
  sessionId?: string;
};

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const newToken = () => crypto.randomBytes(32).toString("base64url");

export const hashPassword = (pw: string) => bcrypt.hash(pw, BCRYPT_COST);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);
// Compared against when the account does not exist, so response time doesn't reveal account existence.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_COST);

// ------------------------------------------------------------------ throttling
const attempts = new Map<string, { n: number; first: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;
function throttleKey(email: string, ip: string) {
  return `${ip}|${email}`;
}
function checkThrottle(key: string) {
  const a = attempts.get(key);
  if (a && Date.now() - a.first > WINDOW_MS) attempts.delete(key);
  const b = attempts.get(key);
  if (b && b.n >= MAX_FAILS) throw new AppError(429, "too_many_attempts", "Too many sign-in attempts. Try again in a few minutes.");
}
function recordFail(key: string) {
  const a = attempts.get(key);
  if (!a || Date.now() - a.first > WINDOW_MS) attempts.set(key, { n: 1, first: Date.now() });
  else a.n++;
}
export function resetThrottle() {
  attempts.clear();
}

// ------------------------------------------------------------------ sessions
async function createSession(db: Db, memberId: string, epoch: number, userAgent?: string) {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_TTL_MS);
  const row = await one(
    db,
    `insert into sessions (member_id, token_hash, epoch, expires_at, user_agent) values ($1,$2,$3,$4,$5) returning id`,
    [memberId, sha256(token), epoch, expires, userAgent?.slice(0, 300) ?? null],
  );
  return { token, expires, sessionId: row.id as string };
}

export async function login(input: unknown, ip: string, userAgent?: string) {
  const { email, password } = parse(loginSchema, input);
  const key = throttleKey(email, ip);
  checkThrottle(key);
  const m = await maybeOne(pool(), `select * from members where email = $1`, [email]);
  const ok = await verifyPassword(password, m?.password_hash ?? DUMMY_HASH);
  if (!m || !m.password_hash || !ok) {
    recordFail(key);
    throw new AppError(401, "invalid_credentials", "Incorrect email or password.");
  }
  if (m.state === "pending") throw new AppError(403, "membership_pending", "Your account is not activated yet.");
  if (m.state !== "active") throw new AppError(403, "membership_inactive", "Your access has been turned off. Contact the workspace Owner.");
  attempts.delete(key);
  return tx(async (c) => {
    const s = await createSession(c, m.id, m.session_epoch, userAgent);
    await c.query("update members set last_login_at = now() where id = $1", [m.id]);
    return { token: s.token, expires: s.expires, actor: rowToActor(m, s.sessionId) };
  });
}

export function rowToActor(m: any, sessionId?: string): Actor {
  return {
    id: m.id,
    workspaceId: m.workspace_id,
    role: m.role,
    state: m.state,
    displayName: m.display_name,
    email: m.email,
    isProtected: m.is_protected,
    preferences: m.preferences ?? {},
    sessionId,
  };
}

export async function actorFromToken(db: Db, token: string | undefined | null): Promise<Actor | null> {
  if (!token) return null;
  const row = await maybeOne(
    db,
    `select m.*, s.id as session_id, s.last_seen_at
       from sessions s join members m on m.id = s.member_id
      where s.token_hash = $1 and s.expires_at > now() and s.epoch = m.session_epoch and m.state = 'active'`,
    [sha256(token)],
  );
  if (!row) return null;
  if (Date.now() - new Date(row.last_seen_at).getTime() > 5 * 60 * 1000) {
    await db.query("update sessions set last_seen_at = now() where id = $1", [row.session_id]);
  }
  return rowToActor(row, row.session_id);
}

export async function logout(db: Db, token: string | undefined | null) {
  if (token) await db.query("delete from sessions where token_hash = $1", [sha256(token)]);
}

export function requireActor(actor: Actor | null): Actor {
  if (!actor) throw unauthenticated();
  return actor;
}
export function requireOwner(actor: Actor) {
  // Legacy name kept for call sites; Super Admin is the protected master admin.
  if (actor.role !== "super_admin") throw forbidden("Only the Super Admin can do that.", "owner_only");
}

/** @deprecated Prefer scoped authz. Retained as Super Admin only (no manager bypass). */
export function requireAdmin(actor: Actor) {
  if (actor.role !== "super_admin") throw forbidden("Only the Super Admin can do that.", "admin_only");
}

/** Change own password. Signs out every other session. */
export async function changeOwnPassword(actor: Actor, current: string, next: string) {
  return tx(async (c) => {
    const m = await one(c, "select * from members where id = $1 for update", [actor.id]);
    if (!m.password_hash || !(await verifyPassword(current, m.password_hash)))
      throw new AppError(422, "wrong_password", "Your current password is incorrect.");
    if (m.email && next.toLowerCase() === m.email) throw invalid("Choose a password that is not your email address.");
    const hash = await hashPassword(next);
    const epoch = m.session_epoch + 1;
    await c.query(
      "update members set password_hash=$2, session_epoch=$3, updated_at=now(), version=version+1 where id=$1",
      [actor.id, hash, epoch],
    );
    await c.query("delete from sessions where member_id=$1 and id <> $2", [actor.id, actor.sessionId ?? null]);
    if (actor.sessionId) await c.query("update sessions set epoch=$2 where id=$1", [actor.sessionId, epoch]);
  });
}

// ------------------------------------------------------------------ one-time links
export const TOKEN_TTL_MS = { activation: 72 * 3600 * 1000, reset: 24 * 3600 * 1000 } as const;

export async function peekToken(db: Db, kind: "activation" | "reset", token: string) {
  const row = await maybeOne(
    db,
    `select t.id, t.expires_at, t.used_at, m.id as member_id, m.display_name, m.state, m.email
       from member_tokens t join members m on m.id = t.member_id
      where t.token_hash = $1 and t.kind = $2`,
    [sha256(token), kind],
  );
  if (!row) throw new AppError(404, "link_invalid", "This link is not valid.");
  if (row.used_at) throw new AppError(410, "link_used", "This link has already been used.");
  if (new Date(row.expires_at).getTime() < Date.now()) throw new AppError(410, "link_expired", "This link has expired.");
  return row;
}

/** Activate a Pending membership. The typed email must match the identity the link was prepared for. */
export async function activateWithToken(token: string, input: unknown) {
  const { email, password } = parse(activateSchema, input);
  return tx(async (c) => {
    const t = await peekToken(c, "activation", token);
    if (t.state !== "pending") throw new AppError(409, "not_pending", "This membership is not waiting for activation.");
    if (!t.email || t.email !== email) throw new AppError(403, "identity_mismatch", "That email does not match the invited identity.");
    await q(c, "select 1 from member_tokens where id=$1 for update", [t.id]);
    const hash = await hashPassword(password);
    await c.query(
      "update members set password_hash=$2, state='active', session_epoch=session_epoch+1, version=version+1, updated_at=now() where id=$1",
      [t.member_id, hash],
    );
    await c.query("update member_tokens set used_at = now() where member_id = $1 and kind = 'activation' and used_at is null", [t.member_id]);
    await c.query(
      `insert into activity (workspace_id, actor_id, action, entity_type, entity_id, note)
         select workspace_id, id, 'member.activated', 'member', id, 'Membership activated' from members where id=$1`,
      [t.member_id],
    );
  });
}

export async function resetWithToken(token: string, input: unknown) {
  const { password } = parse(setPasswordSchema, input);
  return tx(async (c) => {
    const t = await peekToken(c, "reset", token);
    if (t.state !== "active") throw new AppError(409, "not_active", "This account cannot be reset.");
    const hash = await hashPassword(password);
    await c.query(
      "update members set password_hash=$2, session_epoch=session_epoch+1, version=version+1, updated_at=now() where id=$1",
      [t.member_id, hash],
    );
    await c.query("delete from sessions where member_id=$1", [t.member_id]);
    await c.query("update member_tokens set used_at = now() where member_id = $1 and kind = 'reset' and used_at is null", [t.member_id]);
    await c.query(
      `insert into activity (workspace_id, actor_id, action, entity_type, entity_id, note)
         select workspace_id, id, 'member.password_reset', 'member', id, 'Password reset via link' from members where id=$1`,
      [t.member_id],
    );
  });
}

/**
 * Self-serve forgot password.
 * - Always returns a generic success payload (does not reveal whether the email exists).
 * - Never returns reset_url unless AUTH_RETURN_RESET_URL=1 (tests / emergency only).
 * - If an active member exists, prepares a one-time reset token and notifies other Super Admins
 *   in-app (they share the link out-of-band — this workspace has no outbound email).
 * - Server logs the URL when no other Super Admin can be notified (sole-admin recovery).
 */
export type ForgotPasswordResult = {
  ok: true;
  message: string;
  /** Only present when AUTH_RETURN_RESET_URL=1 — never rely on this in production clients. */
  reset_url?: string;
  expires_at?: string;
};

export async function requestPasswordReset(input: unknown, ip: string): Promise<ForgotPasswordResult> {
  const { email } = parse(forgotPasswordSchema, input);
  const key = throttleKey(email, `forgot|${ip}`);
  checkThrottle(key);
  recordFail(key); // count every attempt toward the same window

  const generic: ForgotPasswordResult = {
    ok: true,
    message: "If that email belongs to an active account, a reset link was prepared.",
  };

  const m = await maybeOne(
    pool(),
    `select id, workspace_id, display_name, email, state, role
       from members where email=$1`,
    [email],
  );
  if (!m || m.state !== "active" || !m.email) return generic;

  return tx(async (c) => {
    await c.query(`update member_tokens set used_at=now() where member_id=$1 and kind='reset' and used_at is null`, [m.id]);
    const token = newToken();
    const expires = new Date(Date.now() + TOKEN_TTL_MS.reset);
    await c.query(
      `insert into member_tokens (member_id, kind, token_hash, expires_at, created_by) values ($1,'reset',$2,$3,$1)`,
      [m.id, sha256(token), expires],
    );
    const resetUrl = `${appUrl()}/reset/${token}`;

    const admins = await q(
      c,
      `select id from members
        where workspace_id=$1 and role='super_admin' and state='active' and id <> $2`,
      [m.workspace_id, m.id],
    );
    if (admins.length) {
      await notify(c, {
        workspaceId: m.workspace_id,
        actorId: m.id,
        recipients: admins.map((a) => a.id as string),
        kind: "password_reset_request",
        title: `${m.display_name} requested a password reset (${m.email})`,
        payload: {
          member_id: m.id,
          member_email: m.email,
          reset_url: resetUrl,
          expires_at: expires.toISOString(),
        },
        dedupe: `password-reset-req:${m.id}:${expires.toISOString().slice(0, 13)}`,
      });
    } else {
      // Sole Super Admin (or no other SA): cannot deliver in-app. Log for ops — never return to browser.
      console.info(
        `[auth] password reset prepared for ${m.email} (no other Super Admin to notify). Link (server-only): ${resetUrl}`,
      );
    }

    await c.query(
      `insert into activity (workspace_id, actor_id, action, entity_type, entity_id, note)
       values ($1,$2,'member.password_reset_requested','member',$2,'Password reset requested via forgot form')`,
      [m.workspace_id, m.id],
    );

    if (exposeResetUrl()) {
      return { ...generic, reset_url: resetUrl, expires_at: expires.toISOString() };
    }
    return generic;
  });
}

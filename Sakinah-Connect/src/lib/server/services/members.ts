import { tx, one, maybeOne, q, type Db } from "../db";
import { Actor, newToken, sha256, TOKEN_TTL_MS } from "../auth";
import { forbidden, invalid, notFound, parse, conflict } from "../errors";
import { logActivity, checkVersion, diff } from "../core";
import { memberCreateSchema, memberUpdateSchema, preferencesSchema, workspaceUpdateSchema } from "../../shared/validation";
import { memberDto } from "../readmodels";
import { canAssignRoles, canManageMembers, canManageWorkspace, isProtectedAdmin } from "../../shared/roles";
import type { Role } from "../../shared/constants";

function appUrl() {
  return (process.env.APP_URL || "http://localhost:3100").replace(/\/$/, "");
}

/** Add a Manager or Employee membership (Pending until the intended identity activates it). */
export async function createMember(actor: Actor, input: unknown) {
  const data = parse(memberCreateSchema, input);
  if (!canManageMembers(actor.role)) throw forbidden("Only Super Admins and Managers can add members.", "admin_only");
  const role: Role = (data.role as Role | undefined) ?? "employee";
  if (role === "manager" && !canAssignRoles(actor.role))
    throw forbidden("Only the Super Admin can add Managers.", "admin_only");
  return tx(async (c) => {
    if (data.email) {
      const dupe = await maybeOne(c, `select 1 from members where workspace_id=$1 and email=$2`, [actor.workspaceId, data.email]);
      if (dupe) throw conflict("A member with that email already exists.", "duplicate_email");
    }
    const m = await one(
      c,
      `insert into members (workspace_id, email, display_name, role, state) values ($1,$2,$3,$4,'pending') returning *`,
      [actor.workspaceId, data.email ?? null, data.display_name, role],
    );
    await logActivity(c, actor, {
      action: "member.created",
      entityType: "member",
      entityId: m.id,
      newValues: { display_name: m.display_name, email: m.email, role: m.role, state: "pending" },
    });
    return memberDto(m);
  });
}

export async function updateMember(actor: Actor, memberId: string, input: unknown) {
  const data = parse(memberUpdateSchema, input);
  return tx(async (c) => {
    const m = await maybeOne(c, `select * from members where id=$1 and workspace_id=$2 for update`, [memberId, actor.workspaceId]);
    if (!m) throw notFound("Member");
    if (isProtectedAdmin(m.role, m.is_protected)) throw forbidden("The Super Admin identity is protected.", "protected_owner");

    if (data.role !== undefined) {
      if (!canAssignRoles(actor.role)) throw forbidden("Only the Super Admin can change roles.", "admin_only");
    } else if (!canManageMembers(actor.role) && m.id !== actor.id) {
      throw forbidden("Only Super Admins and Managers can update other members.", "admin_only");
    }

    if (actor.role === "manager" && m.role === "manager" && m.id !== actor.id && data.state !== undefined)
      throw forbidden("Managers cannot change other Managers' access.", "admin_only");
    if (actor.role !== "super_admin" && m.id === actor.id && data.state !== undefined)
      throw forbidden("You cannot change your own access.");

    checkVersion(m.version, data.expected_version, "member");

    const next: Record<string, any> = {};
    if (data.display_name !== undefined) next.display_name = data.display_name;
    if (data.role !== undefined) next.role = data.role;
    if (data.email !== undefined) {
      if (m.state !== "pending") throw invalid("The email can only be changed while the membership is Pending.", { fields: { email: "Locked after activation" } });
      if (data.email) {
        const dupe = await maybeOne(c, `select 1 from members where workspace_id=$1 and email=$2 and id<>$3`, [actor.workspaceId, data.email, m.id]);
        if (dupe) throw conflict("A member with that email already exists.", "duplicate_email");
      }
      next.email = data.email;
    }
    let revoke = false;
    if (data.state !== undefined && data.state !== m.state) {
      if (data.state === "active" && m.state === "pending")
        throw invalid("A Pending membership becomes Active only when the invited person activates it.");
      if (data.state === "active" && m.state === "inactive") next.state = m.password_hash ? "active" : "pending";
      else if (data.state === "inactive") {
        next.state = "inactive";
        revoke = true;
      } else if (data.state === "pending") {
        throw invalid("A membership cannot be moved back to Pending.");
      }
    }
    const d = diff(m, next);
    if (!d.changed) return memberDto(m);
    const sets = Object.keys(next).map((k, i) => `${k}=$${i + 3}`);
    const row = await one(
      c,
      `update members set ${sets.join(",")}, ${revoke ? "session_epoch=session_epoch+1," : ""} version=version+1, updated_at=now() where id=$1 and workspace_id=$2 returning *`,
      [m.id, actor.workspaceId, ...Object.values(next)],
    );
    if (revoke) await c.query(`delete from sessions where member_id=$1`, [m.id]);
    if (revoke) await c.query(`update member_tokens set used_at=now() where member_id=$1 and used_at is null`, [m.id]);
    await logActivity(c, actor, {
      action: revoke ? "member.deactivated" : "member.updated",
      entityType: "member",
      entityId: m.id,
      oldValues: d.oldValues,
      newValues: d.newValues,
    });
    return memberDto(row);
  });
}

export async function prepareAccessLink(actor: Actor, memberId: string, kind: "activation" | "reset") {
  if (!canManageMembers(actor.role)) throw forbidden("Only Super Admins and Managers can prepare access links.", "admin_only");
  return tx(async (c) => {
    const m = await maybeOne(c, `select * from members where id=$1 and workspace_id=$2 for update`, [memberId, actor.workspaceId]);
    if (!m) throw notFound("Member");
    if (isProtectedAdmin(m.role, m.is_protected))
      throw forbidden("Super Admin access is managed through the verified server binding, not account administration.", "protected_owner");
    if (kind === "activation") {
      if (m.state !== "pending") throw invalid("Only Pending memberships have an activation link.");
      if (!m.email) throw invalid("Add the member's email first. The link is bound to that identity.", { fields: { email: "Required" } });
    } else if (m.state !== "active") throw invalid("Reset access is available for Active members only.");
    await c.query(`update member_tokens set used_at=now() where member_id=$1 and kind=$2 and used_at is null`, [m.id, kind]);
    const token = newToken();
    const expires = new Date(Date.now() + TOKEN_TTL_MS[kind]);
    await c.query(`insert into member_tokens (member_id, kind, token_hash, expires_at, created_by) values ($1,$2,$3,$4,$5)`, [
      m.id,
      kind,
      sha256(token),
      expires,
      actor.id,
    ]);
    await logActivity(c, actor, {
      action: `member.${kind}_link_prepared`,
      entityType: "member",
      entityId: m.id,
      note: "Link prepared; it was not sent by the system.",
    });
    const path = kind === "activation" ? "activate" : "reset";
    return { url: `${appUrl()}/${path}/${token}`, expires_at: expires.toISOString(), kind, sent: false };
  });
}

export async function updatePreferences(actor: Actor, input: unknown) {
  const data = parse(preferencesSchema, input);
  return tx(async (c) => {
    const m = await one(c, `select preferences from members where id=$1 for update`, [actor.id]);
    const prefs = { ...m.preferences, ...data, notifications: { ...(m.preferences?.notifications ?? {}), ...(data.notifications ?? {}) } };
    await c.query(`update members set preferences=$2, updated_at=now() where id=$1`, [actor.id, JSON.stringify(prefs)]);
    return prefs;
  });
}

export async function updateWorkspace(actor: Actor, input: unknown) {
  if (!canManageWorkspace(actor.role)) throw forbidden("Only Super Admins and Managers can change workspace settings.", "admin_only");
  const data = parse(workspaceUpdateSchema, input);
  if (data.timezone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: data.timezone });
    } catch {
      throw invalid("Unknown time zone.", { fields: { timezone: "Unknown time zone" } });
    }
  }
  return tx(async (c) => {
    const w = await one(c, `select * from workspaces where id=$1 for update`, [actor.workspaceId]);
    checkVersion(w.version, data.expected_version, "workspace");
    const { expected_version: _v, ...fields } = data;
    const d = diff(w, fields);
    if (!d.changed) return w;
    const sets = Object.keys(fields)
      .filter((k) => (fields as any)[k] !== undefined)
      .map((k, i) => `${k}=$${i + 2}`);
    const vals = Object.keys(fields)
      .filter((k) => (fields as any)[k] !== undefined)
      .map((k) => (fields as any)[k]);
    const row = await one(c, `update workspaces set ${sets.join(",")}, version=version+1, updated_at=now() where id=$1 returning *`, [
      actor.workspaceId,
      ...vals,
    ]);
    await logActivity(c, actor, { action: "workspace.updated", entityType: "workspace", entityId: actor.workspaceId, oldValues: d.oldValues, newValues: d.newValues });
    return row;
  });
}

export async function listMemberActivity(db: Db, actor: Actor) {
  return q(
    db,
    `select a.*, m.display_name as actor_name from activity a left join members m on m.id=a.actor_id
      where a.workspace_id=$1 and a.entity_type='member' order by a.created_at desc limit 50`,
    [actor.workspaceId],
  );
}

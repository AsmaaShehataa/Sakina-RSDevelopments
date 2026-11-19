import { tx, one, maybeOne } from "./db";
import { hashPassword } from "./auth";
import { emailSchema, passwordSchema } from "../shared/validation";
import { AppError } from "./errors";
import type { PoolClient } from "pg";

/**
 * Create the workspace and the protected Super Admin.
 * This is the ONLY way a Super Admin comes into existence: trusted server command only.
 */
export async function bootstrapOwner(opts: { name: string; email: string; password: string; workspaceName?: string; companyName?: string; resetPassword?: boolean }) {
  const email = emailSchema.parse(opts.email);
  const pw = passwordSchema.safeParse(opts.password);
  if (!pw.success) throw new AppError(422, "weak_password", pw.error.issues[0].message);
  const hash = await hashPassword(opts.password);
  return tx(async (c) => {
    const existing = await maybeOne(c, `select * from members where role='super_admin' limit 1`);
    if (existing) {
      if (!opts.resetPassword) return { created: false, memberId: existing.id as string, workspaceId: existing.workspace_id as string };
      await c.query(`update members set password_hash=$2, session_epoch=session_epoch+1, version=version+1 where id=$1`, [existing.id, hash]);
      await c.query(`delete from sessions where member_id=$1`, [existing.id]);
      await c.query(
        `insert into activity (workspace_id, actor_id, action, entity_type, entity_id, note) values ($1,$2,'member.owner_password_reset','member',$2,'Super Admin password reset via trusted server command')`,
        [existing.workspace_id, existing.id],
      );
      return { created: false, reset: true, memberId: existing.id as string, workspaceId: existing.workspace_id as string };
    }
    const made = await createWorkspaceWithOwner(c, { name: opts.name, email, hash, workspaceName: opts.workspaceName, companyName: opts.companyName });
    return { created: true, memberId: made.ownerId, workspaceId: made.workspaceId };
  });
}

/** Low-level creation; callers must have verified no Super Admin exists. */
export async function createWorkspaceWithOwner(c: PoolClient, o: { name: string; email: string; hash: string; workspaceName?: string; companyName?: string }) {
  const ws = await one(c, `insert into workspaces (name, company_name) values ($1,$2) returning id`, [o.workspaceName ?? "Sakinah Connect", o.companyName ?? "Sakinah Developments"]);
  const owner = await one(
    c,
    `insert into members (workspace_id, email, display_name, role, state, password_hash, is_protected) values ($1,$2,$3,'super_admin','active',$4,true) returning id`,
    [ws.id, o.email, o.name, o.hash],
  );
  // Default employee seat starts Pending with no invented email.
  const emp = await one(
    c,
    `insert into members (workspace_id, display_name, role, state) values ($1,'Software Engineer','employee','pending') returning id`,
    [ws.id],
  );
  const dept = await one(
    c,
    `insert into departments (workspace_id, name, description, created_by) values ($1,'General','Default company department',$2) returning id`,
    [ws.id, owner.id],
  );
  await c.query(
    `insert into department_members (department_id, member_id, is_primary, is_admin) values ($1,$2,true,true), ($1,$3,true,false)`,
    [dept.id, owner.id, emp.id],
  );
  await c.query(
    `insert into activity (workspace_id, actor_id, action, entity_type, entity_id, note) values ($1,$2,'workspace.bootstrapped','workspace',$1,'Workspace and protected Super Admin created by trusted server command')`,
    [ws.id, owner.id],
  );
  return { workspaceId: ws.id as string, ownerId: owner.id as string, departmentId: dept.id as string };
}

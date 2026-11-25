import { tx, one, maybeOne, q, pool } from "../db";
import type { Actor } from "../auth";
import { forbidden, invalid, notFound, parse } from "../errors";
import { logActivity, notify } from "../core";
import {
  addProjectMember,
  isProjectAdministrator,
  isSprintMember,
  isSupervisingAdmin,
  requireProjectAdministrator,
  requireSprintMember,
  requireSupervisingAdmin,
} from "../authz";
import { isSuperAdmin } from "../../shared/roles";
import {
  projectMemberSchema,
  projectRequestCreateSchema,
  projectRequestReviewSchema,
} from "../../shared/validation";

export async function listRequests(actor: Actor, qy: { sprint_id?: string }) {
  const params: unknown[] = [actor.workspaceId, actor.id, isSuperAdmin(actor.role)];
  let sql = `
    select pr.*, s.name as sprint_name, m.display_name as requester_name
      from project_requests pr
      join sprints s on s.id = pr.sprint_id
      join members m on m.id = pr.requester_id
     where pr.workspace_id=$1 and pr.deleted_at is null
       and (
         $3::boolean
         or pr.requester_id = $2
         or exists (select 1 from sprint_admins sa where sa.sprint_id=pr.sprint_id and sa.member_id=$2)
         or exists (
           select 1 from department_members dm
           join sprints sx on sx.managing_department_id=dm.department_id
           where sx.id=pr.sprint_id and dm.member_id=$2 and dm.is_admin
         )
       )`;
  if (qy.sprint_id) {
    params.push(qy.sprint_id);
    sql += ` and pr.sprint_id=$${params.length}`;
  }
  sql += ` order by pr.created_at desc`;
  return { items: await q(pool(), sql, params) };
}

export async function createRequest(actor: Actor, input: unknown) {
  const data = parse(projectRequestCreateSchema, input);
  await requireSprintMember(pool(), actor, data.sprint_id);
  return tx(async (c) => {
    const s = await maybeOne(c, `select * from sprints where id=$1 and workspace_id=$2`, [data.sprint_id, actor.workspaceId]);
    if (!s) throw notFound("Sprint");
    if (s.status === "closed") throw forbidden("Closed sprints are read-only.", "sprint_closed");
    if (s.status !== "planning" && s.status !== "current") throw invalid("Projects can only be requested in Planning or Current sprints.");
    const row = await one(
      c,
      `insert into project_requests (
         workspace_id, sprint_id, requester_id, proposed_name, description, objective,
         proposed_member_ids, proposed_starts_on, proposed_ends_on, status
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending') returning *`,
      [
        actor.workspaceId,
        data.sprint_id,
        actor.id,
        data.proposed_name,
        data.description ?? "",
        data.objective ?? "",
        data.proposed_member_ids ?? [],
        data.proposed_starts_on ?? null,
        data.proposed_ends_on ?? null,
      ],
    );
    const admins = await q(
      c,
      `select member_id from sprint_admins where sprint_id=$1
       union select dm.member_id from department_members dm where dm.department_id=$2 and dm.is_admin`,
      [s.id, s.managing_department_id],
    );
    await notify(c, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: admins.map((a) => a.member_id),
      kind: "project_request",
      title: `Project request: ${data.proposed_name}`,
      dedupe: `preq:${row.id}`,
    });
    await logActivity(c, actor, { action: "project_request.created", entityType: "project_request", entityId: row.id });
    return row;
  });
}

export async function resubmitRequest(actor: Actor, id: string, input: unknown) {
  const body = (input ?? {}) as Record<string, unknown>;
  return tx(async (c) => {
    const pr = await maybeOne(c, `select * from project_requests where id=$1 and workspace_id=$2 for update`, [id, actor.workspaceId]);
    if (!pr) throw notFound("Project request");
    if (pr.requester_id !== actor.id && !isSuperAdmin(actor.role)) throw forbidden("Only the requester can revise this request.");
    if (pr.status !== "changes_requested") throw invalid("Only requests with Changes Requested can be resubmitted.");
    const row = await one(
      c,
      `update project_requests set
         proposed_name = coalesce($3, proposed_name),
         description = coalesce($4, description),
         objective = coalesce($5, objective),
         status = 'pending',
         review_note = null,
         reviewer_id = null,
         reviewed_at = null,
         updated_at = now(),
         version = version + 1
       where id=$1 returning *`,
      [
        id,
        actor.workspaceId,
        typeof body.proposed_name === "string" ? body.proposed_name : null,
        typeof body.description === "string" ? body.description : null,
        typeof body.objective === "string" ? body.objective : null,
      ],
    );
    await logActivity(c, actor, { action: "project_request.resubmitted", entityType: "project_request", entityId: id });
    return row;
  });
}

export async function reviewRequest(actor: Actor, id: string, input: unknown) {
  const data = parse(projectRequestReviewSchema, input);
  return tx(async (c) => {
    const pr = await maybeOne(c, `select * from project_requests where id=$1 and workspace_id=$2 for update`, [id, actor.workspaceId]);
    if (!pr) throw notFound("Project request");
    await requireSupervisingAdmin(c, actor, pr.sprint_id);
    if (pr.requester_id === actor.id) throw forbidden("You cannot approve your own project request.", "self_approval");
    if (pr.status !== "pending" && pr.status !== "changes_requested") throw invalid("This request is no longer awaiting review.");

    if (data.action === "reject") {
      if (!data.note?.trim()) throw invalid("An explanation is required to reject a request.");
      const row = await one(
        c,
        `update project_requests set status='rejected', reviewer_id=$2, review_note=$3, reviewed_at=now(), updated_at=now() where id=$1 returning *`,
        [id, actor.id, data.note],
      );
      await notify(c, {
        workspaceId: actor.workspaceId,
        actorId: actor.id,
        recipients: [pr.requester_id],
        kind: "project_request_decision",
        title: `Project request rejected: ${pr.proposed_name}`,
        dedupe: `preq-rej:${id}`,
      });
      await logActivity(c, actor, { action: "project_request.rejected", entityType: "project_request", entityId: id });
      return row;
    }

    if (data.action === "request_changes") {
      if (!data.note?.trim()) throw invalid("Feedback is required when requesting changes.");
      const row = await one(
        c,
        `update project_requests set status='changes_requested', reviewer_id=$2, review_note=$3, reviewed_at=now(),
           proposed_name = coalesce($4, proposed_name), updated_at=now() where id=$1 returning *`,
        [id, actor.id, data.note, data.revised_name ?? null],
      );
      await notify(c, {
        workspaceId: actor.workspaceId,
        actorId: actor.id,
        recipients: [pr.requester_id],
        kind: "project_request_decision",
        title: `Changes requested on: ${pr.proposed_name}`,
        dedupe: `preq-chg:${id}:${row.version}`,
      });
      await logActivity(c, actor, { action: "project_request.changes_requested", entityType: "project_request", entityId: id });
      return row;
    }

    // accept
    const owners = data.owner_ids?.length ? data.owner_ids : null;
    if (!owners?.length) throw invalid("Select at least one Project Owner on approval.");
    const prefix = (pr.proposed_name.replace(/[^A-Za-z0-9]/g, "").slice(0, 4) || "PRJ").toUpperCase();
    let key = prefix;
    let n = 0;
    while (await maybeOne(c, `select 1 from projects where workspace_id=$1 and key_prefix=$2`, [actor.workspaceId, key])) {
      n++;
      key = `${prefix}${n}`.slice(0, 6);
    }
    const project = await one(
      c,
      `insert into projects (workspace_id, key_prefix, name, type, purpose, status, sprint_id, description, objectives, created_by)
       values ($1,$2,$3,'internal_software',$4,'planned',$5,$6,$7,$8) returning *`,
      [actor.workspaceId, key, data.revised_name ?? pr.proposed_name, pr.objective || pr.description || "—", pr.sprint_id, pr.description, pr.objective, actor.id],
    );
    await one(
      c,
      `insert into milestones (workspace_id, project_id, title, outcome, position, created_by)
       values ($1,$2,'Initial milestone','',0,$3) returning id`,
      [actor.workspaceId, project.id, actor.id],
    );
    for (const oid of owners) await addProjectMember(c, project.id, oid, "owner");
    for (const mid of pr.proposed_member_ids || []) {
      if (!owners.includes(mid)) await addProjectMember(c, project.id, mid, "member");
    }
    const row = await one(
      c,
      `update project_requests set status='approved', reviewer_id=$2, review_note=$3, reviewed_at=now(),
         created_project_id=$4, updated_at=now() where id=$1 returning *`,
      [id, actor.id, data.note ?? "Approved", project.id],
    );
    await notify(c, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: [pr.requester_id, ...owners],
      kind: "project_request_decision",
      title: `Project approved: ${project.name}`,
      dedupe: `preq-ok:${id}`,
    });
    await logActivity(c, actor, {
      action: "project_request.approved",
      entityType: "project_request",
      entityId: id,
      projectId: project.id,
      note: "Explicit approval recorded",
    });
    return { request: row, project };
  });
}

export async function addProjectMemberRoute(actor: Actor, projectId: string, input: unknown) {
  const data = parse(projectMemberSchema, input);
  const role = data.role ?? "member";
  return tx(async (c) => {
    const p = await maybeOne(c, `select * from projects where id=$1 and workspace_id=$2`, [projectId, actor.workspaceId]);
    if (!p) throw notFound("Project");
    if (p.sprint_id) {
      const s = await one(c, `select status from sprints where id=$1`, [p.sprint_id]);
      if (s.status === "closed") throw forbidden("Closed sprints are read-only.", "sprint_closed");
    }
    if (role === "owner") {
      await requireSupervisingAdmin(c, actor, p.sprint_id);
    } else {
      await requireProjectAdministrator(c, actor, projectId);
      // Project owners may only add existing sprint members
      if (!(await isSupervisingAdmin(c, actor, p.sprint_id))) {
        const sm = await maybeOne(c, `select 1 from sprint_members where sprint_id=$1 and member_id=$2`, [
          p.sprint_id,
          data.member_id,
        ]);
        if (!sm) throw invalid("Project Owners can only add existing sprint members. Ask a supervising administrator to invite someone outside the sprint.");
      }
    }
    const { assertEligibleProjectMember } = await import("../authz");
    await assertEligibleProjectMember(c, projectId, data.member_id);
    await addProjectMember(c, projectId, data.member_id, role, { ensureSprint: true });
    await notify(c, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: [data.member_id],
      kind: "project_assignment",
      title: `${actor.displayName} added you to project ${p.name}`,
      payload: { project_id: projectId, role },
      dedupe: `project-assign:${projectId}:${data.member_id}`,
    });
    await logActivity(c, actor, {
      action: "project.member_added",
      entityType: "project",
      entityId: projectId,
      projectId,
      newValues: data,
    });
    return { ok: true };
  });
}

export async function removeProjectMemberRoute(actor: Actor, projectId: string, memberId: string) {
  return tx(async (c) => {
    const p = await maybeOne(c, `select * from projects where id=$1 and workspace_id=$2`, [projectId, actor.workspaceId]);
    if (!p) throw notFound("Project");
    const pm = await maybeOne(c, `select * from project_members where project_id=$1 and member_id=$2`, [projectId, memberId]);
    if (!pm) throw notFound("Project member");
    if (pm.role === "owner") {
      await requireSupervisingAdmin(c, actor, p.sprint_id);
      const owners = await one(c, `select count(*)::int as n from project_members where project_id=$1 and role='owner'`, [projectId]);
      if (owners.n <= 1) throw invalid("Appoint another Project Owner before removing the last owner.");
    } else {
      await requireProjectAdministrator(c, actor, projectId);
    }
    const active = await one(
      c,
      `select count(*)::int as n from tasks where project_id=$1 and assignee_id=$2 and deleted_at is null and stage <> 'successfully_done'`,
      [projectId, memberId],
    );
    if (active.n > 0) throw invalid("Reassign or unassign active tasks before removing this member.");
    await c.query(`delete from project_members where project_id=$1 and member_id=$2`, [projectId, memberId]);
    await logActivity(c, actor, { action: "project.member_removed", entityType: "project", entityId: projectId, projectId, note: memberId });
    return { ok: true };
  });
}

void isProjectAdministrator;
void isSprintMember;

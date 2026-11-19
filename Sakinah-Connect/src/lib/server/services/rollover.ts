import { tx, one, maybeOne, q, pool } from "../db";
import type { Actor } from "../auth";
import { forbidden, invalid, notFound, parse } from "../errors";
import { logActivity, notify, recomputeMilestone } from "../core";
import {
  isProjectAdministrator,
  isSupervisingAdmin,
  requireProjectAdministrator,
  requireSupervisingAdmin,
} from "../authz";
import { isSuperAdmin } from "../../shared/roles";
import { rolloverSchema, sprintCloseSchema } from "../../shared/validation";

async function canMoveAcross(c: any, actor: Actor, sourceSprintId: string, destSprintId: string) {
  if (isSuperAdmin(actor.role)) return true;
  const a = await isSupervisingAdmin(c, actor, sourceSprintId);
  const b = await isSupervisingAdmin(c, actor, destSprintId);
  return a && b;
}

export async function rolloverTask(actor: Actor, taskId: string, input: unknown) {
  const data = parse(rolloverSchema, input);
  return tx(async (c) => {
    const t = await maybeOne(
      c,
      `select t.*, p.sprint_id as project_sprint_id from tasks t join projects p on p.id=t.project_id
        where t.id=$1 and t.workspace_id=$2 and t.deleted_at is null for update of t`,
      [taskId, actor.workspaceId],
    );
    if (!t) throw notFound("Task");
    if (t.stage === "successfully_done") throw invalid("Successfully Done tasks stay in their original sprint.");

    const destProject = await maybeOne(c, `select * from projects where id=$1 and workspace_id=$2`, [
      data.dest_project_id,
      actor.workspaceId,
    ]);
    if (!destProject) throw notFound("Destination project");
    if (destProject.sprint_id !== data.dest_sprint_id) throw invalid("Destination project is not in the selected sprint.");
    const destMs = await maybeOne(c, `select * from milestones where id=$1 and project_id=$2 and deleted_at is null`, [
      data.dest_milestone_id,
      data.dest_project_id,
    ]);
    if (!destMs) throw notFound("Destination milestone");

    if (
      t.project_id === data.dest_project_id &&
      t.milestone_id === data.dest_milestone_id &&
      t.project_sprint_id === data.dest_sprint_id
    ) {
      throw invalid("Destination must differ from the source.");
    }

    const sameProject = t.project_id === data.dest_project_id;
    if (sameProject) {
      await requireProjectAdministrator(c, actor, t.project_id);
    } else {
      if (!(await canMoveAcross(c, actor, t.project_sprint_id, data.dest_sprint_id))) {
        throw forbidden("Cross-project or cross-sprint rollover requires supervising authority over both source and destination.", "rollover_forbidden");
      }
    }

    const destSprint = await one(c, `select * from sprints where id=$1`, [data.dest_sprint_id]);
    if (!["planning", "current"].includes(destSprint.status)) throw invalid("Destination sprint must be Planning or Current.");

    let newStage = t.stage;
    if (destSprint.status === "planning") newStage = "todo";
    // Current: preserve status but clear reviewer
    const clearReviewer = destSprint.status === "current";

    await c.query(
      `insert into rollover_events (
         workspace_id, task_id, source_sprint_id, source_project_id, source_milestone_id,
         dest_sprint_id, dest_project_id, dest_milestone_id, reason, actor_id
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        actor.workspaceId,
        taskId,
        t.project_sprint_id,
        t.project_id,
        t.milestone_id,
        data.dest_sprint_id,
        data.dest_project_id,
        data.dest_milestone_id,
        data.reason,
        actor.id,
      ],
    );

    // Remap assignees who are not destination members
    const assignees = await q(c, `select member_id from task_assignees where task_id=$1`, [taskId]);
    for (const a of assignees) {
      const m = await maybeOne(c, `select 1 from project_members where project_id=$1 and member_id=$2`, [
        data.dest_project_id,
        a.member_id,
      ]);
      if (!m || data.unassign_member_ids?.includes(a.member_id)) {
        await c.query(`delete from task_assignees where task_id=$1 and member_id=$2`, [taskId, a.member_id]);
        if (t.assignee_id === a.member_id) {
          await c.query(`update tasks set assignee_id=null where id=$1`, [taskId]);
        }
      }
    }

    let nextAssignee = t.assignee_id as string | null;
    if (data.assignee_id !== undefined) {
      nextAssignee = data.assignee_id;
      if (nextAssignee) {
        const { addProjectMember } = await import("../authz");
        const onDest = await maybeOne(c, `select 1 from project_members where project_id=$1 and member_id=$2`, [
          data.dest_project_id,
          nextAssignee,
        ]);
        if (!onDest) {
          // Prefer sprint membership; otherwise reject.
          const onSprint = await maybeOne(c, `select 1 from sprint_members where sprint_id=$1 and member_id=$2`, [
            data.dest_sprint_id,
            nextAssignee,
          ]);
          if (!onSprint) throw invalid("Assignee must belong to the destination sprint.", { fields: { assignee_id: "Invalid" } });
          await addProjectMember(c, data.dest_project_id, nextAssignee, "member", { ensureSprint: true });
        }
      }
    } else if (nextAssignee) {
      const still = await maybeOne(c, `select 1 from project_members where project_id=$1 and member_id=$2`, [
        data.dest_project_id,
        nextAssignee,
      ]);
      if (!still) nextAssignee = null;
    }

    const row = await one(
      c,
      `update tasks set
         project_id=$2, milestone_id=$3, sprint_id=$4, stage=$5, assignee_id=$7,
         reviewer_id = case when $6::boolean then null else reviewer_id end,
         version = version + 1, updated_at=now()
       where id=$1 returning *`,
      [taskId, data.dest_project_id, data.dest_milestone_id, data.dest_sprint_id, newStage, clearReviewer, nextAssignee],
    );
    await c.query(`delete from task_assignees where task_id=$1`, [taskId]);
    if (nextAssignee) {
      await c.query(`insert into task_assignees (task_id, member_id) values ($1,$2) on conflict do nothing`, [taskId, nextAssignee]);
    }
    await recomputeMilestone(c, actor.workspaceId, t.milestone_id);
    await recomputeMilestone(c, actor.workspaceId, data.dest_milestone_id);
    await logActivity(c, actor, {
      action: "task.rolled_over",
      entityType: "task",
      entityId: taskId,
      projectId: data.dest_project_id,
      milestoneId: data.dest_milestone_id,
      taskId,
      note: data.reason,
      oldValues: { project_id: t.project_id, milestone_id: t.milestone_id, sprint_id: t.project_sprint_id, stage: t.stage },
      newValues: { project_id: data.dest_project_id, milestone_id: data.dest_milestone_id, sprint_id: data.dest_sprint_id, stage: newStage },
    });
    return row;
  });
}

export async function rolloverMilestone(actor: Actor, milestoneId: string, input: unknown) {
  const data = parse(rolloverSchema, input);
  const tasks = await q(
    pool(),
    `select id from tasks where milestone_id=$1 and deleted_at is null and stage <> 'successfully_done'`,
    [milestoneId],
  );
  const results = [];
  for (const t of tasks) {
    results.push(await rolloverTask(actor, t.id, data));
  }
  return { moved: results.length, items: results };
}

/** Data needed to close a Current sprint: unfinished work + eligible destinations. */
export async function closurePreview(actor: Actor, sprintId: string) {
  await requireSupervisingAdmin(pool(), actor, sprintId);
  const s = await maybeOne(
    pool(),
    `select id, name, status from sprints where id=$1 and workspace_id=$2 and deleted_at is null`,
    [sprintId, actor.workspaceId],
  );
  if (!s) throw notFound("Sprint");
  if (s.status !== "current") throw invalid("Only a Current sprint can be closed.");

  const unfinished = await q(
    pool(),
    `select t.id, t.key, t.title, t.stage, t.due_date, t.project_id, t.milestone_id, t.assignee_id,
            p.name as project_name, p.department_id as project_department_id, p.purpose as project_purpose,
            m.title as milestone_title,
            a.display_name as assignee_name
       from tasks t
       join projects p on p.id=t.project_id
       left join milestones m on m.id=t.milestone_id
       left join members a on a.id=t.assignee_id
      where p.sprint_id=$1 and t.deleted_at is null and t.stage <> 'successfully_done'
      order by t.key`,
    [sprintId],
  );

  const pending_requests = await q(
    pool(),
    `select id, proposed_name, status, requester_id
       from project_requests
      where sprint_id=$1 and deleted_at is null and status in ('pending','changes_requested')
      order by created_at`,
    [sprintId],
  );

  const future_events = await q(
    pool(),
    `select e.id, e.title, e.starts_at, e.project_id, p.name as project_name
       from project_events e
       join projects p on p.id=e.project_id
      where p.sprint_id=$1 and e.deleted_at is null
        and e.status in ('proposed','scheduled') and e.starts_at > now()
      order by e.starts_at`,
    [sprintId],
  );

  const destinations = await q(
    pool(),
    `select s.id, s.name, s.status, s.starts_on, s.ends_on
       from sprints s
      where s.workspace_id=$1 and s.deleted_at is null and s.id<>$2
        and s.status in ('planning','current')
      order by case s.status when 'planning' then 0 else 1 end, s.starts_on nulls last, s.name`,
    [actor.workspaceId, sprintId],
  );

  const seedDepts = await q(
    pool(),
    `select department_id as id from sprint_participating_departments where sprint_id=$1`,
    [sprintId],
  );
  const seedMembers = await q(pool(), `select member_id as id from sprint_members where sprint_id=$1`, [sprintId]);
  const seedAdmins = await q(pool(), `select member_id as id from sprint_admins where sprint_id=$1`, [sprintId]);
  const endsOn = await maybeOne(pool(), `select ends_on from sprints where id=$1`, [sprintId]);
  // Suggest day after current ends (or today), with a 14-day window.
  const startDate = (() => {
    const base = endsOn?.ends_on ? new Date(`${String(endsOn.ends_on).slice(0, 10)}T12:00:00Z`) : new Date();
    if (endsOn?.ends_on) base.setUTCDate(base.getUTCDate() + 1);
    return base.toISOString().slice(0, 10);
  })();
  const endDate = (() => {
    const d = new Date(`${startDate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 13);
    return d.toISOString().slice(0, 10);
  })();

  return {
    sprint: { id: s.id, name: s.name, status: s.status },
    unfinished_tasks: unfinished,
    pending_requests,
    future_events,
    destination_sprints: destinations,
    next_sprint_seed: {
      name: `${s.name} · next`,
      status: "planning" as const,
      starts_on: startDate,
      ends_on: endDate,
      included_department_ids: seedDepts.map((d) => d.id as string),
      member_ids: seedMembers.map((m) => m.id as string),
      admin_ids: seedAdmins.map((a) => a.id as string),
    },
    can_close:
      unfinished.length === 0 && pending_requests.length === 0 && future_events.length === 0,
  };
}

export async function closeSprint(actor: Actor, sprintId: string, input: unknown) {
  const data = parse(sprintCloseSchema, input);
  await requireSupervisingAdmin(pool(), actor, sprintId);
  return tx(async (c) => {
    const s = await maybeOne(c, `select * from sprints where id=$1 and workspace_id=$2 for update`, [sprintId, actor.workspaceId]);
    if (!s) throw notFound("Sprint");
    if (s.status !== "current") throw invalid("Only a Current sprint can be closed.");

    // Apply rollovers first
    for (const r of data.rollovers ?? []) {
      const t = await maybeOne(c, `select id from tasks where id=$1 and workspace_id=$2`, [r.task_id, actor.workspaceId]);
      if (!t) throw invalid(`Task ${r.task_id} not found for rollover.`);
      // Nested tx not available — call logic inline via shared path by releasing and reusing would be complex.
      // Use direct update after validation of dest
      if (r.dest_sprint_id === sprintId) throw invalid("Moving within the same sprint does not resolve a closure blocker.");
    }

    // Perform rollovers outside nested transaction by inlining
    for (const r of data.rollovers ?? []) {
      await rolloverTaskInTx(c, actor, r.task_id, {
        dest_sprint_id: r.dest_sprint_id,
        dest_project_id: r.dest_project_id,
        dest_milestone_id: r.dest_milestone_id,
        reason: r.reason,
        assignee_id: r.assignee_id,
      });
    }

    for (const rr of data.request_resolutions ?? []) {
      const pr = await maybeOne(c, `select * from project_requests where id=$1 and sprint_id=$2 for update`, [rr.request_id, sprintId]);
      if (!pr) throw invalid("Unresolved project request referenced.");
      if (rr.action === "reject") {
        await c.query(
          `update project_requests set status='rejected', reviewer_id=$2, review_note=$3, reviewed_at=now(), updated_at=now() where id=$1`,
          [rr.request_id, actor.id, rr.note ?? "Rejected during sprint closure"],
        );
        await notify(c, {
          workspaceId: actor.workspaceId,
          actorId: actor.id,
          recipients: [pr.requester_id],
          kind: "project_request_decision",
          title: `Request rejected during sprint closure: ${pr.proposed_name}`,
          dedupe: `preq-close:${rr.request_id}`,
        });
      } else if (rr.action === "transfer") {
        if (!rr.dest_sprint_id) throw invalid("Transfer destination sprint is required.");
        await c.query(`update project_requests set sprint_id=$2, updated_at=now() where id=$1`, [rr.request_id, rr.dest_sprint_id]);
        await notify(c, {
          workspaceId: actor.workspaceId,
          actorId: actor.id,
          recipients: [pr.requester_id],
          kind: "project_request_decision",
          title: `Request transferred to another sprint: ${pr.proposed_name}`,
          dedupe: `preq-xfer:${rr.request_id}`,
        });
      }
    }

    for (const er of data.event_resolutions ?? []) {
      if (er.action === "cancel") {
        await c.query(`update project_events set status='cancelled', updated_at=now() where id=$1 and workspace_id=$2`, [
          er.event_id,
          actor.workspaceId,
        ]);
      } else if (er.action === "transfer") {
        if (!er.dest_project_id) throw invalid("Event transfer requires a destination project.");
        await c.query(`update project_events set project_id=$2, updated_at=now() where id=$1`, [er.event_id, er.dest_project_id]);
      }
    }

    const unfinished = await one(
      c,
      `select count(*)::int as n from tasks t
       join projects p on p.id=t.project_id
       where p.sprint_id=$1 and t.deleted_at is null and t.stage <> 'successfully_done'`,
      [sprintId],
    );
    if (unfinished.n > 0) throw invalid(`Cannot close: ${unfinished.n} unfinished task(s) remain. Complete or roll them over.`);

    const pendingReq = await one(
      c,
      `select count(*)::int as n from project_requests where sprint_id=$1 and deleted_at is null and status in ('pending','changes_requested')`,
      [sprintId],
    );
    if (pendingReq.n > 0) throw invalid("Resolve pending project requests before closing.");

    const futureEvents = await one(
      c,
      `select count(*)::int as n from project_events e
       join projects p on p.id=e.project_id
       where p.sprint_id=$1 and e.deleted_at is null and e.status in ('proposed','scheduled') and e.starts_at > now()`,
      [sprintId],
    );
    if (futureEvents.n > 0) throw invalid("Cancel or transfer future events before closing.");

    const hadRollover = (data.rollovers?.length ?? 0) > 0;
    const row = await one(
      c,
      `update sprints set status='closed', closed_at=now(), closed_by=$2, closure_reason=$3,
         closure_kind=$4, updated_at=now()
       where id=$1 returning *`,
      [sprintId, actor.id, data.reason, hadRollover ? "closed_with_rollover" : "completed"],
    );

    // Concerned parties: sprint members/admins + anyone on projects that lived in this sprint.
    const parties = await q(
      c,
      `select distinct member_id as id from (
         select member_id from sprint_members where sprint_id=$1
         union
         select member_id from sprint_admins where sprint_id=$1
         union
         select pm.member_id
           from project_members pm
           join projects p on p.id=pm.project_id
          where p.sprint_id=$1 and p.deleted_at is null
       ) x`,
      [sprintId],
    );
    const reasonNote = data.reason?.trim() ? ` Reason: ${data.reason.trim()}` : "";
    await notify(c, {
      workspaceId: actor.workspaceId,
      actorId: actor.id,
      recipients: parties.map((r) => r.id as string),
      kind: "sprint_closed",
      title: hadRollover
        ? `${actor.displayName} closed sprint ${s.name} (with rollover).${reasonNote}`
        : `${actor.displayName} closed sprint ${s.name}.${reasonNote}`,
      payload: {
        sprint_id: sprintId,
        sprint_name: s.name,
        closure_kind: row.closure_kind,
        reason: data.reason,
        rolled_over: hadRollover ? data.rollovers?.length ?? 0 : 0,
      },
      dedupe: `sprint-closed:${sprintId}`,
    });

    // People who received rolled-over tasks get a dedicated rollover ping.
    for (const r of data.rollovers ?? []) {
      const moved = await maybeOne(
        c,
        `select t.id, t.key, t.title, t.assignee_id, p.name as project_name
           from tasks t join projects p on p.id=t.project_id where t.id=$1`,
        [r.task_id],
      );
      if (!moved) continue;
      const recipients = [moved.assignee_id, r.assignee_id].filter(Boolean) as string[];
      if (!recipients.length) continue;
      await notify(c, {
        workspaceId: actor.workspaceId,
        actorId: actor.id,
        recipients,
        kind: "rollover",
        taskId: moved.id,
        title: `${moved.key} was rolled over from ${s.name} into ${moved.project_name}`,
        payload: {
          sprint_id: r.dest_sprint_id,
          source_sprint_id: sprintId,
          dest_project_id: r.dest_project_id,
          dest_milestone_id: r.dest_milestone_id,
        },
        dedupe: `rollover-close:${sprintId}:${r.task_id}`,
      });
    }

    await logActivity(c, actor, {
      action: "sprint.closed",
      entityType: "sprint",
      entityId: sprintId,
      note: data.reason,
      newValues: { closure_kind: row.closure_kind },
    });
    return row;
  });
}

async function rolloverTaskInTx(c: any, actor: Actor, taskId: string, data: {
  dest_sprint_id: string;
  dest_project_id: string;
  dest_milestone_id: string;
  reason: string;
  assignee_id?: string | null;
}) {
  // Simplified inline for closure transaction — delegates permission already checked at close
  const t = await one(
    c,
    `select t.*, p.sprint_id as project_sprint_id from tasks t join projects p on p.id=t.project_id where t.id=$1 for update of t`,
    [taskId],
  );
  if (t.project_sprint_id === data.dest_sprint_id) throw invalid("Same-sprint move does not clear closure blockers.");
  const destSprint = await one(c, `select status from sprints where id=$1`, [data.dest_sprint_id]);
  const newStage = destSprint.status === "planning" ? "todo" : t.stage;
  await c.query(
    `insert into rollover_events (
       workspace_id, task_id, source_sprint_id, source_project_id, source_milestone_id,
       dest_sprint_id, dest_project_id, dest_milestone_id, reason, actor_id
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      actor.workspaceId,
      taskId,
      t.project_sprint_id,
      t.project_id,
      t.milestone_id,
      data.dest_sprint_id,
      data.dest_project_id,
      data.dest_milestone_id,
      data.reason,
      actor.id,
    ],
  );

  let nextAssignee = t.assignee_id as string | null;
  if (data.assignee_id !== undefined) {
    nextAssignee = data.assignee_id;
    if (nextAssignee) {
      const { addProjectMember } = await import("../authz");
      const onDest = await maybeOne(c, `select 1 from project_members where project_id=$1 and member_id=$2`, [
        data.dest_project_id,
        nextAssignee,
      ]);
      if (!onDest) {
        const onSprint = await maybeOne(c, `select 1 from sprint_members where sprint_id=$1 and member_id=$2`, [
          data.dest_sprint_id,
          nextAssignee,
        ]);
        if (!onSprint) throw invalid("Assignee must belong to the destination sprint.", { fields: { assignee_id: "Invalid" } });
        await addProjectMember(c, data.dest_project_id, nextAssignee, "member", { ensureSprint: true });
      }
    }
  } else if (nextAssignee) {
    const still = await maybeOne(c, `select 1 from project_members where project_id=$1 and member_id=$2`, [
      data.dest_project_id,
      nextAssignee,
    ]);
    if (!still) nextAssignee = null;
  }

  await c.query(
    `update tasks set project_id=$2, milestone_id=$3, sprint_id=$4, stage=$5, assignee_id=$6,
       reviewer_id=null, version=version+1, updated_at=now() where id=$1`,
    [taskId, data.dest_project_id, data.dest_milestone_id, data.dest_sprint_id, newStage, nextAssignee],
  );
  await c.query(`delete from task_assignees where task_id=$1`, [taskId]);
  if (nextAssignee) {
    await c.query(`insert into task_assignees (task_id, member_id) values ($1,$2) on conflict do nothing`, [taskId, nextAssignee]);
  }
  await recomputeMilestone(c, actor.workspaceId, t.milestone_id);
  await recomputeMilestone(c, actor.workspaceId, data.dest_milestone_id);
}

void isProjectAdministrator;

import { tx, one, maybeOne, q, pool } from "../db";
import type { Actor } from "../auth";
import { invalid, notFound, parse } from "../errors";
import { logActivity } from "../core";
import {
  plannerEventCreateSchema,
  plannerEventUpdateSchema,
  plannerProviderSchema,
} from "../../shared/validation";

function eventDto(row: any) {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    description: row.description ?? "",
    location: row.location ?? "",
    meeting_url: row.meeting_url ?? "",
    color: row.color ?? "#37b24d",
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function getPlannerSetup(actor: Actor) {
  const m = await one(pool(), `select preferences from members where id=$1`, [actor.id]);
  const prefs = (m.preferences ?? {}) as Record<string, unknown>;
  return {
    provider: (prefs.planner_provider as string | null | undefined) ?? null,
    connected: Boolean(prefs.planner_provider),
  };
}

export async function connectPlanner(actor: Actor, input: unknown) {
  const d = parse(plannerProviderSchema, input);
  return tx(async (c) => {
    const m = await one(c, `select preferences from members where id=$1 for update`, [actor.id]);
    const prefs = { ...(m.preferences ?? {}), planner_provider: d.provider };
    await c.query(`update members set preferences=$2::jsonb, updated_at=now() where id=$1`, [
      actor.id,
      JSON.stringify(prefs),
    ]);
    await logActivity(c, actor, {
      action: "planner.connected",
      entityType: "member",
      entityId: actor.id,
      newValues: { provider: d.provider },
    });
    return { provider: d.provider, connected: true };
  });
}

export async function listPlannerEvents(actor: Actor, qy: { from?: string; to?: string }) {
  const from = qy.from ? new Date(qy.from) : null;
  const to = qy.to ? new Date(qy.to) : null;
  if ((qy.from && Number.isNaN(from!.getTime())) || (qy.to && Number.isNaN(to!.getTime()))) {
    throw invalid("Invalid date range.");
  }

  const params: unknown[] = [actor.workspaceId, actor.id];
  let sql = `
    select * from personal_planner_events
     where workspace_id=$1 and owner_id=$2`;
  if (from) {
    params.push(from.toISOString());
    sql += ` and ends_at >= $${params.length}`;
  }
  if (to) {
    params.push(to.toISOString());
    sql += ` and starts_at <= $${params.length}`;
  }
  sql += ` order by starts_at asc`;

  const rows = await q(pool(), sql, params);
  return { items: rows.map(eventDto) };
}

export async function createPlannerEvent(actor: Actor, input: unknown) {
  const d = parse(plannerEventCreateSchema, input);
  return tx(async (c) => {
    const row = await one(
      c,
      `insert into personal_planner_events
         (workspace_id, owner_id, title, kind, starts_at, ends_at, description, location, meeting_url, color)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       returning *`,
      [
        actor.workspaceId,
        actor.id,
        d.title,
        d.kind ?? "block",
        d.starts_at,
        d.ends_at,
        d.description ?? "",
        d.location ?? "",
        d.meeting_url ?? "",
        d.color ?? "#37b24d",
      ],
    );
    await logActivity(c, actor, {
      action: "planner.event_created",
      entityType: "personal_planner_event",
      entityId: row.id,
      newValues: { title: row.title },
    });
    return eventDto(row);
  });
}

export async function updatePlannerEvent(actor: Actor, eventId: string, input: unknown) {
  const d = parse(plannerEventUpdateSchema, input);
  return tx(async (c) => {
    const row = await maybeOne(
      c,
      `select * from personal_planner_events where id=$1 and workspace_id=$2 and owner_id=$3 for update`,
      [eventId, actor.workspaceId, actor.id],
    );
    if (!row) throw notFound("Event");

    const starts = d.starts_at ?? row.starts_at;
    const ends = d.ends_at ?? row.ends_at;
    if (new Date(ends).getTime() <= new Date(starts).getTime()) {
      throw invalid("End time must be after start time.", { fields: { ends_at: "Invalid" } });
    }

    const updated = await one(
      c,
      `update personal_planner_events set
         title = coalesce($2, title),
         kind = coalesce($3, kind),
         starts_at = coalesce($4::timestamptz, starts_at),
         ends_at = coalesce($5::timestamptz, ends_at),
         description = coalesce($6, description),
         location = coalesce($7, location),
         meeting_url = coalesce($8, meeting_url),
         color = coalesce($9, color),
         updated_at = now()
       where id=$1
       returning *`,
      [
        eventId,
        d.title ?? null,
        d.kind ?? null,
        d.starts_at ?? null,
        d.ends_at ?? null,
        d.description ?? null,
        d.location ?? null,
        d.meeting_url ?? null,
        d.color ?? null,
      ],
    );
    await logActivity(c, actor, {
      action: "planner.event_updated",
      entityType: "personal_planner_event",
      entityId: eventId,
      newValues: d,
    });
    return eventDto(updated);
  });
}

export async function deletePlannerEvent(actor: Actor, eventId: string) {
  return tx(async (c) => {
    const row = await maybeOne(
      c,
      `select * from personal_planner_events where id=$1 and workspace_id=$2 and owner_id=$3 for update`,
      [eventId, actor.workspaceId, actor.id],
    );
    if (!row) throw notFound("Event");
    await c.query(`delete from personal_planner_events where id=$1`, [eventId]);
    await logActivity(c, actor, {
      action: "planner.event_deleted",
      entityType: "personal_planner_event",
      entityId: eventId,
      oldValues: { title: row.title },
    });
    return { ok: true };
  });
}

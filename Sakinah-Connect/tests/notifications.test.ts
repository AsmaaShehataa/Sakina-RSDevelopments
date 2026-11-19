import { describe, expect, it } from "vitest";
import { pool, one } from "@/lib/server/db";
import { listNotifications } from "@/lib/server/readmodels";
import { createEvent, cancelEvent } from "@/lib/server/services/project-events";
import { markNotifications } from "@/lib/server/services/trash";
import { fixture, world, makeTask } from "./helpers";

describe("notifications — meetings", () => {
  it("notifies selected participants when a meeting is scheduled (not the organizer)", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeTask(fx, w);
    const starts = new Date(Date.now() + 3600_000).toISOString();
    const ends = new Date(Date.now() + 7200_000).toISOString();

    const ev = await createEvent(fx.owner, {
      project_id: w.project.id,
      task_id: t.id,
      title: "Auth sync",
      event_type: "meeting",
      starts_at: starts,
      ends_at: ends,
      participant_ids: [fx.engineer.id],
    });

    const inbox = await listNotifications(pool(), fx.engineer);
    const hit = inbox.items.find((n: any) => n.payload?.event_id === ev.id || n.event_id === ev.id);
    expect(hit).toBeTruthy();
    expect(hit.kind).toBe("event_changed");
    expect(hit.title).toMatch(/scheduled meeting/i);
    expect(hit.task_key).toBe(t.key);
    expect(hit.project_id).toBe(w.project.id);

    const ownerInbox = await listNotifications(pool(), fx.owner);
    expect(ownerInbox.items.some((n: any) => (n.payload?.event_id ?? n.event_id) === ev.id)).toBe(false);
  });

  it("respects events preference = false", async () => {
    const fx = await fixture();
    const w = await world(fx);
    await pool().query(`update members set preferences = jsonb_set(coalesce(preferences,'{}'::jsonb), '{notifications}', $2::jsonb, true) where id=$1`, [
      fx.engineer.id,
      JSON.stringify({ events: false }),
    ]);
    const starts = new Date(Date.now() + 3600_000).toISOString();
    const ends = new Date(Date.now() + 7200_000).toISOString();
    const ev = await createEvent(fx.owner, {
      project_id: w.project.id,
      title: "Quiet meeting",
      event_type: "meeting",
      starts_at: starts,
      ends_at: ends,
      participant_ids: [fx.engineer.id],
    });
    const inbox = await listNotifications(pool(), fx.engineer);
    expect(inbox.items.some((n: any) => (n.payload?.event_id ?? n.event_id) === ev.id)).toBe(false);
  });

  it("notifies on cancel and supports per-id seen", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const starts = new Date(Date.now() + 3600_000).toISOString();
    const ends = new Date(Date.now() + 7200_000).toISOString();
    const ev = await createEvent(fx.owner, {
      project_id: w.project.id,
      title: "Cancel me",
      event_type: "visit",
      starts_at: starts,
      ends_at: ends,
      participant_ids: [fx.engineer.id],
    });
    await cancelEvent(fx.owner, ev.id);
    const inbox = await listNotifications(pool(), fx.engineer);
    const cancel = inbox.items.find((n: any) => n.title?.includes("cancelled"));
    expect(cancel).toBeTruthy();
    expect(cancel.kind).toBe("event_changed");

    await markNotifications(fx.engineer, "seen", [cancel.id]);
    const row = await one(pool(), `select seen_at from notifications where id=$1`, [cancel.id]);
    expect(row.seen_at).toBeTruthy();
  });
});

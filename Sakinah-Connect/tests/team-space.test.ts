import { describe, expect, it, beforeEach } from "vitest";
import "@/lib/server/routes";
import { dispatch } from "@/lib/server/router";
import { resetThrottle } from "@/lib/server/auth";
import { pool } from "@/lib/server/db";
import { fixture, makeStarted, makeTask, rejects, world, TEST_PASSWORD } from "./helpers";
import { createTeam, daysBetween, getOverview, listTeams, setTeamMembers, updateTeam, weekStart } from "@/lib/server/services/team-space";
import { STAGES } from "@/lib/shared/constants";

beforeEach(() => resetThrottle());

const BASE = "http://localhost:3100";
async function call(method: string, path: string, opts: { cookie?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { host: "localhost:3100" };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (method !== "GET") headers["x-requested-with"] = "sakinah-build";
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await dispatch(new Request(BASE + "/api" + path, { method, headers, body }), path.replace(/\?.*$/, "").split("/").filter(Boolean));
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function signIn(email: string) {
  const r = await dispatch(
    new Request(BASE + "/api/auth/login", {
      method: "POST",
      headers: { host: "localhost:3100", "x-requested-with": "sakinah-build", "content-type": "application/json" },
      body: JSON.stringify({ email, password: TEST_PASSWORD }),
    }),
    ["auth", "login"],
  );
  expect(r.status).toBe(200);
  return r.headers.get("set-cookie")!.split(";")[0];
}

describe("Team Space — date helpers", () => {
  it("computes days and the Sunday week start", () => {
    expect(daysBetween("2026-12-02", "2026-12-06")).toBe(4);
    expect(weekStart("2026-12-02")).toBe("2026-11-29"); // Wed → Sun
    expect(weekStart("2026-11-29")).toBe("2026-11-29");
  });
});

describe("Team Space — empty states", () => {
  it("returns a well-formed empty payload when there is no sprint", async () => {
    const fx = await fixture();
    const o = await getOverview(fx.owner);
    expect(o.sprint).toBeNull();
    expect(o.sprints).toEqual([]);
    expect(o.board.map((c) => c.stage)).toEqual([...STAGES]);
    expect(o.board.every((c) => c.count === 0 && c.items.length === 0)).toBe(true);
    expect(o.members).toEqual([]);
    expect(o).not.toHaveProperty("review_queue");
    expect(o.attention).toEqual([]);
    expect(o.kpis.in_progress).toBe(0);
    expect(o.timezone).toBe("Africa/Cairo");
  });

  it("returns zero counts for a sprint with no tasks", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const o = await getOverview(fx.owner);
    expect(o.sprint?.id).toBe(w.sprint.id);
    expect(o.sprint?.task_total).toBe(0);
    expect(o.sprint?.progress_pct).toBe(0);
    expect(o.board.every((c) => c.count === 0)).toBe(true);
  });
});

describe("Team Space — counts", () => {
  it("counts stages, KPIs, workload and attention from real tasks", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const a = await makeTask(fx, w, { title: "Plain todo" });
    const r = await makeStarted(fx, w, { title: "Being worked on" });
    const late = await makeTask(fx, w, { title: "Late one" });
    await pool().query(`update tasks set due_date = (now() at time zone 'Africa/Cairo')::date - 3 where id=$1`, [late.id]);

    const o = await getOverview(fx.owner, { sprint_id: w.sprint.id });
    expect(o.sprint?.task_total).toBe(3);
    expect(o.board.map((c) => c.stage)).toEqual(["todo", "in_progress", "completed"]);
    const col = (s: string) => o.board.find((c) => c.stage === s)!;
    expect(col("todo").count).toBe(2);
    expect(col("in_progress").count).toBe(1);
    expect(o.board.reduce((n, c) => n + c.count, 0)).toBe(3);
    expect(o.kpis.todo).toBe(2);
    expect(o.kpis.in_progress).toBe(1);
    expect(o.kpis.overdue).toBe(1);
    expect(o.kpis.overdue_top_member?.id).toBe(fx.engineer.id);

    const eng = o.members.find((m) => m.id === fx.engineer.id)!;
    expect(eng.counts.todo).toBe(2);
    expect(eng.counts.in_progress).toBe(1);
    expect(eng.open).toBe(3);
    expect(eng.overdue).toBe(1);
    expect(eng.capacity).toBe(6);
    expect(eng.over_capacity).toBe(false);

    const kinds = Object.fromEntries(o.attention.map((x: any) => [x.task.id, x.kind]));
    expect(kinds[late.id]).toBe("overdue");
    expect(kinds[r.id]).toBeUndefined();
    expect(kinds[a.id]).toBeUndefined();
    expect(o.activity.length).toBeGreaterThan(0);
    expect(o.filters.all).toBe(3);
  });

  it("counts completed tasks this week from the completion time", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await makeStarted(fx, w);
    await call("POST", `/tasks/${t.id}/stage`, { cookie: await signIn(fx.ownerEmail), body: { to: "completed", expected_version: t.version } });
    const o = await getOverview(fx.owner, { sprint_id: w.sprint.id });
    expect(o.board.find((c) => c.stage === "completed")!.count).toBe(1);
    expect(o.kpis.completed_this_week).toBe(1);
    expect(o.sprint?.progress_pct).toBe(100);
  });
});

describe("Team Space — authorization", () => {
  it("keeps workspaces apart and rejects unknown scopes", async () => {
    const a = await fixture();
    const b = await fixture();
    const w = await world(a);
    await makeTask(a, w, { title: "Secret" });
    const e1 = await rejects(getOverview(b.owner, { sprint_id: w.sprint.id }));
    expect([403, 404]).toContain(e1.status);
    const e2 = await rejects(getOverview(a.owner, { scope: `dept:${b.departmentId}` }));
    expect(e2.status).toBe(403);
    const e3 = await rejects(getOverview(a.owner, { scope: "nonsense" }));
    expect(e3.status).toBe(422);
    const other = await getOverview(b.owner);
    expect(other.sprint).toBeNull();
  });

  it("requires a session over HTTP and serves a signed-in member", async () => {
    const fx = await fixture();
    await world(fx);
    expect((await call("GET", "/team-space")).status).toBe(401);
    expect((await call("GET", "/team-space/teams")).status).toBe(401);
    const cookie = await signIn(fx.ownerEmail);
    const r = await call("GET", "/team-space", { cookie });
    expect(r.status).toBe(200);
    expect(r.json.sprint).toBeTruthy();
    const eCookie = await signIn(fx.engineerEmail);
    const r2 = await call("GET", "/team-space", { cookie: eCookie });
    expect(r2.status).toBe(200);
    expect(r2.json.can_manage_teams).toBe(false);
  });

  it("employees only see their own work in someone else's sprint", async () => {
    const fx = await fixture();
    const w = await world(fx);
    await makeTask(fx, w, { title: "Engineer task" });
    await makeTask(fx, w, { title: "Owner task", assignee_id: fx.owner.id });
    const o = await getOverview(fx.engineer, { sprint_id: w.sprint.id });
    expect(o.sprint?.limited_view).toBe(true);
    // Every visible card is the engineer's own (listTasks visibility for non-admins).
    const all = o.board.flatMap((c) => c.items);
    expect(all.every((c) => c.assignee_id === fx.engineer.id)).toBe(true);
    // Super Admin keeps the full team payload (limited_view false) used by the admin Team Space view.
    const admin = await getOverview(fx.owner, { sprint_id: w.sprint.id });
    expect(admin.sprint?.limited_view).toBe(false);
    expect(admin.board.flatMap((c) => c.items).length).toBeGreaterThan(all.length);
  });
});

describe("Team Space — teams", () => {
  it("only admins create teams; members and capacity scope the workload", async () => {
    const fx = await fixture();
    const w = await world(fx);
    await makeTask(fx, w, { title: "One" });
    await makeTask(fx, w, { title: "Two" });

    const denied = await rejects(createTeam(fx.engineer, { name: "Squad" }));
    expect(denied.status).toBe(403);

    const team = await createTeam(fx.owner, { name: "Client Portal Squad", department_id: fx.departmentId, default_capacity: 4 });
    expect((await listTeams(fx.owner)).items.map((t) => t.id)).toContain(team.id);
    expect((await listTeams(fx.engineer)).items).toEqual([]);

    await setTeamMembers(fx.owner, team.id, { members: [{ member_id: fx.engineer.id, capacity_open_tasks: 1 }] });
    expect((await listTeams(fx.engineer)).items.map((t) => t.id)).toContain(team.id);

    const o = await getOverview(fx.owner, { sprint_id: w.sprint.id, scope: `team:${team.id}` });
    expect(o.members.map((m) => m.id)).toEqual([fx.engineer.id]);
    expect(o.members[0].capacity).toBe(1);
    expect(o.members[0].over_capacity).toBe(true);
    expect(o.members[0].load).toBe("over");

    const dup = await rejects(createTeam(fx.owner, { name: "client portal squad" }));
    expect(dup.status).toBe(409);
    const archived = await updateTeam(fx.owner, team.id, { archived: true });
    expect(archived.archived_at).toBeTruthy();
    expect((await listTeams(fx.owner)).items).toEqual([]);
  });
});

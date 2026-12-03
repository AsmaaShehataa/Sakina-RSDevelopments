import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import "@/lib/server/routes";
import { dispatch } from "@/lib/server/router";
import { hashPassword, resetThrottle, rowToActor } from "@/lib/server/auth";
import { one, pool, tx } from "@/lib/server/db";
import { addProjectMember } from "@/lib/server/authz";
import { createSpark, deleteSpark, listSparks, updateSpark, voteSpark } from "@/lib/server/services/sparks";
import { fixture, rejects, world, TEST_PASSWORD } from "./helpers";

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
async function addEmployee(workspaceId: string, label: string) {
  const row = await one(
    pool(),
    `insert into members (workspace_id, display_name, email, role, state, password_hash) values ($1,$2,$3,'employee','active',$4) returning *`,
    [workspaceId, label, `${label.toLowerCase().replace(/\s+/g, ".")}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}@test.local`, await hashPassword(TEST_PASSWORD)],
  );
  return rowToActor(row);
}

describe("Sparks", () => {
  it("validates input", async () => {
    const fx = await fixture();
    expect((await rejects(createSpark(fx.engineer, { title: "   " }))).code).toBe("validation_error");
    expect((await rejects(createSpark(fx.engineer, { title: "x", surprise: 1 }))).code).toBe("validation_error");
    expect((await rejects(createSpark(fx.engineer, { title: "x", department_id: fx.departmentId, project_id: randomUUID() }))).code).toBe("validation_error");
    const sp = await createSpark(fx.engineer, { title: "Dark mode", body: "Please" });
    expect((await rejects(updateSpark(fx.engineer, sp.id, { status: "nope" }))).code).toBe("validation_error");
    expect((await rejects(updateSpark(fx.engineer, sp.id, {}))).code).toBe("validation_error");
  });

  it("scopes what members see; admins see everything; no emails leak", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const member = await addEmployee(fx.workspaceId, "Project Member");
    await tx(async (c) => { await addProjectMember(c, w.project.id, member.id, "member"); });
    const outsider = await addEmployee(fx.workspaceId, "Outsider");

    const open = await createSpark(outsider, { title: "For everyone" });
    const scoped = await createSpark(fx.owner, { title: "Project only", project_id: w.project.id });

    const forMember = await listSparks(member);
    const forOutsider = await listSparks(outsider);
    const forAdmin = await listSparks(fx.owner);
    expect(forMember.items.map((i) => i.id).sort()).toEqual([open.id, scoped.id].sort());
    expect(forOutsider.items.map((i) => i.id)).toEqual([open.id]);
    expect(forAdmin.items.map((i) => i.id).sort()).toEqual([open.id, scoped.id].sort());
    expect(forAdmin.can_moderate).toBe(true);
    expect(forOutsider.can_moderate).toBe(false);
    expect(JSON.stringify(forAdmin)).not.toContain("@test.local");
    // An outsider cannot vote on or read a spark they cannot see, and cannot scope to a project they cannot view.
    expect((await rejects(voteSpark(outsider, scoped.id, true))).code).toBe("not_found");
    expect((await rejects(createSpark(outsider, { title: "Sneaky", project_id: w.project.id }))).code).toBe("spark_scope_forbidden");
  });

  it("votes are a toggle and idempotent", async () => {
    const fx = await fixture();
    const other = await addEmployee(fx.workspaceId, "Voter Two");
    const sp = await createSpark(fx.engineer, { title: "Quick add" });
    expect((await voteSpark(fx.engineer, sp.id, true)).votes).toBe(1);
    expect((await voteSpark(fx.engineer, sp.id, true)).votes).toBe(1);
    expect((await voteSpark(other, sp.id, true)).votes).toBe(2);
    const listed = (await listSparks(fx.engineer)).items.find((i) => i.id === sp.id)!;
    expect(listed.votes).toBe(2);
    expect(listed.my_vote).toBe(true);
    expect((await voteSpark(fx.engineer, sp.id, false)).votes).toBe(1);
    expect((await voteSpark(fx.engineer, sp.id, false)).votes).toBe(1);
    expect((await listSparks(fx.engineer)).items.find((i) => i.id === sp.id)!.my_vote).toBe(false);
  });

  it("status: author or admin; title/body: author only; delete: author or admin", async () => {
    const fx = await fixture();
    const other = await addEmployee(fx.workspaceId, "Someone Else");
    const sp = await createSpark(fx.engineer, { title: "Original" });
    expect((await rejects(updateSpark(other, sp.id, { status: "planned" }))).code).toBe("spark_status_forbidden");
    expect((await updateSpark(fx.engineer, sp.id, { status: "exploring" })).status).toBe("exploring");
    expect((await updateSpark(fx.owner, sp.id, { status: "planned" })).status).toBe("planned");
    expect((await rejects(updateSpark(fx.owner, sp.id, { title: "Hijack" }))).code).toBe("spark_author_only");
    expect((await updateSpark(fx.engineer, sp.id, { title: "Edited", body: "More" })).title).toBe("Edited");
    expect((await rejects(deleteSpark(other, sp.id))).code).toBe("spark_delete_forbidden");
    await deleteSpark(fx.engineer, sp.id);
    expect((await listSparks(fx.owner)).items.some((i) => i.id === sp.id)).toBe(false);
    const sp2 = await createSpark(fx.engineer, { title: "Admin removes" });
    await deleteSpark(fx.owner, sp2.id);
    expect((await listSparks(fx.engineer)).items.some((i) => i.id === sp2.id)).toBe(false);
  });

  it("works over HTTP and requires a session", async () => {
    const fx = await fixture();
    expect((await call("GET", "/sparks")).status).toBe(401);
    const cookie = await signIn(fx.engineerEmail);
    const created = await call("POST", "/sparks", { cookie, body: { title: "HTTP idea" } });
    expect(created.status).toBe(200);
    const id = created.json.id as string;
    expect((await call("POST", `/sparks/${id}/vote`, { cookie })).json.votes).toBe(1);
    const list = await call("GET", "/sparks", { cookie });
    expect(list.status).toBe(200);
    expect(list.json.items.some((i: { id: string }) => i.id === id)).toBe(true);
    expect((await call("PATCH", `/sparks/${id}`, { cookie, body: { status: "shipped" } })).json.status).toBe("shipped");
    expect((await call("DELETE", `/sparks/${id}/vote`, { cookie })).json.votes).toBe(0);
    expect((await call("DELETE", `/sparks/${id}`, { cookie })).status).toBe(200);
    const bad = (await call("POST", "/sparks", { cookie, body: { title: "" } })).status;
    expect(bad).toBeGreaterThanOrEqual(400);
    expect(bad).toBeLessThan(500);
  });
});

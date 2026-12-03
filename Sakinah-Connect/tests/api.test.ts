import { describe, it, expect, beforeEach } from "vitest";
import "@/lib/server/routes";
import { dispatch } from "@/lib/server/router";
import { resetThrottle } from "@/lib/server/auth";
import { pool, q } from "@/lib/server/db";
import { fixture, world, makeTask, makeStarted, TEST_PASSWORD } from "./helpers";

beforeEach(() => resetThrottle());

const BASE = "http://localhost:3100";
async function call(method: string, path: string, opts: { cookie?: string; body?: unknown; headers?: Record<string, string>; form?: FormData; csrf?: boolean } = {}) {
  const headers: Record<string, string> = { host: "localhost:3100", ...(opts.headers ?? {}) };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.csrf !== false && method !== "GET") headers["x-requested-with"] = "sakinah-build";
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await dispatch(new Request(BASE + "/api" + path, { method, headers, body }), path.replace(/\?.*$/, "").split("/").filter(Boolean));
  const ct = res.headers.get("content-type") || "";
  return { res, status: res.status, json: ct.includes("json") ? await res.json() : null, buf: ct.includes("json") ? null : Buffer.from(await res.arrayBuffer()) };
}
async function signIn(email: string) {
  const r = await call("POST", "/auth/login", { body: { email, password: TEST_PASSWORD } });
  expect(r.status).toBe(200);
  const set = r.res.headers.get("set-cookie")!;
  expect(set).toMatch(/HttpOnly/);
  expect(set).toMatch(/SameSite=Lax/);
  return set.split(";")[0];
}

describe("1. Protected data over HTTP", () => {
  it("rejects unauthenticated, garbage-cookie, and CSRF-less requests", async () => {
    const fx = await fixture();
    expect((await call("GET", "/tasks")).status).toBe(401);
    expect((await call("GET", "/tasks", { cookie: "sb_session=garbage" })).status).toBe(401);
    const cookie = await signIn(fx.ownerEmail);
    expect((await call("POST", "/projects", { cookie, body: {}, csrf: false })).status).toBe(403);
    expect((await call("POST", "/projects", { cookie, body: {}, headers: { origin: "https://evil.example" } })).status).toBe(403);
    expect((await call("GET", "/health")).status).toBe(200);
  });

  it("keeps workspaces apart: another workspace's member cannot read, mutate, search or download", async () => {
    const a = await fixture();
    const b = await fixture();
    const w = await world(a);
    const t = await makeTask(a, w, { title: "Secret roadmap" });
    const cookieB = await signIn(b.ownerEmail);
    expect((await call("GET", `/tasks/${t.id}`, { cookie: cookieB })).status).toBe(404);
    expect((await call("GET", `/tasks/${t.key}`, { cookie: cookieB })).status).toBe(404);
    expect((await call("PATCH", `/tasks/${t.id}`, { cookie: cookieB, body: { expected_version: t.version, title: "hacked" } })).status).toBe(404);
    const s = await call("GET", "/search?q=Secret", { cookie: cookieB });
    expect(s.json.tasks).toEqual([]);
    expect((await call("GET", `/projects/${w.project.id}`, { cookie: cookieB })).status).toBe(404);
    const list = await call("GET", "/tasks", { cookie: cookieB });
    expect(list.json.items).toEqual([]);
  });

  it("an Inactive member's cookie stops working immediately", async () => {
    const fx = await fixture();
    const cookie = await signIn(fx.engineerEmail);
    expect((await call("GET", "/session", { cookie })).status).toBe(200);
    await pool().query(`update members set state='inactive', session_epoch=session_epoch+1 where id=$1`, [fx.engineer.id]);
    expect((await call("GET", "/session", { cookie })).status).toBe(401);
  });
});

describe("Owner/Engineer permissions over HTTP", () => {
  it("Engineer and Owner can change status over HTTP; removed stages and forged fields are rejected", async () => {
    const fx = await fixture();
    const t = await makeStarted(fx, await world(fx));
    const eng = await signIn(fx.engineerEmail);
    const own = await signIn(fx.ownerEmail);
    const old = await call("POST", `/tasks/${t.id}/stage`, { cookie: eng, body: { to: "ready_for_review", expected_version: t.version } });
    expect(old.status).toBe(422);
    const forged = await call("PATCH", `/tasks/${t.id}`, { cookie: eng, body: { expected_version: t.version, stage: "completed", approved_by: fx.engineer.id } });
    expect(forged.status).toBe(422);
    const done = await call("POST", `/tasks/${t.id}/stage`, { cookie: eng, body: { to: "completed", expected_version: t.version } });
    expect(done.status).toBe(200);
    expect(done.json.stage).toBe("completed");
    const back = await call("POST", `/tasks/${t.id}/stage`, { cookie: own, body: { to: "in_progress", expected_version: done.json.version } });
    expect(back.status).toBe(200);
    expect(back.json.stage).toBe("in_progress");
  });

  it("the Engineer cannot reach Owner administration or Owner-only sample loading", async () => {
    const fx = await fixture();
    const eng = await signIn(fx.engineerEmail);
    const r = await call("PATCH", `/members/${fx.owner.id}`, { cookie: eng, body: { expected_version: 1, state: "inactive" } });
    expect(r.status).toBe(403);
    expect((await call("POST", `/members/${fx.owner.id}/access-link`, { cookie: eng, body: { kind: "reset" } })).status).toBe(403);
    expect((await call("POST", "/sample", { cookie: eng })).status).toBe(403);
  });
});

describe("21. Idempotency", () => {
  it("replays the stored response for the same key instead of creating a duplicate", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const cookie = await signIn(fx.engineerEmail);
    const body = { project_id: w.project.id, milestone_id: w.milestone.id, title: "Created once" };
    const h = { "idempotency-key": "key-abc-123" };
    const a = await call("POST", "/tasks", { cookie, body, headers: h });
    const b = await call("POST", "/tasks", { cookie, body, headers: h });
    expect(a.status).toBe(200);
    expect(b.res.headers.get("idempotent-replay")).toBe("true");
    expect(b.json.id).toBe(a.json.id);
    expect((await q(pool(), `select 1 from tasks where title='Created once' and workspace_id=$1`, [fx.workspaceId])).length).toBe(1);
    const mismatch = await call("POST", "/milestones", { cookie, body: { project_id: w.project.id, title: "m", outcome: "o" }, headers: h });
    expect(mismatch.status).toBe(422);
  });
});

describe("20. Private files", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
  const upload = (cookie: string, taskId: string, name: string, type: string, bytes: Buffer, qs = "") => {
    const form = new FormData();
    form.set("file", new File([new Uint8Array(bytes)], name, { type }));
    return call("POST", `/tasks/${taskId}/attachments${qs}`, { cookie, form });
  };

  it("stores privately, authorises downloads, validates type/size/content and never double-counts retries", async () => {
    const a = await fixture();
    const b = await fixture();
    const t = await makeTask(a, await world(a));
    const cookie = await signIn(a.engineerEmail);
    const cookieB = await signIn(b.ownerEmail);

    const ok = await upload(cookie, t.id, "shot.png", "image/png", png);
    expect(ok.status).toBe(200);
    expect(JSON.stringify(ok.json)).not.toContain("storage_key");
    const dl = await call("GET", `/attachments/${ok.json.id}/content`, { cookie });
    expect(dl.status).toBe(200);
    expect(dl.res.headers.get("content-type")).toBe("image/png");
    expect(dl.res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(dl.res.headers.get("content-disposition")).toMatch(/^inline/);
    expect(dl.buf!.equals(png)).toBe(true);
    expect((await call("GET", `/attachments/${ok.json.id}/content`)).status).toBe(401);
    expect((await call("GET", `/attachments/${ok.json.id}/content`, { cookie: cookieB })).status).toBe(404);
    const ranged = await call("GET", `/attachments/${ok.json.id}/content`, { cookie, headers: { range: "bytes=0-9" } });
    expect(ranged.status).toBe(206);
    expect(ranged.buf!.length).toBe(10);

    // renamed executable / spoofed type / html / svg / oversize
    expect((await upload(cookie, t.id, "evil.png", "image/png", Buffer.from("MZ not an image"))).status).toBe(415);
    expect((await upload(cookie, t.id, "page.html", "text/html", Buffer.from("<script>1</script>"))).status).toBe(415);
    expect((await upload(cookie, t.id, "x.svg", "image/svg+xml", Buffer.from("<svg onload=1/>"))).status).toBe(415);
    const big = await upload(cookie, t.id, "big.pdf", "application/pdf", Buffer.concat([Buffer.from("%PDF-1.4"), Buffer.alloc(26 * 1024 * 1024)]));
    expect(big.status).toBe(413);
    expect((await q(pool(), `select 1 from attachments where task_id=$1`, [t.id])).length).toBe(1);

    // retry with the same key does not duplicate
    const form = () => {
      const f = new FormData();
      f.set("file", new File([new Uint8Array(png)], "retry.png", { type: "image/png" }));
      return f;
    };
    const k = { "idempotency-key": "upload-1" };
    await call("POST", `/tasks/${t.id}/attachments`, { cookie, form: form(), headers: k });
    await call("POST", `/tasks/${t.id}/attachments`, { cookie, form: form(), headers: k });
    expect((await q(pool(), `select 1 from attachments where task_id=$1 and name='retry.png'`, [t.id])).length).toBe(1);

    const rm = await call("DELETE", `/attachments/${ok.json.id}`, { cookie });
    expect(rm.status).toBe(200);
    expect((await call("GET", `/attachments/${ok.json.id}/content`, { cookie })).status).toBe(404);
  });
});

import { describe, it, expect, beforeEach } from "vitest";
import "@/lib/server/routes";
import { dispatch, isAdminPath } from "@/lib/server/router";
import { resetThrottle } from "@/lib/server/auth";
import { pool } from "@/lib/server/db";
import { fixture, TEST_PASSWORD } from "./helpers";

beforeEach(() => resetThrottle());

const BASE = "http://localhost:3100";
async function call(method: string, path: string, opts: { cookie?: string } = {}) {
  const headers: Record<string, string> = { host: "localhost:3100" };
  if (opts.cookie) headers.cookie = opts.cookie;
  const res = await dispatch(
    new Request(BASE + "/api" + path, { method, headers }),
    path.replace(/\?.*$/, "").split("/").filter(Boolean),
  );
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

describe("isAdminPath", () => {
  it("matches /admin and /admin/* only", () => {
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/")).toBe(true);
    expect(isAdminPath("/admin/dashboard")).toBe(true);
    expect(isAdminPath("/admin/dashboard/")).toBe(true);
    expect(isAdminPath("/administration")).toBe(false);
    expect(isAdminPath("/admin-tools")).toBe(false);
    expect(isAdminPath("/today")).toBe(false);
  });
});

describe("GET /admin/dashboard authorization", () => {
  it("returns 401 without a session", async () => {
    const r = await call("GET", "/admin/dashboard");
    expect(r.status).toBe(401);
    expect(r.json?.error?.code).toBe("unauthenticated");
  });

  it("returns 403 for an employee and a manager, and 200 for a Super Admin", async () => {
    const fx = await fixture();

    const employee = await call("GET", "/admin/dashboard", { cookie: await signIn(fx.engineerEmail) });
    expect(employee.status).toBe(403);
    expect(employee.json?.error?.code).toBe("super_admin_only");

    await pool().query(`update members set role='manager' where id=$1`, [fx.engineer.id]);
    const manager = await call("GET", "/admin/dashboard", { cookie: await signIn(fx.engineerEmail) });
    expect(manager.status).toBe(403);
    expect(manager.json?.error?.code).toBe("super_admin_only");

    const admin = await call("GET", "/admin/dashboard", { cookie: await signIn(fx.ownerEmail) });
    expect(admin.status).toBe(200);
    expect(admin.json).toEqual(
      expect.objectContaining({
        sprints: expect.any(Object),
        projects: expect.any(Object),
        tasks: expect.any(Object),
        rolled_over_tasks: expect.any(Number),
      }),
    );
  });
});

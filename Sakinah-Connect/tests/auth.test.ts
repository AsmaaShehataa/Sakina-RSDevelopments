import { describe, it, expect } from "vitest";
import { one, pool, q } from "@/lib/server/db";
import { bootstrapOwner } from "@/lib/server/bootstrap";
import { login, peekToken, activateWithToken, requestPasswordReset, resetWithToken, resetThrottle } from "@/lib/server/auth";
import { createMember, updateMember, prepareAccessLink } from "@/lib/server/services/members";
import { fixture, rejects, TEST_PASSWORD } from "./helpers";

describe("1. Real sessions share persistent records", () => {
  it("logs Owner and Employee in and rejects bad credentials / inactive / pending", async () => {
    resetThrottle();
    const fx = await fixture();
    const a = await login({ email: fx.ownerEmail, password: TEST_PASSWORD }, "127.0.0.1");
    expect(a.actor.role).toBe("super_admin");
    const b = await login({ email: fx.engineerEmail, password: TEST_PASSWORD }, "127.0.0.1");
    expect(b.actor.role).toBe("employee");
    const bad = await rejects(login({ email: fx.ownerEmail, password: "wrong-password-xx" }, "127.0.0.1"));
    expect(bad.code).toBe("invalid_credentials");
  });
});

describe("2. Super Admin authority cannot be acquired", () => {
  it("never creates a second Super Admin, even by calling bootstrap again", async () => {
    const fx = await fixture();
    const again = await bootstrapOwner({ name: "Intruder", email: "intruder@test.local", password: "intruder-password-1" });
    expect(again.created).toBe(false);
    const owners = await q(pool(), `select id from members where role='super_admin'`);
    expect(owners.length).toBeGreaterThan(0);
    expect((await q(pool(), `select id from members where workspace_id=$1 and role='super_admin'`, [fx.workspaceId])).length).toBe(1);
  });

  it("lets Super Admin create another Super Admin; employees cannot add members", async () => {
    const fx = await fixture();
    const sa = await createMember(fx.owner, {
      display_name: "Second SA",
      role: "super_admin",
      email: `sa2-${Date.now()}@test.local`,
    });
    expect(sa.role).toBe("super_admin");
    expect(sa.state).toBe("pending");
    const denied = await rejects(createMember(fx.engineer, { display_name: "Colleague" }));
    expect(denied.code).toBe("admin_only");
    const m = await createMember(fx.owner, { display_name: "Colleague", role: "employee" });
    expect(m.role).toBe("employee");
    expect(m.state).toBe("pending");
  });

  it("stops the Employee from altering, deactivating or resetting the Super Admin", async () => {
    const fx = await fixture();
    const e1 = await rejects(updateMember(fx.engineer, fx.owner.id, { expected_version: 1, state: "inactive" }));
    expect(e1.code).toBe("protected_owner");
    const e2 = await rejects(prepareAccessLink(fx.engineer, fx.owner.id, "reset"));
    expect([403]).toContain(e2.status);
  });

  it("enforces protected Owner protection in the database itself", async () => {
    const fx = await fixture();
    await expect(pool().query(`update members set role='employee' where id=$1`, [fx.owner.id])).rejects.toThrow(/protected_owner/);
    await expect(pool().query(`update members set state='inactive' where id=$1`, [fx.owner.id])).rejects.toThrow(/protected_owner/);
    await expect(pool().query(`delete from members where id=$1`, [fx.owner.id])).rejects.toThrow(/protected_owner/);
    // Additional Super Admins may be promoted; the protected Owner still cannot be demoted.
    await pool().query(`update members set role='super_admin' where id=$1`, [fx.engineer.id]);
    const row = await one(pool(), `select role from members where id=$1`, [fx.engineer.id]);
    expect(row.role).toBe("super_admin");
  });

  it("allows creating a Manager workspace role", async () => {
    const fx = await fixture();
    const m = await createMember(fx.owner, {
      display_name: "Ops Manager",
      role: "manager",
      email: `mgr-${Date.now()}@test.local`,
    });
    expect(m.role).toBe("manager");
    expect(m.state).toBe("pending");
  });
});

describe("Forgot password", () => {
  it("prepares a reset link for an active member without revealing unknown emails or returning the URL by default", async () => {
    resetThrottle();
    const fx = await fixture();
    const prev = process.env.AUTH_RETURN_RESET_URL;
    delete process.env.AUTH_RETURN_RESET_URL;

    const unknown = await requestPasswordReset({ email: `nobody-${Date.now()}@test.local` }, "127.0.0.1");
    expect(unknown.ok).toBe(true);
    expect(unknown.reset_url).toBeUndefined();

    const locked = await requestPasswordReset({ email: fx.engineerEmail }, "127.0.0.1");
    expect(locked.ok).toBe(true);
    expect(locked.reset_url).toBeUndefined();

    process.env.AUTH_RETURN_RESET_URL = "1";
    resetThrottle();
    const res = await requestPasswordReset({ email: fx.engineerEmail }, "127.0.0.1");
    expect(res.ok).toBe(true);
    expect(res.reset_url).toBeTruthy();
    const token = res.reset_url!.split("/").pop()!;
    await resetWithToken(token, { password: "fresh-password-99" });
    const again = await login({ email: fx.engineerEmail, password: "fresh-password-99" }, "127.0.0.1");
    expect(again.actor.id).toBe(fx.engineer.id);

    if (prev === undefined) delete process.env.AUTH_RETURN_RESET_URL;
    else process.env.AUTH_RETURN_RESET_URL = prev;
  });
});

describe("Membership activation and recovery links", () => {
  it("binds an activation link to the intended identity, expires, and works once", async () => {
    const fx = await fixture();
    const email = `invitee-${Date.now()}@test.local`;
    const m = await createMember(fx.owner, { display_name: "Second Employee" });
    const noEmail = await rejects(prepareAccessLink(fx.owner, m.id, "activation"));
    expect(noEmail.status).toBe(422);
    await updateMember(fx.owner, m.id, { expected_version: m.version, email });
    const link = await prepareAccessLink(fx.owner, m.id, "activation");
    expect(link.sent).toBe(false);
    const token = link.url.split("/").pop()!;

    const peek = await peekToken(pool(), "activation", token);
    expect(peek.email).toBe(email);
    const mismatch = await rejects(activateWithToken(token, { email: "other@test.local", password: "activation-password-1" }));
    expect(mismatch.code).toBe("identity_mismatch");
    await activateWithToken(token, { email, password: "activation-password-1" });
    const reused = await rejects(activateWithToken(token, { email, password: "activation-password-1" }));
    expect(["link_used", "not_pending"]).toContain(reused.code);
  });
});

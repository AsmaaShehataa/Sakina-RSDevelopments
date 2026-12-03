import { describe, expect, it } from "vitest";
import { pool, one, tx } from "@/lib/server/db";
import { hashPassword, rowToActor } from "@/lib/server/auth";
import { addProjectMember } from "@/lib/server/authz";
import { listNotifications, recentComments, sessionInfo, todaySummary } from "@/lib/server/readmodels";
import { createComment } from "@/lib/server/services/comments";
import { fixture, makeTask, world, TEST_PASSWORD } from "./helpers";

async function addEmployee(workspaceId: string, label: string) {
  const row = await one(
    pool(),
    `insert into members (workspace_id, display_name, email, role, state, password_hash)
     values ($1,$2,$3,'employee','active',$4) returning *`,
    [workspaceId, label, `${label.toLowerCase().replace(/\s+/g, ".")}-${Date.now()}@test.local`, await hashPassword(TEST_PASSWORD)],
  );
  return rowToActor(row);
}

describe("comment and notification visibility", () => {
  it("hides comments and notifications from a project the recipient cannot view, keeps them for members and Super Admin, and leaves sprint-level notices visible", async () => {
    const fx = await fixture();
    const w = await world(fx, { prefix: "VIS" });
    const task = await makeTask(fx, w, { title: "Login Route stand-in" });

    const member = await addEmployee(fx.workspaceId, "Project Member");
    await tx(async (c) => {
      await addProjectMember(c, w.project.id, member.id, "member");
    });
    const outsider = await addEmployee(fx.workspaceId, "Outsider");

    await createComment(fx.engineer, task.id, { body: "please check this like SC-007" });

    const memberComments = await recentComments(pool(), member);
    const outsiderComments = await recentComments(pool(), outsider);
    const adminComments = await recentComments(pool(), fx.owner);
    expect(memberComments.items.some((c: { task_id: string }) => c.task_id === task.id)).toBe(true);
    expect(outsiderComments.items.some((c: { task_id: string }) => c.task_id === task.id)).toBe(false);
    expect(adminComments.items.some((c: { task_id: string }) => c.task_id === task.id)).toBe(true);
    expect(outsiderComments.total).toBe(outsiderComments.items.length);

    const todayOutsider = await todaySummary(pool(), outsider);
    expect(todayOutsider.recent_comments.items.some((c: { task_id: string }) => c.task_id === task.id)).toBe(false);

    const memberNotes = await listNotifications(pool(), member);
    const outsiderNotes = await listNotifications(pool(), outsider);
    const adminNotes = await listNotifications(pool(), fx.owner);
    expect(memberNotes.items.some((n: { task_id: string | null }) => n.task_id === task.id)).toBe(true);
    expect(outsiderNotes.items.some((n: { task_id: string | null }) => n.task_id === task.id)).toBe(false);
    expect(adminNotes.items.some((n: { task_id: string | null }) => n.task_id === task.id)).toBe(true);

    // Sprint-level notice (no task, no project) stays visible to someone who cannot see the project.
    await pool().query(
      `insert into notifications (workspace_id, recipient_id, kind, title, payload, dedupe_key)
       values ($1,$2,'sprint_closed','Sprint closed', jsonb_build_object('sprint_id',$3::text), $4)`,
      [fx.workspaceId, outsider.id, w.sprint.id, `sprint-closed:${outsider.id}:${w.sprint.id}`],
    );
    const outsiderAfter = await listNotifications(pool(), outsider);
    expect(outsiderAfter.items.some((n: { task_id: string | null }) => n.task_id === task.id)).toBe(false);
    expect(outsiderAfter.items.some((n: { kind: string; sprint_id?: string }) => n.kind === "sprint_closed" && n.sprint_id === w.sprint.id)).toBe(true);

    const outsiderSession = await sessionInfo(pool(), outsider);
    expect(outsiderSession.badges.notifications_unread).toBe(outsiderAfter.unread);
    expect(outsiderAfter.unread).toBe(outsiderAfter.items.filter((n: { seen_at: string | null }) => !n.seen_at).length);

    const memberSession = await sessionInfo(pool(), member);
    expect(memberSession.badges.notifications_unread).toBe(memberNotes.unread);
    expect(memberNotes.unread).toBeGreaterThan(0);
  });
});

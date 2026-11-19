import { describe, it, expect } from "vitest";
import { pool, q, one } from "@/lib/server/db";
import { createComment, editComment, deleteComment, openComment, markCommentRead, listComments } from "@/lib/server/services/comments";
import { markNotifications } from "@/lib/server/services/trash";
import { recentComments, listNotifications } from "@/lib/server/readmodels";
import { fixture, world, makeTask, rejects } from "./helpers";

async function setup() {
  const fx = await fixture();
  const t = await makeTask(fx, await world(fx));
  return { fx, t };
}

describe("11. Recent comments queue", () => {
  it("excludes the viewer's own comments and counts all eligible items, including off-screen ones", async () => {
    const { fx, t } = await setup();
    for (let i = 0; i < 7; i++) await createComment(fx.owner, t.id, { body: `Owner note ${i}` });
    await createComment(fx.engineer, t.id, { body: "my own reply" });
    const eng = await recentComments(pool(), fx.engineer, { limit: 3 });
    expect(eng.items.length).toBe(3);
    expect(eng.total).toBe(7);
    expect(eng.next_cursor).not.toBeNull();
    expect(eng.items.every((i: any) => i.author_id !== fx.engineer.id)).toBe(true);
    const own = await recentComments(pool(), fx.owner, { limit: 50 });
    expect(own.total).toBe(1);
  });

  it("removes an item only after the exact comment is opened, never by listing or loading comments", async () => {
    const { fx, t } = await setup();
    const c = await createComment(fx.owner, t.id, { body: "Please check the totals" });
    await listComments(pool(), fx.engineer, t.id); // loading never opens
    expect((await recentComments(pool(), fx.engineer)).total).toBe(1);
    await openComment(fx.engineer, c.id, 1);
    expect((await recentComments(pool(), fx.engineer)).total).toBe(0);
    await openComment(fx.engineer, c.id, 1); // idempotent
    const st = await one(pool(), `select * from comment_recipient_state where comment_id=$1 and recipient_id=$2`, [c.id, fx.engineer.id]);
    expect(st.opened_at).not.toBeNull();
    expect(st.read_at).toBeNull();
  });
});

describe("12. Opening is not reading", () => {
  it("Mark as read is per recipient and revision, idempotent, and visible to the author", async () => {
    const { fx, t } = await setup();
    const c = await createComment(fx.owner, t.id, { body: "Ack please" });
    await openComment(fx.engineer, c.id, 1);
    let ownerView = (await listComments(pool(), fx.owner, t.id)).items[0];
    expect(ownerView.read_by).toEqual([]); // opening alone creates no receipt

    const r1 = await markCommentRead(fx.engineer, c.id, 1);
    const r2 = await markCommentRead(fx.engineer, c.id, 1);
    expect(new Date(r1.read_at).getTime()).toBe(new Date(r2.read_at).getTime());
    ownerView = (await listComments(pool(), fx.owner, t.id)).items[0];
    expect(ownerView.read_by[0].name).toBe("Software Engineer");
    expect((await rejects(markCommentRead(fx.owner, c.id, 1))).status).toBe(422); // can't read own comment
    const engView = (await listComments(pool(), fx.engineer, t.id)).items[0];
    expect(engView.receipt?.read_at).not.toBeNull();
  });

  it("dismissing general notifications never creates read receipts", async () => {
    const { fx, t } = await setup();
    const c = await createComment(fx.owner, t.id, { body: "Dismiss test" });
    const before = await listNotifications(pool(), fx.engineer);
    expect(before.items.some((n: any) => n.comment_id === c.id)).toBe(true);
    await markNotifications(fx.engineer, "dismiss");
    const st = await one(pool(), `select * from comment_recipient_state where comment_id=$1 and recipient_id=$2`, [c.id, fx.engineer.id]);
    expect(st.read_at).toBeNull();
    expect(st.opened_at).toBeNull();
    expect((await recentComments(pool(), fx.engineer)).total).toBe(1); // still queued
  });

  it("opening a comment clears its bell notification (shared state)", async () => {
    const { fx, t } = await setup();
    const c = await createComment(fx.owner, t.id, { body: "Shared state" });
    await openComment(fx.engineer, c.id, 1);
    const n = await listNotifications(pool(), fx.engineer);
    expect(n.items.some((x: any) => x.comment_id === c.id)).toBe(false);
  });
});

describe("13. Edits and deletion", () => {
  it("an edit creates a new revision that is new to recipients again, without reusing the old receipt", async () => {
    const { fx, t } = await setup();
    const c = await createComment(fx.owner, t.id, { body: "v1" });
    await markCommentRead(fx.engineer, c.id, 1);
    expect((await recentComments(pool(), fx.engineer)).total).toBe(0);
    await editComment(fx.owner, c.id, { body: "v2 with new wording" });
    const q1 = await recentComments(pool(), fx.engineer);
    expect(q1.total).toBe(1);
    expect(q1.items[0].edited).toBe(true);
    const view = (await listComments(pool(), fx.engineer, t.id)).items[0];
    expect(view.revision).toBe(2);
    expect(view.receipt?.read_at).toBeNull();
    const revs = await q(pool(), `select revision, body from comment_revisions where comment_id=$1 order by revision`, [c.id]);
    expect(revs.map((r) => r.body)).toEqual(["v1", "v2 with new wording"]);
    // old receipt retained as history
    expect((await one(pool(), `select read_at from comment_recipient_state where comment_id=$1 and revision=1 and recipient_id=$2`, [c.id, fx.engineer.id])).read_at).not.toBeNull();
  });

  it("nobody can rewrite someone else's comment; authorship is immutable even in SQL", async () => {
    const { fx, t } = await setup();
    const c = await createComment(fx.owner, t.id, { body: "Mine" });
    expect((await rejects(editComment(fx.engineer, c.id, { body: "Hijacked" }))).code).toBe("not_author");
    await expect(pool().query(`update comments set author_id=$2 where id=$1`, [c.id, fx.engineer.id])).rejects.toThrow(/immutable_record/);
    await expect(pool().query(`update comment_revisions set body='x' where comment_id=$1`, [c.id])).rejects.toThrow(/immutable_record/);
  });

  it("deletion leaves a tombstone, preserves author and actor, and cleans every queue", async () => {
    const { fx, t } = await setup();
    const c = await createComment(fx.owner, t.id, { body: "To be removed" });
    expect((await recentComments(pool(), fx.engineer)).total).toBe(1);
    await deleteComment(fx.engineer, c.id);
    const row = await one(pool(), `select * from comments where id=$1`, [c.id]);
    expect(row.author_id).toBe(fx.owner.id);
    expect(row.deleted_by).toBe(fx.engineer.id);
    const view = (await listComments(pool(), fx.engineer, t.id)).items[0];
    expect(view.deleted).toBe(true);
    expect(view.body).toBeNull();
    expect((await recentComments(pool(), fx.engineer)).total).toBe(0);
    expect((await listNotifications(pool(), fx.engineer)).items.some((n: any) => n.comment_id === c.id)).toBe(false);
    expect((await rejects(openComment(fx.engineer, c.id, 1))).code).toBe("comment_removed");
  });

  it("supports mentions of existing members", async () => {
    const { fx, t } = await setup();
    const c = await createComment(fx.owner, t.id, { body: "Hi @Software Engineer please review" });
    const rev = await one(pool(), `select mentions from comment_revisions where comment_id=$1`, [c.id]);
    expect(rev.mentions).toEqual([fx.engineer.id]);
    const n = await listNotifications(pool(), fx.engineer);
    expect(n.items.find((x: any) => x.comment_id === c.id).kind).toBe("mention");
  });

  it("normalizes @email mentions to display names and still notifies", async () => {
    const { fx, t } = await setup();
    const email = fx.engineer.email;
    expect(email).toBeTruthy();
    const c = await createComment(fx.owner, t.id, { body: `Hi @${email}` });
    const rev = await one(pool(), `select body, mentions from comment_revisions where comment_id=$1`, [c.id]);
    expect(rev.body).toBe(`Hi @${fx.engineer.displayName}`);
    expect(rev.mentions).toEqual([fx.engineer.id]);
    const n = await listNotifications(pool(), fx.engineer);
    expect(n.items.find((x: any) => x.comment_id === c.id).kind).toBe("mention");
  });
});

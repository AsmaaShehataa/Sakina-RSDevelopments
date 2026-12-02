import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { pool, one, q } from "@/lib/server/db";
import { hashPassword, rowToActor } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import {
  createSharedNote,
  createSharedNoteReply,
  deleteSharedNote,
  deleteSharedNoteReply,
  getSharedNote,
  listSharedNotes,
  updateSharedNote,
} from "@/lib/server/services/my-space";

const DOC = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hello shared" }] }],
};

async function thirdMember(workspaceId: string, name = "Hana") {
  const email = `${name.toLowerCase()}-${crypto.randomUUID().slice(0, 6)}@test.local`;
  const row = await one(
    pool(),
    `insert into members (workspace_id, email, display_name, role, state, password_hash)
     values ($1,$2,$3,'employee','active',$4) returning *`,
    [workspaceId, email, name, await hashPassword("correct horse battery")],
  );
  return rowToActor(row);
}

describe("Shared notes", () => {
  it("lets sharees view and reply; strangers cannot see", async () => {
    const fx = await fixture();
    const hana = await thirdMember(fx.workspaceId, "Hana");

    const note = await createSharedNote(fx.owner, {
      title: "Kickoff",
      notes_doc: DOC,
      share_with: [fx.engineer.id],
    });
    expect(note.can_edit).toBe(true);
    expect(note.participant_ids).toContain(fx.engineer.id);

    const engList = await listSharedNotes(fx.engineer);
    expect(engList.items.some((n) => n.id === note.id)).toBe(true);

    const hanaList = await listSharedNotes(hana);
    expect(hanaList.items.some((n) => n.id === note.id)).toBe(false);
    await expect(getSharedNote(hana, note.id)).rejects.toMatchObject({ status: 404 });

    await expect(
      updateSharedNote(fx.engineer, note.id, { expected_version: note.version, title: "Hacked" }),
    ).rejects.toMatchObject({ status: 403 });

    const reply = await createSharedNoteReply(fx.engineer, note.id, {
      body_doc: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Looks good" }] }],
      },
    });
    expect(reply.author.id).toBe(fx.engineer.id);

    const detail = await getSharedNote(fx.owner, note.id);
    expect(detail.replies?.some((r) => r.id === reply.id)).toBe(true);
  });

  it("grants access via mention without prior share", async () => {
    const fx = await fixture();
    const hana = await thirdMember(fx.workspaceId, "Hana");

    const note = await createSharedNote(fx.owner, {
      title: "Mention only",
      mention_ids: [hana.id],
    });

    const seen = await getSharedNote(hana, note.id);
    expect(seen.id).toBe(note.id);
    expect(seen.can_edit).toBe(false);

    const notifs = await q(
      pool(),
      `select * from notifications where recipient_id=$1 and kind='mention' and payload->>'shared_note_id'=$2`,
      [hana.id, note.id],
    );
    expect(notifs.length).toBeGreaterThan(0);
  });

  it("reply mention grants access and notifies", async () => {
    const fx = await fixture();
    const hana = await thirdMember(fx.workspaceId, "Hana");

    const note = await createSharedNote(fx.owner, {
      title: "Thread",
      share_with: [fx.engineer.id],
    });

    await createSharedNoteReply(fx.engineer, note.id, {
      body_doc: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Looping Hana" }] }],
      },
      mention_ids: [hana.id],
    });

    const hanaSees = await getSharedNote(hana, note.id);
    expect(hanaSees.id).toBe(note.id);

    const notifs = await q(
      pool(),
      `select * from notifications where recipient_id=$1 and kind='mention' and payload->>'shared_note_id'=$2`,
      [hana.id, note.id],
    );
    expect(notifs.length).toBeGreaterThan(0);
  });

  it("author deletes note cascading replies; reply delete permissions", async () => {
    const fx = await fixture();
    const hana = await thirdMember(fx.workspaceId, "Hana");

    const note = await createSharedNote(fx.owner, {
      title: "Temp",
      share_with: [fx.engineer.id, hana.id],
    });
    const r1 = await createSharedNoteReply(fx.engineer, note.id, {
      body_doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "eng" }] }] },
    });
    const r2 = await createSharedNoteReply(hana, note.id, {
      body_doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hana" }] }] },
    });

    await expect(deleteSharedNoteReply(fx.engineer, note.id, r2.id)).rejects.toMatchObject({ status: 403 });
    await deleteSharedNoteReply(hana, note.id, r2.id);
    await deleteSharedNoteReply(fx.owner, note.id, r1.id);

    await deleteSharedNote(fx.owner, note.id);
    await expect(getSharedNote(fx.owner, note.id)).rejects.toMatchObject({ status: 404 });
    const leftover = await q(pool(), `select id from shared_note_replies where note_id=$1`, [note.id]);
    expect(leftover.length).toBe(0);
  });

  it("rejects inactive members and stale versions", async () => {
    const fx = await fixture();
    const inactive = await one(
      pool(),
      `insert into members (workspace_id, email, display_name, role, state, password_hash)
       values ($1,$2,'Inactive','employee','inactive',$3) returning *`,
      [fx.workspaceId, `inactive-${crypto.randomUUID().slice(0, 6)}@test.local`, await hashPassword("x")],
    );

    await expect(
      createSharedNote(fx.owner, { title: "Bad", share_with: [inactive.id] }),
    ).rejects.toBeInstanceOf(AppError);

    const note = await createSharedNote(fx.owner, { title: "V" });
    await updateSharedNote(fx.owner, note.id, { expected_version: note.version, title: "V2" });
    await expect(
      updateSharedNote(fx.owner, note.id, { expected_version: note.version, title: "stale" }),
    ).rejects.toBeInstanceOf(AppError);
  });
});

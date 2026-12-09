import { beforeEach, describe, expect, it } from "vitest";
import "@/lib/server/routes";
import { dispatch } from "@/lib/server/router";
import { hashPassword, resetThrottle, rowToActor } from "@/lib/server/auth";
import { one, pool, q, tx } from "@/lib/server/db";
import { addProjectMember } from "@/lib/server/authz";
import {
  addChannelMembers, archiveChannel, createChannel, deleteMessage, editMessage, listChannels, listMessages,
  markRead, muteChannel, openDm, openStream, postMessage, react, removeChannelMembers, updateChannel,
} from "@/lib/server/services/channels";
import { parseMentions, canUseAllMention } from "@/lib/shared/channel-mentions";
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
const names = (l: Awaited<ReturnType<typeof listChannels>>) => l.channels.map((c) => c.name).sort();

describe("Channels", () => {
  it("creates General and Welcome once per workspace and validates input", async () => {
    const fx = await fixture();
    await listChannels(fx.engineer);
    const l = await listChannels(fx.owner);
    expect(names(l)).toEqual(["General", "Welcome"]);
    expect(JSON.stringify(l)).not.toContain("@test.local");
    expect(l.can_manage_channels).toBe(true);
    expect((await listChannels(fx.engineer)).can_manage_channels).toBe(false);
    expect((await rejects(createChannel(fx.engineer, { name: "Releases" }))).code).toBe("channel_manage_forbidden");
    expect((await rejects(createChannel(fx.engineer, { name: "  " }))).code).toBe("channel_manage_forbidden");
    expect((await rejects(createChannel(fx.owner, { name: "  " }))).code).toBe("validation_error");
    expect((await rejects(createChannel(fx.owner, { name: "x", surprise: true }))).code).toBe("validation_error");
    expect((await rejects(createChannel(fx.owner, { name: "general" }))).code).toBe("channel_name_taken");
    expect((await rejects(createChannel(fx.owner, { name: "p", visibility: "private", department_id: fx.departmentId }))).code).toBe("validation_error");
  });

  it("visibility: public / scoped / private channels", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const member = await addEmployee(fx.workspaceId, "Project Member");
    await tx(async (c) => { await addProjectMember(c, w.project.id, member.id, "member"); });
    const outsider = await addEmployee(fx.workspaceId, "Outsider");
    await createChannel(fx.owner, { name: "Project room", project_id: w.project.id });
    const priv = await createChannel(fx.owner, { name: "Secret", visibility: "private", member_ids: [member.id] });
    await postMessage(member, priv.id, { body: "hush" });

    expect(names(await listChannels(member))).toEqual(["General", "Project room", "Secret", "Welcome"]);
    expect(names(await listChannels(outsider))).toEqual(["General", "Welcome"]);
    expect(names(await listChannels(fx.owner))).toEqual(["General", "Project room", "Secret", "Welcome"]);
    expect((await rejects(listMessages(outsider, priv.id))).code).toBe("not_found");
    expect((await rejects(postMessage(outsider, priv.id, { body: "let me in" }))).code).toBe("not_found");
    expect((await rejects(createChannel(outsider, { name: "Sneaky", project_id: w.project.id }))).code).toBe("channel_manage_forbidden");
    expect((await rejects(addChannelMembers(member, priv.id, { member_ids: [outsider.id] }))).code).toBe("channel_manage_forbidden");
    // Super Admin adding someone to a private channel makes it visible to them.
    await addChannelMembers(fx.owner, priv.id, { member_ids: [outsider.id] });
    expect(names(await listChannels(outsider))).toContain("Secret");
  });

  it("DMs are private to participants (even from Super Admin) and are reused", async () => {
    const fx = await fixture();
    const other = await addEmployee(fx.workspaceId, "Other Person");
    const outsider = await addEmployee(fx.workspaceId, "Not Invited");
    const dm = await openDm(fx.engineer, { member_ids: [other.id] });
    expect(dm.created).toBe(true);
    expect((await openDm(other, { member_ids: [fx.engineer.id] })).id).toBe(dm.id);
    await postMessage(fx.engineer, dm.id, { body: "just us" });
    expect((await listChannels(other)).dms.map((d) => d.id)).toEqual([dm.id]);
    expect((await listChannels(other)).dms[0].unread).toBe(1);
    expect((await listChannels(outsider)).dms).toEqual([]);
    expect((await listChannels(fx.owner)).dms).toEqual([]);
    expect((await rejects(listMessages(fx.owner, dm.id))).code).toBe("not_found");
    expect((await rejects(listMessages(outsider, dm.id))).code).toBe("not_found");
    const self = await openDm(fx.engineer, { member_ids: [] });
    expect(self.id).not.toBe(dm.id);
    expect((await listChannels(fx.engineer)).dms.find((d) => d.id === self.id)!.members.map((m) => m.id)).toEqual([fx.engineer.id]);
  });

  it("threads, reactions and unread counts", async () => {
    const fx = await fixture();
    const general = (await listChannels(fx.engineer)).channels.find((c) => c.name === "General")!;
    const welcome = (await listChannels(fx.engineer)).channels.find((c) => c.name === "Welcome")!;
    const root = await postMessage(fx.owner, general.id, { body: "Release 1.4 is live" });
    expect((await listChannels(fx.engineer)).channels.find((c) => c.id === general.id)!.unread).toBe(1);
    await markRead(fx.engineer, general.id);
    expect((await listChannels(fx.engineer)).channels.find((c) => c.id === general.id)!.unread).toBe(0);

    const reply = await postMessage(fx.engineer, general.id, { body: "Nice!", parent_id: root.id });
    expect((await rejects(postMessage(fx.engineer, general.id, { body: "deeper", parent_id: reply.id }))).code).toBe("thread_too_deep");
    expect((await rejects(postMessage(fx.engineer, welcome.id, { body: "wrong room", parent_id: root.id }))).code).toBe("thread_not_found");
    const top = await listMessages(fx.engineer, general.id);
    expect(top.items.map((m) => m.id)).toEqual([root.id]);
    expect(top.items[0].reply_count).toBe(1);
    const th = await listMessages(fx.engineer, general.id, { parent: root.id });
    expect(th.parent?.id).toBe(root.id);
    expect(th.items.map((m) => m.id)).toEqual([reply.id]);

    expect((await react(fx.engineer, root.id, { emoji: "🎉" }, true)).reactions).toEqual([{ emoji: "🎉", count: 1, mine: true }]);
    await react(fx.engineer, root.id, { emoji: "🎉" }, true);
    await react(fx.owner, root.id, { emoji: "🎉" }, true);
    const after = (await listMessages(fx.engineer, general.id)).items[0].reactions;
    expect(after).toEqual([{ emoji: "🎉", count: 2, mine: true }]);
    await react(fx.engineer, root.id, { emoji: "🎉" }, false);
    await react(fx.engineer, root.id, { emoji: "🎉" }, false);
    expect((await listMessages(fx.engineer, general.id)).items[0].reactions).toEqual([{ emoji: "🎉", count: 1, mine: false }]);
    expect((await rejects(react(fx.engineer, root.id, { emoji: "two words" }, true))).code).toBe("validation_error");
  });

  it("permissions: edit by author only; delete by author or admin (not in DMs); channel management", async () => {
    const fx = await fixture();
    const other = await addEmployee(fx.workspaceId, "Someone Else");
    const general = (await listChannels(fx.engineer)).channels.find((c) => c.name === "General")!;
    const m = await postMessage(fx.engineer, general.id, { body: "first" });
    expect((await rejects(editMessage(other, m.id, { body: "hijack" }))).code).toBe("message_author_only");
    expect((await rejects(editMessage(fx.owner, m.id, { body: "hijack" }))).code).toBe("message_author_only");
    await editMessage(fx.engineer, m.id, { body: "first (fixed)" });
    const listed = (await listMessages(other, general.id)).items[0];
    expect(listed.body).toBe("first (fixed)");
    expect(listed.edited_at).toBeTruthy();
    expect(listed.can_edit).toBe(false);
    expect((await rejects(deleteMessage(other, m.id))).code).toBe("message_delete_forbidden");
    await deleteMessage(fx.owner, m.id);
    expect((await listMessages(other, general.id)).items).toEqual([]);

    const dm = await openDm(fx.engineer, { member_ids: [other.id] });
    const dmMsg = await postMessage(other, dm.id, { body: "private" });
    expect((await rejects(deleteMessage(fx.owner, dmMsg.id))).code).toBe("not_found");
    expect((await rejects(deleteMessage(fx.engineer, dmMsg.id))).code).toBe("message_delete_forbidden");

    const room = await createChannel(fx.owner, { name: "Releases", topic: "Ship log" });
    expect((await listChannels(fx.owner)).channels.find((c) => c.id === room.id)!.can_manage).toBe(true);
    expect((await listChannels(fx.engineer)).channels.find((c) => c.id === room.id)!.can_manage).toBe(false);
    expect((await rejects(updateChannel(fx.engineer, room.id, { topic: "mine now" }))).code).toBe("channel_manage_forbidden");
    expect((await rejects(updateChannel(other, room.id, { topic: "mine now" }))).code).toBe("channel_manage_forbidden");
    await updateChannel(fx.owner, room.id, { topic: "What shipped" });
    expect((await rejects(archiveChannel(fx.engineer, general.id))).code).toBe("channel_manage_forbidden");
    expect((await rejects(archiveChannel(fx.owner, general.id))).code).toBe("channel_default_protected");
    expect((await rejects(archiveChannel(other, room.id))).code).toBe("channel_manage_forbidden");
    await archiveChannel(fx.owner, room.id);
    expect(names(await listChannels(fx.engineer))).toEqual(["General", "Welcome"]);
  });

  it("only Super Admin can create, edit, delete, and add or remove members; everyone else can only mute", async () => {
    const fx = await fixture();
    const other = await addEmployee(fx.workspaceId, "Regular User");
    // A department admin is still a regular user for channel management.
    await pool().query(
      `insert into department_members (department_id, member_id, is_admin) values ($1,$2,true)
       on conflict (department_id, member_id) do update set is_admin = true`,
      [fx.departmentId, fx.engineer.id],
    );

    expect((await rejects(createChannel(fx.engineer, { name: "Ops" }))).code).toBe("channel_manage_forbidden");
    expect((await rejects(createChannel(other, { name: "Ops" }))).code).toBe("channel_manage_forbidden");
    const room = await createChannel(fx.owner, { name: "Ops", visibility: "private", member_ids: [fx.engineer.id, other.id] });
    expect((await listChannels(fx.owner)).channels.find((c) => c.id === room.id)!.members.map((m) => m.id).sort())
      .toEqual([fx.engineer.id, fx.owner.id, other.id].sort());

    expect((await rejects(updateChannel(fx.engineer, room.id, { name: "Hijacked" }))).code).toBe("channel_manage_forbidden");
    await updateChannel(fx.owner, room.id, { name: "Operations", topic: "Day to day", visibility: "private" });
    expect((await listChannels(other)).channels.find((c) => c.id === room.id)).toMatchObject({ name: "Operations", topic: "Day to day" });

    const stranger = await addEmployee(fx.workspaceId, "Not In Room");
    expect((await rejects(addChannelMembers(fx.engineer, room.id, { member_ids: [stranger.id] }))).code).toBe("channel_manage_forbidden");
    expect((await rejects(removeChannelMembers(fx.engineer, room.id, { member_ids: [other.id] }))).code).toBe("channel_manage_forbidden");
    await addChannelMembers(fx.owner, room.id, { member_ids: [stranger.id] });
    expect(names(await listChannels(stranger))).toContain("Operations");
    await removeChannelMembers(fx.owner, room.id, { member_ids: [stranger.id] });
    expect(names(await listChannels(stranger))).not.toContain("Operations");

    expect((await rejects(archiveChannel(fx.engineer, room.id))).code).toBe("channel_manage_forbidden");

    // Mute is the only channel-level action a regular user has: unread badges disappear, then return on unmute.
    const general = (await listChannels(fx.engineer)).channels.find((c) => c.name === "General")!;
    await postMessage(fx.owner, general.id, { body: "please see this" });
    expect((await listChannels(fx.engineer)).channels.find((c) => c.id === general.id)!.unread).toBe(1);
    expect((await muteChannel(fx.engineer, general.id, { muted: true })).muted).toBe(true);
    const muted = (await listChannels(fx.engineer)).channels.find((c) => c.id === general.id)!;
    expect(muted.muted).toBe(true);
    expect(muted.unread).toBe(0);
    expect((await listChannels(fx.owner)).channels.find((c) => c.id === general.id)!.unread).toBe(0); // author, not muted — also author is excluded from unread
    await muteChannel(fx.engineer, general.id, { muted: false });
    expect((await listChannels(fx.engineer)).channels.find((c) => c.id === general.id)).toMatchObject({ muted: false, unread: 1 });

    // Regular users can still read, post, thread, react, edit/delete their own messages, and use DMs.
    const root = await postMessage(fx.engineer, general.id, { body: "from me" });
    await postMessage(other, general.id, { body: "a reply", parent_id: root.id });
    await react(fx.engineer, root.id, { emoji: "👍" }, true);
    await editMessage(fx.engineer, root.id, { body: "from me (edit)" });
    await deleteMessage(fx.engineer, root.id);
    const dm = await openDm(fx.engineer, { member_ids: [other.id] });
    await postMessage(fx.engineer, dm.id, { body: "hi" });
    await muteChannel(fx.engineer, dm.id, { muted: true });
    expect((await listChannels(fx.engineer)).dms.find((d) => d.id === dm.id)!.muted).toBe(true);
  });

  it("streams live events only for conversations the listener can access", async () => {
    const fx = await fixture();
    const outsider = await addEmployee(fx.workspaceId, "Listener");
    const general = (await listChannels(fx.engineer)).channels.find((c) => c.name === "General")!;
    const dm = await openDm(fx.engineer, { member_ids: [fx.owner.id] });
    const ac = new AbortController();
    const res = openStream(outsider, ac.signal);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = dec.decode((await reader.read()).value);
    expect(buf).toContain("connected");
    await postMessage(fx.engineer, dm.id, { body: "secret" });
    await postMessage(fx.engineer, general.id, { body: "hello all" });
    const deadline = Date.now() + 4000;
    while (!buf.includes(general.id) && Date.now() < deadline) {
      const r = await Promise.race([reader.read(), new Promise<{ value?: Uint8Array }>((ok) => setTimeout(() => ok({}), 300))]);
      if (r.value) buf += dec.decode(r.value);
    }
    expect(buf).toContain("event: message");
    expect(buf).toContain(general.id);
    expect(buf).not.toContain(dm.id);
    ac.abort();
    await reader.cancel().catch(() => {});
  });

  it("works over HTTP and requires a session", async () => {
    const fx = await fixture();
    expect((await call("GET", "/channels")).status).toBe(401);
    expect((await call("GET", "/channels/stream")).status).toBe(401);
    const cookie = await signIn(fx.engineerEmail);
    const list = await call("GET", "/channels", { cookie });
    expect(list.status).toBe(200);
    const general = list.json.channels.find((c: { name: string }) => c.name === "General");
    const posted = await call("POST", `/channels/${general.id}/messages`, { cookie, body: { body: "Hi over HTTP" } });
    expect(posted.status).toBe(200);
    const id = posted.json.id as string;
    expect((await call("POST", `/messages/${id}/reactions`, { cookie, body: { emoji: "👍" } })).json.reactions[0].count).toBe(1);
    expect((await call("DELETE", `/messages/${id}/reactions?emoji=${encodeURIComponent("👍")}`, { cookie })).json.reactions).toEqual([]);
    expect((await call("PATCH", `/messages/${id}`, { cookie, body: { body: "edited" } })).status).toBe(200);
    expect((await call("GET", `/channels/${general.id}/messages`, { cookie })).json.items[0].body).toBe("edited");
    expect((await call("POST", `/channels/${general.id}/read`, { cookie })).status).toBe(200);
    const dm = await call("POST", "/dms", { cookie, body: { member_ids: [] } });
    expect(dm.status).toBe(200);
    expect((await call("DELETE", `/messages/${id}`, { cookie })).status).toBe(200);
    expect((await call("POST", "/channels", { cookie, body: { name: "Nope" } })).status).toBe(403);
    expect((await call("PATCH", `/channels/${general.id}`, { cookie, body: { topic: "x" } })).status).toBe(403);
    expect((await call("DELETE", `/channels/${general.id}`, { cookie })).status).toBe(403);
    expect((await call("POST", `/channels/${general.id}/members`, { cookie, body: { member_ids: [fx.owner.id] } })).status).toBe(403);
    expect((await call("DELETE", `/channels/${general.id}/members`, { cookie, body: { member_ids: [fx.owner.id] } })).status).toBe(403);
    expect((await call("POST", `/channels/${general.id}/mute`, { cookie, body: { muted: true } })).status).toBe(200);
    expect((await call("POST", `/channels/${general.id}/mute`, { cookie, body: { muted: false } })).status).toBe(200);

    const admin = await signIn(fx.ownerEmail);
    const created = await call("POST", "/channels", { cookie: admin, body: { name: "HTTP Room", visibility: "private", member_ids: [fx.engineer.id] } });
    expect(created.status).toBe(200);
    expect((await call("PATCH", `/channels/${created.json.id}`, { cookie: admin, body: { topic: "via http", visibility: "private" } })).status).toBe(200);
    const outsider = await addEmployee(fx.workspaceId, "Http Outsider");
    expect((await call("POST", `/channels/${created.json.id}/members`, { cookie: admin, body: { member_ids: [outsider.id] } })).status).toBe(200);
    expect((await call("DELETE", `/channels/${created.json.id}/members`, { cookie: admin, body: { member_ids: [outsider.id] } })).status).toBe(200);
    expect((await call("DELETE", `/channels/${created.json.id}`, { cookie: admin })).status).toBe(200);
  });

  it("parses @all and @name mentions without mixing similar names", () => {
    const people = [
      { id: "1", display_name: "Ada Lovelace" },
      { id: "2", display_name: "Ada" },
      { id: "3", display_name: "Bob" },
    ];
    expect(parseMentions("hi @all", people, { allowAll: true }).all).toBe(true);
    expect(parseMentions("please see @all.", people, { allowAll: true }).all).toBe(true);
    expect(parseMentions("hi @allison", people, { allowAll: true }).all).toBe(false);
    expect(parseMentions("hi @all", people, { allowAll: false }).all).toBe(false);
    expect(canUseAllMention("channel", false)).toBe(true);
    expect(canUseAllMention("dm", true)).toBe(false);
    const both = parseMentions("hey @Ada Lovelace and @Bob", people, { allowAll: false });
    expect(both.member_ids).toEqual(["1", "3"]);
    expect(both.tokens.map((x) => x.label)).toEqual(["@Ada Lovelace", "@Bob"]);
    expect(parseMentions("hi @Ada", people, { allowAll: false }).member_ids).toEqual(["2"]);
    expect(parseMentions("email me@Ada.com", people, { allowAll: false }).member_ids).toEqual([]);
  });

  it("@all fans out to the channel, badges are distinct from unread, and mute hides @all but not a direct @name", async () => {
    const fx = await fixture();
    const other = await addEmployee(fx.workspaceId, "Regular User");
    const general = (await listChannels(fx.owner)).channels.find((c) => c.name === "General")!;
    const posted = await postMessage(fx.owner, general.id, { body: "Hello @all, standup is at 10:30" });
    expect(posted.mentions.all).toBe(true);
    expect(posted.mentions.mentions_me).toBe(false);
    expect(posted.mentions.tokens.some((t) => t.kind === "all")).toBe(true);

    const asEng = (await listMessages(fx.engineer, general.id)).items[0];
    expect(asEng.mentions.mentions_me).toBe(true);
    expect(asEng.mentions.all).toBe(true);
    const asOther = (await listMessages(other, general.id)).items[0];
    expect(asOther.mentions.mentions_me).toBe(true);

    const stored = await one(pool(), `select count(*)::int as n from message_mentions where message_id=$1 and via='all'`, [posted.id]);
    expect(stored.n).toBeGreaterThanOrEqual(2);

    const engList = (await listChannels(fx.engineer)).channels.find((c) => c.id === general.id)!;
    expect(engList.unread).toBe(1);
    expect(engList.mention_count).toBe(1);

    await muteChannel(fx.engineer, general.id, { muted: true });
    const muted = (await listChannels(fx.engineer)).channels.find((c) => c.id === general.id)!;
    expect(muted.unread).toBe(0);
    expect(muted.mention_count).toBe(0); // @all respects mute

    await postMessage(fx.owner, general.id, { body: `Hey @${fx.engineer.displayName}, can you take this?` });
    const stillMuted = (await listChannels(fx.engineer)).channels.find((c) => c.id === general.id)!;
    expect(stillMuted.unread).toBe(0);
    expect(stillMuted.mention_count).toBe(1); // direct @name still badges when muted

    const allNotes = await q(pool(), `select kind, title from notifications where recipient_id=$1 and payload->>'message_id' = $2`, [fx.engineer.id, posted.id]);
    expect(allNotes).toHaveLength(1);
    expect(allNotes[0].kind).toBe("channel_post");
    expect(allNotes[0].title).toBe(`${fx.owner.displayName} posted in #General`);

    await postMessage(fx.owner, general.id, { body: `Hello @all and @${fx.engineer.displayName} especially` });
    const bothMsg = (await listMessages(fx.owner, general.id)).items.at(-1)!;
    const engBoth = await q(pool(), `select kind from notifications where recipient_id=$1 and payload->>'message_id' = $2`, [fx.engineer.id, bothMsg.id]);
    const otherBoth = await q(pool(), `select kind from notifications where recipient_id=$1 and payload->>'message_id' = $2`, [other.id, bothMsg.id]);
    expect(engBoth.map((r) => r.kind)).toEqual(["channel_mention"]);
    expect(otherBoth.map((r) => r.kind)).toEqual(["channel_post"]);
    expect((await one(pool(), `select title from notifications where recipient_id=$1 and payload->>'message_id' = $2`, [fx.engineer.id, bothMsg.id])).title)
      .toBe(`${fx.owner.displayName} mentioned you in #General`);

    const dm = await openDm(fx.engineer, { member_ids: [other.id] });
    const ignored = await postMessage(fx.engineer, dm.id, { body: "ping @all everyone" });
    expect(ignored.mentions.all).toBe(false);
    const named = await postMessage(fx.engineer, dm.id, { body: `hi @${other.displayName}` });
    expect(named.mentions.people.map((p) => p.id)).toContain(other.id);
    expect(named.mentions.mentions_me).toBe(false);
    const otherDm = (await listChannels(other)).dms.find((d) => d.id === dm.id)!;
    expect(otherDm.mention_count).toBe(1);
    expect((await listMessages(other, dm.id)).items.find((m) => m.id === named.id)!.mentions.mentions_me).toBe(true);
    const dmNote = await one(pool(), `select kind, title from notifications where recipient_id=$1 and payload->>'message_id' = $2`, [other.id, named.id]);
    expect(dmNote.kind).toBe("mention");
    expect(dmNote.title).toBe(`${fx.engineer.displayName} mentioned you in a direct message`);
  });

  it("stores mentions over HTTP and exposes mention_count on the list", async () => {
    const fx = await fixture();
    const admin = await signIn(fx.ownerEmail);
    const list = await call("GET", "/channels", { cookie: admin });
    const general = list.json.channels.find((c: { name: string }) => c.name === "General");
    const posted = await call("POST", `/channels/${general.id}/messages`, { cookie: admin, body: { body: "FYI @all" } });
    expect(posted.status).toBe(200);
    expect(posted.json.mentions.all).toBe(true);
    const cookie = await signIn(fx.engineerEmail);
    const seen = await call("GET", "/channels", { cookie });
    const row = seen.json.channels.find((c: { id: string }) => c.id === general.id);
    expect(row.mention_count).toBeGreaterThanOrEqual(1);
    expect(row.unread).toBeGreaterThanOrEqual(1);
  });

});

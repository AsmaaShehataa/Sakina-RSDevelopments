"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, Bell, BellOff, Hash, Lock, MessageSquare, MoreHorizontal, Pencil, Plus, SendHorizontal, Settings, Smile, Trash2, UserMinus, X } from "lucide-react";
import { useT } from "@/lib/client/i18n";
import { api, useApi } from "@/lib/client/api";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { Avatar, Empty, ErrorState, Field, Modal, Spinner } from "@/components/ui";
import { fmtDate, fmtTimeOnly } from "@/lib/shared/format";
import s from "./channels.module.css";

type Person = { id: string; display_name: string };
type Named = { id: string; name: string };
type ChannelRow = {
  id: string; name: string; topic: string; visibility: "public" | "private"; is_default: boolean;
  scope: null | { kind: string; name: string }; unread: number; muted: boolean; mention_count: number; can_manage: boolean; members: Person[];
};
type DmRow = { id: string; members: Person[]; unread: number; muted: boolean; mention_count: number; last_message_at: string | null };
type ListData = { channels: ChannelRow[]; dms: DmRow[]; people: Person[]; can_manage_channels: boolean; can_moderate: boolean; scopes: { departments: Named[]; teams: Named[]; projects: Named[] } };
type Reaction = { emoji: string; count: number; mine: boolean };
type Msg = {
  id: string; parent_id: string | null; body: string; author_id: string; author_name: string; created_at: string;
  edited_at: string | null; deleted: boolean; reply_count: number; last_reply_at: string | null; reactions: Reaction[];
  can_edit: boolean; can_delete: boolean;
  mentions: { all: boolean; people: Person[]; mentions_me: boolean; tokens: { start: number; end: number; kind: "all" | "user"; label: string; member_id?: string }[] };
};
type MsgData = {
  channel: { id: string; kind: "channel" | "dm"; name: string | null; topic: string; visibility: string; is_default: boolean; members: Person[]; mentionables: Person[]; allow_all_mention: boolean };
  parent: Msg | null; items: Msg[];
};
const EMOJIS = ["👍", "❤️", "😂", "🎉", "🚀", "👀", "✅", "🙏"];

function dmLabel(dm: { members: Person[] }, meId: string | undefined, you: string) {
  const others = dm.members.filter((m) => m.id !== meId);
  if (!others.length) return `${dm.members[0]?.display_name ?? ""} — ${you}`;
  return others.map((m) => m.display_name).join(", ");
}


function MentionText({ body, mentions, edited }: { body: string; mentions?: Msg["mentions"]; edited?: boolean }) {
  const { t } = useT();
  const tokens = mentions?.tokens ?? [];
  const parts: ReactNode[] = [];
  let i = 0;
  tokens.forEach((tok, n) => {
    if (tok.start > i) parts.push(body.slice(i, tok.start));
    parts.push(<span key={n} className={s.mentionPill} data-mention={tok.kind}>{tok.label}</span>);
    i = tok.end;
  });
  if (i < body.length) parts.push(body.slice(i));
  return <div className={s.body}>{parts.length ? parts : body}{edited && <span className={s.edited}>{t("ch.edited")}</span>}</div>;
}

// ------------------------------------------------------------------ message list
function MessageList({ items, onThread, onChanged, tz, hour12, inThread }: {
  items: Msg[]; onThread?: (m: Msg) => void; onChanged: () => void; tz: string; hour12: boolean; inThread?: boolean;
}) {
  const { t, lang } = useT();
  const { error } = useToast();
  const confirm = useConfirm();
  const [picker, setPicker] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const today = fmtDate(new Date().toISOString());
  const yesterday = fmtDate(new Date(Date.now() - 86_400_000).toISOString());

  async function toggle(m: Msg, emoji: string) {
    setPicker(null);
    const mine = m.reactions.find((r) => r.emoji === emoji)?.mine;
    try {
      if (mine) await api("DELETE", `/messages/${m.id}/reactions?emoji=${encodeURIComponent(emoji)}`);
      else await api("POST", `/messages/${m.id}/reactions`, { emoji });
      onChanged();
    } catch (e) { error(e); }
  }
  async function saveEdit() {
    if (!editing || !editing.body.trim()) return;
    try {
      await api("PATCH", `/messages/${editing.id}`, { body: editing.body });
      setEditing(null);
      onChanged();
    } catch (e) { error(e); }
  }
  async function remove(m: Msg) {
    if (!(await confirm({ title: t("ch.delete_title"), message: t("ch.delete_msg"), confirmLabel: t("ch.delete"), danger: true }))) return;
    try {
      await api("DELETE", `/messages/${m.id}`);
      onChanged();
    } catch (e) { error(e); }
  }

  let lastDay = "";
  return (
    <>
      {items.map((m) => {
        const day = fmtDate(m.created_at);
        const showDay = !inThread && day !== lastDay;
        lastDay = day;
        return (
          <div key={m.id}>
            {showDay && <div className={s.day}>{day === today ? t("ch.today") : day === yesterday ? t("ch.yesterday") : day}</div>}
            <div className={`${s.msg}${m.mentions?.mentions_me ? ` ${s.msgMention}` : ""}`} data-msg={m.id} data-mentions-me={m.mentions?.mentions_me ? "1" : "0"}>
              <Avatar name={m.author_name} size={32} />
              <div className={s.msgMain}>
                <div className={s.msgHead}>
                  <span className={s.author}>{m.author_name}</span>
                  <span className={s.time}>{fmtTimeOnly(m.created_at, lang, tz, hour12)}</span>
                </div>
                {m.deleted ? (
                  <div className={s.deleted}>{t("ch.deleted")}</div>
                ) : editing?.id === m.id ? (
                  <div className={s.editBox}>
                    <textarea rows={2} value={editing.body} autoFocus onChange={(e) => setEditing({ id: m.id, body: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); saveEdit(); } if (e.key === "Escape") setEditing(null); }} />
                    <div className={s.editActions}>
                      <button type="button" className="btn primary" onClick={saveEdit}>{t("ch.save")}</button>
                      <button type="button" className="btn" onClick={() => setEditing(null)}>{t("ch.cancel")}</button>
                    </div>
                  </div>
                ) : (
                  <MentionText body={m.body} mentions={m.mentions} edited={!!m.edited_at} />
                )}
                {m.reactions.length > 0 && (
                  <div className={s.reactions}>
                    {m.reactions.map((r) => (
                      <button key={r.emoji} type="button" className={`${s.reaction}${r.mine ? ` ${s.reactionMine}` : ""}`} aria-pressed={r.mine} onClick={() => toggle(m, r.emoji)}>
                        <span>{r.emoji}</span><span>{r.count}</span>
                      </button>
                    ))}
                  </div>
                )}
                {!inThread && onThread && m.reply_count > 0 && (
                  <button type="button" className={s.threadLink} data-thread-open={m.id} onClick={() => onThread(m)}>
                    <MessageSquare size={13} /> {m.reply_count === 1 ? t("ch.reply_1") : t("ch.replies_n", { n: m.reply_count })}
                  </button>
                )}
              </div>
              {!m.deleted && (
                <div className={`${s.tools}${picker === m.id ? ` ${s.toolsOpen}` : ""}`}>
                  <button type="button" className={s.tool} title={t("ch.react")} aria-label={t("ch.react")} onClick={() => setPicker(picker === m.id ? null : m.id)}><Smile size={15} /></button>
                  {!inThread && onThread && <button type="button" className={s.tool} title={t("ch.reply")} aria-label={t("ch.reply")} onClick={() => onThread(m)}><MessageSquare size={15} /></button>}
                  {m.can_edit && <button type="button" className={s.tool} title={t("ch.edit")} aria-label={t("ch.edit")} onClick={() => setEditing({ id: m.id, body: m.body })}><Pencil size={14} /></button>}
                  {m.can_delete && <button type="button" className={s.tool} title={t("ch.delete")} aria-label={t("ch.delete")} onClick={() => remove(m)}><Trash2 size={14} /></button>}
                </div>
              )}
              {picker === m.id && (
                <div className={s.picker} role="menu">
                  {EMOJIS.map((e) => <button key={e} type="button" className={s.pick} onClick={() => toggle(m, e)}>{e}</button>)}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

function Composer({ placeholder, onSend, mentionables, allowAll, meId }: {
  placeholder: string; onSend: (body: string) => Promise<boolean>; mentionables: Person[]; allowAll: boolean; meId?: string;
}) {
  const { t } = useT();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIx, setActiveIx] = useState(0);
  const [query, setQuery] = useState<{ start: number; text: string } | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const people = mentionables.filter((p) => p.id !== meId);
  const q = (query?.text ?? "").toLocaleLowerCase();
  const options: { key: string; label: string; hint?: string; insert: string }[] = [];
  if (allowAll && "all".startsWith(q)) options.push({ key: "all", label: "@all", hint: t("ch.mention_all"), insert: "@all " });
  for (const p of people) {
    if (!q || p.display_name.toLocaleLowerCase().includes(q)) {
      options.push({ key: p.id, label: p.display_name, insert: `@${p.display_name} ` });
    }
  }
  function scan(value: string, caret: number) {
    const at = value.lastIndexOf("@", Math.max(0, caret - 1));
    if (at < 0) return null;
    if (at > 0 && /[A-Za-z0-9_]/.test(value[at - 1]!)) return null;
    const text = value.slice(at + 1, caret);
    if (text.includes("\n") || (text.includes(" ") && !people.some((p) => p.display_name.toLocaleLowerCase().startsWith(text.toLocaleLowerCase())))) return null;
    return { start: at, text };
  }
  function pick(opt: (typeof options)[number]) {
    if (!query) return;
    const next = body.slice(0, query.start) + opt.insert + body.slice((ta.current?.selectionStart ?? body.length));
    setBody(next);
    setQuery(null);
    setOpen(false);
    requestAnimationFrame(() => {
      const el = ta.current;
      if (!el) return;
      const pos = query.start + opt.insert.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }
  async function send() {
    if (!body.trim() || busy) return;
    if (open && options[activeIx]) { pick(options[activeIx]!); return; }
    setBusy(true);
    const ok = await onSend(body.trim());
    setBusy(false);
    if (ok) { setBody(""); setOpen(false); setQuery(null); }
  }
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (open && options.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); setActiveIx((i) => (i + 1) % options.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setActiveIx((i) => (i - 1 + options.length) % options.length); return; }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); pick(options[activeIx] ?? options[0]!); return; }
      if (e.key === "Escape") { e.preventDefault(); setOpen(false); return; }
    }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); send(); }
  }
  function onChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const value = e.target.value;
    setBody(value);
    const hit = scan(value, e.target.selectionStart ?? value.length);
    setQuery(hit);
    setOpen(!!hit);
    setActiveIx(0);
  }
  return (
    <div className={s.composer}>
      {open && (
        <div className={s.suggest} role="listbox" data-mention-suggest aria-label={t("ch.mention_search")}>
          {options.length === 0 ? (
            <div className={s.suggestHint}>{t("ch.mention_empty")}</div>
          ) : options.map((opt, i) => (
            <button key={opt.key} type="button" role="option" aria-selected={i === activeIx}
              className={`${s.suggestItem}${i === activeIx ? ` ${s.suggestOn}` : ""}`}
              onMouseDown={(ev) => { ev.preventDefault(); pick(opt); }}>
              <span>{opt.label}</span>
              {opt.hint && <span className={s.rowSuffix}>{opt.hint}</span>}
            </button>
          ))}
        </div>
      )}
      <div className={s.composerBox}>
        <textarea ref={ta} className={s.input} rows={1} value={body} placeholder={placeholder} maxLength={4000}
          onChange={onChange} onKeyDown={onKeyDown} />
        <button type="button" className={s.send} data-composer-send disabled={!body.trim() || busy} onClick={send} aria-label={t("ch.send")} title={t("ch.send")}><SendHorizontal size={16} /></button>
      </div>
      <div className={s.suggestHint}>{t("ch.mention_hint")}</div>
    </div>
  );
}

// ------------------------------------------------------------------ modals
function AddChannelModal({ data, onClose, onCreated, meId }: { data: ListData; onClose: () => void; onCreated: (id: string) => void; meId?: string }) {
  const { t } = useT();
  const { toast, error } = useToast();
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [scope, setScope] = useState("none");
  const [people, setPeople] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const hasScopes = data.scopes.departments.length + data.scopes.teams.length + data.scopes.projects.length > 0;
  async function create() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { name: name.trim(), topic: topic.trim(), visibility };
      if (visibility === "public") {
        const [kind, id] = scope.split(":");
        if (kind === "department") payload.department_id = id;
        if (kind === "team") payload.team_id = id;
        if (kind === "project") payload.project_id = id;
      } else payload.member_ids = people;
      const r = await api<{ id: string }>("POST", "/channels", payload);
      toast(t("ch.created"), "success");
      onCreated(r.id);
    } catch (e) { error(e); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={t("ch.add_channel")}>
      <div className={s.formGrid}>
        <Field label={t("ch.form.name")} required><input autoFocus maxLength={80} value={name} placeholder={t("ch.form.name_ph")} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t("ch.form.topic")}><input maxLength={250} value={topic} placeholder={t("ch.form.topic_ph")} onChange={(e) => setTopic(e.target.value)} /></Field>
        <Field label={t("ch.form.visibility")}>
          <div>
            <label className={s.radio}><input type="radio" checked={visibility === "public"} onChange={() => setVisibility("public")} /> <Hash size={14} /> {t("ch.form.public")}</label>
            <label className={s.radio}><input type="radio" checked={visibility === "private"} onChange={() => setVisibility("private")} /> <Lock size={14} /> {t("ch.form.private")}</label>
          </div>
        </Field>
        {visibility === "public" && hasScopes && (
          <Field label={t("ch.form.scope")}>
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="none">{t("ch.form.scope_all")}</option>
              {data.scopes.departments.map((x) => <option key={x.id} value={`department:${x.id}`}>{t("ch.form.scope_dept", { name: x.name })}</option>)}
              {data.scopes.teams.map((x) => <option key={x.id} value={`team:${x.id}`}>{t("ch.form.scope_team", { name: x.name })}</option>)}
              {data.scopes.projects.map((x) => <option key={x.id} value={`project:${x.id}`}>{t("ch.form.scope_project", { name: x.name })}</option>)}
            </select>
          </Field>
        )}
        {visibility === "private" && (
          <Field label={t("ch.form.people")}>
            <div className={s.peopleList}>
              {data.people.filter((p) => p.id !== meId).map((p) => (
                <label key={p.id} className={s.person}>
                  <input type="checkbox" checked={people.includes(p.id)} onChange={(e) => setPeople(e.target.checked ? [...people, p.id] : people.filter((x) => x !== p.id))} />
                  <Avatar name={p.display_name} size={22} /> {p.display_name}
                </label>
              ))}
            </div>
          </Field>
        )}
        <div className={s.formActions}>
          <button type="button" className="btn" onClick={onClose}>{t("ch.cancel")}</button>
          <button type="button" className="btn primary" disabled={busy || !name.trim()} onClick={create}>{t("ch.form.create")}</button>
        </div>
      </div>
    </Modal>
  );
}

function StartDmModal({ data, onClose, onOpened, meId }: { data: ListData; onClose: () => void; onOpened: (id: string) => void; meId?: string }) {
  const { t } = useT();
  const { error } = useToast();
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const list = data.people.filter((p) => p.id !== meId && p.display_name.toLowerCase().includes(search.trim().toLowerCase()));
  async function start() {
    try {
      const r = await api<{ id: string }>("POST", "/dms", { member_ids: picked });
      onOpened(r.id);
    } catch (e) { error(e); }
  }
  return (
    <Modal open onClose={onClose} title={t("ch.new_dm")} subtitle={t("ch.form.dm_hint")}>
      <div className={s.formGrid}>
        <input autoFocus value={search} placeholder={t("ch.form.search")} onChange={(e) => setSearch(e.target.value)} />
        <div className={s.peopleList}>
          {list.map((p) => (
            <label key={p.id} className={s.person}>
              <input type="checkbox" checked={picked.includes(p.id)} disabled={!picked.includes(p.id) && picked.length >= 7}
                onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />
              <Avatar name={p.display_name} size={22} /> {p.display_name}
            </label>
          ))}
        </div>
        <div className={s.formActions}>
          <button type="button" className="btn" onClick={onClose}>{t("ch.cancel")}</button>
          <button type="button" className="btn primary" disabled={!picked.length} onClick={start}>{t("ch.form.start")}</button>
        </div>
      </div>
    </Modal>
  );
}


function ChannelMenu({ muted, onMute }: { muted: boolean; onMute: () => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const id = window.setTimeout(() => document.addEventListener("click", close), 0);
    return () => { window.clearTimeout(id); document.removeEventListener("click", close); };
  }, [open]);
  return (
    <div className={s.menuWrap}>
      <button type="button" className="icon-btn" data-channel-menu aria-expanded={open} aria-haspopup="menu" aria-label={t("ch.channel_menu")}
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div className={s.menu} role="menu">
          <button type="button" role="menuitem" className={s.menuItem} data-mute-item onClick={() => { setOpen(false); onMute(); }}>
            {muted ? <Bell size={15} /> : <BellOff size={15} />} {muted ? t("ch.unmute") : t("ch.mute")}
          </button>
        </div>
      )}
    </div>
  );
}

function ChannelSettingsModal({ channel, people, onClose, onChanged, onDeleted }: {
  channel: ChannelRow; people: Person[]; onClose: () => void; onChanged: () => void; onDeleted: () => void;
}) {
  const { t } = useT();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const [name, setName] = useState(channel.name);
  const [topic, setTopic] = useState(channel.topic);
  const [visibility, setVisibility] = useState<"public" | "private">(channel.visibility);
  const [adding, setAdding] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const members = channel.members ?? [];
  const candidates = people.filter((p) => !members.some((m) => m.id === p.id));
  async function save() {
    setBusy(true);
    try {
      await api("PATCH", `/channels/${channel.id}`, { name: name.trim(), topic: topic.trim(), visibility });
      toast(t("ch.saved"), "success");
      onChanged();
    } catch (e) { error(e); } finally { setBusy(false); }
  }
  async function add() {
    if (!adding.length) return;
    setBusy(true);
    try {
      await api("POST", `/channels/${channel.id}/members`, { member_ids: adding });
      setAdding([]);
      toast(t("ch.member_added"), "success");
      onChanged();
    } catch (e) { error(e); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    setBusy(true);
    try {
      await api("DELETE", `/channels/${channel.id}/members`, { member_ids: [id] });
      toast(t("ch.member_removed"), "success");
      onChanged();
    } catch (e) { error(e); } finally { setBusy(false); }
  }
  async function destroy() {
    if (!(await confirm({ title: t("ch.delete_channel_title"), message: t("ch.delete_channel_msg"), confirmLabel: t("ch.delete_channel"), danger: true }))) return;
    setBusy(true);
    try {
      await api("DELETE", `/channels/${channel.id}`);
      onDeleted();
    } catch (e) { error(e); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={t("ch.settings")} wide>
      <div className={s.formGrid} data-channel-settings>
        <Field label={t("ch.form.name")} required><input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t("ch.form.topic")}><input maxLength={250} value={topic} placeholder={t("ch.form.topic_ph")} onChange={(e) => setTopic(e.target.value)} /></Field>
        <Field label={t("ch.form.visibility")}>
          <div>
            <label className={s.radio}><input type="radio" checked={visibility === "public"} onChange={() => setVisibility("public")} /> <Hash size={14} /> {t("ch.form.public")}</label>
            <label className={s.radio}><input type="radio" checked={visibility === "private"} onChange={() => setVisibility("private")} /> <Lock size={14} /> {t("ch.form.private")}</label>
          </div>
        </Field>
        {channel.visibility === "private" && (
          <Field label={t("ch.members")}>
            <div className={s.peopleList}>
              {members.length === 0 && <div className={s.rowSuffix} style={{ padding: 8 }}>{t("ch.no_members")}</div>}
              {members.map((m) => (
                <div key={m.id} className={s.memberChip}>
                  <Avatar name={m.display_name} size={22} /> {m.display_name}
                  <button type="button" className="icon-btn" data-remove-member={m.id} aria-label={`${t("ch.remove_member")} ${m.display_name}`} title={t("ch.remove_member")} onClick={() => remove(m.id)} disabled={busy}>
                    <UserMinus size={14} />
                  </button>
                </div>
              ))}
            </div>
            {candidates.length > 0 && visibility === "private" && (
              <>
                <div className={s.peopleList} style={{ marginTop: 8 }}>
                  {candidates.map((p) => (
                    <label key={p.id} className={s.person}>
                      <input type="checkbox" checked={adding.includes(p.id)} onChange={(e) => setAdding(e.target.checked ? [...adding, p.id] : adding.filter((x) => x !== p.id))} />
                      <Avatar name={p.display_name} size={22} /> {p.display_name}
                    </label>
                  ))}
                </div>
                <button type="button" className="btn" style={{ marginTop: 8 }} disabled={!adding.length || busy} onClick={add}>{t("ch.add_members")}</button>
              </>
            )}
          </Field>
        )}
        <div className={s.formActions}>
          {!channel.is_default && (
            <button type="button" className="btn danger" style={{ marginInlineEnd: "auto" }} disabled={busy} onClick={destroy}>{t("ch.delete_channel")}</button>
          )}
          <button type="button" className="btn" onClick={onClose}>{t("ch.cancel")}</button>
          <button type="button" className="btn primary" disabled={!name.trim() || busy} onClick={save}>{t("ch.save")}</button>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ page
export default function ChannelsPage() {
  const { t } = useT();
  const { session } = useSession();
  const { error } = useToast();
  useCrumbs([{ label: t("nav.team_space"), href: "/team-space" }, { label: t("nav.channels") }]);
  const meId = session?.me.id;
  const tz = session?.workspace.timezone ?? "Africa/Cairo";
  const hour12 = (session?.workspace.time_format ?? "12-hour") !== "24-hour";
  const wsName = session?.workspace.name ?? "";

  const [live, setLive] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [thread, setThread] = useState<string | null>(null);
  const [modal, setModal] = useState<"channel" | "dm" | "settings" | null>(null);
  const poll = live ? 30_000 : 5_000;

  const list = useApi<ListData>("/channels", { poll });
  const msgs = useApi<MsgData>(active ? `/channels/${active}/messages` : null, { poll });
  const thr = useApi<MsgData>(active && thread ? `/channels/${active}/messages?parent=${thread}` : null, { poll });
  const [extras, setExtras] = useState<Msg[]>([]);

  // Initial selection: ?c=<id> deep link, else the first default channel.
  useEffect(() => {
    if (active || !list.data) return;
    const wanted = new URLSearchParams(window.location.search).get("c");
    const all = [...list.data.channels.map((c) => c.id), ...list.data.dms.map((d) => d.id)];
    const pick = wanted && all.includes(wanted) ? wanted : (typeof window !== "undefined" && window.innerWidth > 820 ? list.data.channels[0]?.id ?? null : null);
    if (pick) setActive(pick);
  }, [list.data, active]);

  const select = useCallback((id: string) => {
    setActive(id);
    setThread(null);
    setExtras([]);
    const u = new URL(window.location.href);
    u.searchParams.set("c", id);
    u.searchParams.delete("m");
    u.searchParams.delete("thread");
    window.history.replaceState(null, "", u.toString());
  }, []);

  useEffect(() => {
    if (!msgs.data || msgs.data.channel.id !== active) return;
    setExtras((prev) => prev.filter((x) => !msgs.data!.items.some((m) => m.id === x.id)));
    const mid = new URLSearchParams(window.location.search).get("m");
    const tid = new URLSearchParams(window.location.search).get("thread");
    if (tid) setThread(tid);
    if (mid) {
      requestAnimationFrame(() => document.querySelector(`[data-msg="${mid}"]`)?.scrollIntoView({ block: "center" }));
    }
  }, [msgs.data, active]);

  // Live updates over Server-Sent Events; polling (above) is the fallback.
  const refs = useRef({ list: list.refresh, msgs: msgs.refresh, thr: thr.refresh, active, thread });
  refs.current = { list: list.refresh, msgs: msgs.refresh, thr: thr.refresh, active, thread };
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const es = new EventSource("/api/channels/stream");
    const on = (ev: MessageEvent) => {
      let d: { channel_id?: string; parent_id?: string | null } = {};
      try { d = JSON.parse(ev.data); } catch {}
      const r = refs.current;
      r.list();
      if (d.channel_id && d.channel_id === r.active) {
        r.msgs();
        if (r.thread) r.thr();
      }
    };
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    ["message", "reaction", "channel"].forEach((k) => es.addEventListener(k, on as EventListener));
    return () => es.close();
  }, []);

  // Mark the open conversation read when its newest message changes.
  const newest = msgs.data?.items[msgs.data.items.length - 1]?.id;
  useEffect(() => {
    if (!active || !msgs.data || msgs.data.channel.id !== active) return;
    api("POST", `/channels/${active}/read`).then(() => list.refresh()).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, newest]);

  // Keep the message list pinned to the bottom.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [active, newest]);

  const current = msgs.data && msgs.data.channel.id === active ? msgs.data : null;
  const selfDm = useMemo(() => list.data?.dms.find((d) => d.members.length === 1 && d.members[0].id === meId) ?? null, [list.data, meId]);

  async function openSelf() {
    if (selfDm) return select(selfDm.id);
    try {
      const r = await api<{ id: string }>("POST", "/dms", { member_ids: [] });
      list.refresh();
      select(r.id);
    } catch (e) { error(e); }
  }
  async function send(body: string, parent?: string) {
    if (!active) return false;
    try {
      const created = await api<Msg>("POST", `/channels/${active}/messages`, parent ? { body, parent_id: parent } : { body });
      if (!parent) setExtras((prev) => prev.some((m) => m.id === created.id) ? prev : [...prev, created]);
      await msgs.refresh();
      if (parent) await thr.refresh();
      list.refresh();
      return true;
    } catch (e) { error(e); return false; }
  }
  async function setMuted(id: string, muted: boolean) {
    try {
      await api("POST", `/channels/${id}/mute`, { muted });
      list.refresh();
    } catch (e) { error(e); }
  }

  if (list.loading && !list.data) return <div className="center-fill"><Spinner size={20} /></div>;
  if (list.error && !list.data) return <ErrorState message={list.error.message} onRetry={list.reload} />;
  if (!list.data) return null;
  const data = list.data;
  const activeChannel = data.channels.find((c) => c.id === active) ?? null;
  const activeDm = data.dms.find((d) => d.id === active) ?? null;
  const title = activeChannel ? activeChannel.name : activeDm ? dmLabel(activeDm, meId, t("ch.you")) : "";
  const otherDms = data.dms.filter((d) => d.id !== selfDm?.id);
  const me = data.people.find((p) => p.id === meId);
  const paneItems = current ? [...current.items, ...extras.filter((x) => !current.items.some((m) => m.id === x.id) && !x.parent_id)] : [];
  const mentionables = current?.channel.mentionables ?? (activeChannel?.members.length ? activeChannel.members : data.people);
  const allowAll = current?.channel.allow_all_mention ?? !!activeChannel;

  return (
    <div className="page stack" style={{ gap: 12 }}>
      <div className={`${s.shell}${thread ? ` ${s.withThread}` : ""}${active ? ` ${s.shellPaneOpen}` : ""}`}>
        {/* ---- left panel */}
        <nav className={s.side} aria-label={t("ch.channels")}>
          <div className={s.sideHead}>
            <span>{t("ch.channels")}</span>
            {data.can_manage_channels && (
              <button type="button" className={s.plus} aria-label={t("ch.add_channel")} title={t("ch.add_channel")} onClick={() => setModal("channel")}><Plus size={15} /></button>
            )}
          </div>
          {data.channels.map((c) => (
            <button key={c.id} type="button" className={`${s.row}${c.id === active ? ` ${s.rowOn}` : ""}${c.unread ? ` ${s.rowUnread}` : ""}${c.muted ? ` ${s.rowMuted}` : ""}`} onClick={() => select(c.id)}
              aria-current={c.id === active ? "page" : undefined}>
              <span className={s.rowIcon}>
                {c.visibility === "private" ? <Lock size={15} /> : <Hash size={16} />}
                {(c.is_default && c.name === "General" && wsName) || c.scope ? <span className={s.badgeMini}>{((c.scope?.name ?? wsName)[0] ?? "").toUpperCase()}</span> : null}
              </span>
              <span className={s.rowName}>
                {c.name}
                {c.scope ? <span className={s.rowSuffix}> - {c.scope.name}</span> : c.is_default && c.name === "General" && wsName ? <span className={s.rowSuffix}> - {wsName}</span> : null}
              </span>
              {c.muted && <span className={s.muteMark} title={t("ch.muted")}><BellOff size={13} /></span>}
              {c.mention_count > 0 && c.id !== active && <span className={s.mentionBadge} data-mention-badge aria-label={t("ch.mentions_n", { n: c.mention_count })}>@{c.mention_count}</span>}
              {c.unread > 0 && c.id !== active && !c.muted && <span className={s.unread} aria-label={t("ch.unread_n", { n: c.unread })}>{c.unread}</span>}
            </button>
          ))}
          {data.can_manage_channels && (
            <button type="button" className={`${s.row} ${s.addRow}`} onClick={() => setModal("channel")}><Plus size={15} /> {t("ch.add_channel")}</button>
          )}

          <div className={s.sideGap} />
          <div className={s.sideHead}>
            <span>{t("ch.dms")}</span>
            <button type="button" className={s.plus} aria-label={t("ch.new_dm")} title={t("ch.new_dm")} onClick={() => setModal("dm")}><Plus size={15} /></button>
          </div>
          {me && (
            <button type="button" className={`${s.row}${selfDm && selfDm.id === active ? ` ${s.rowOn}` : ""}`} onClick={openSelf}>
              <span className={s.avatarWrap}><Avatar name={me.display_name} size={22} /><span className={s.online} /></span>
              <span className={s.rowName}>{me.display_name} <span className={s.rowSuffix}>— {t("ch.you")}</span></span>
            </button>
          )}
          {otherDms.map((d) => {
            const others = d.members.filter((m) => m.id !== meId);
            return (
              <button key={d.id} type="button" className={`${s.row}${d.id === active ? ` ${s.rowOn}` : ""}${d.unread ? ` ${s.rowUnread}` : ""}${d.muted ? ` ${s.rowMuted}` : ""}`} onClick={() => select(d.id)}>
                <span className={s.avatarWrap}><Avatar name={others[0]?.display_name ?? "?"} size={22} /></span>
                <span className={s.rowName}>{dmLabel(d, meId, t("ch.you"))}</span>
                {d.muted && <span className={s.muteMark} title={t("ch.muted")}><BellOff size={13} /></span>}
                {d.mention_count > 0 && d.id !== active && <span className={s.mentionBadge} data-mention-badge aria-label={t("ch.mentions_n", { n: d.mention_count })}>@{d.mention_count}</span>}
                {d.unread > 0 && d.id !== active && !d.muted && <span className={s.unread}>{d.unread}</span>}
              </button>
            );
          })}
          <button type="button" className={`${s.row} ${s.addRow}`} onClick={() => setModal("dm")}><Plus size={15} /> {t("ch.new_dm")}</button>
        </nav>

        {/* ---- message pane */}
        <section className={s.pane} aria-label={title || t("ch.title")}>
          {!active ? (
            <div className={s.center}><Empty icon={<Hash size={22} />} title={t("ch.pick_title")} hint={t("ch.pick_hint")} /></div>
          ) : (
            <>
              <div className={s.paneHead}>
                <button type="button" className={`icon-btn ${s.back}`} aria-label={t("ch.back")} onClick={() => setActive(null)}><ArrowLeft size={16} /></button>
                <div className={s.paneTitle}>
                  {activeChannel ? (activeChannel.visibility === "private" ? <Lock size={15} /> : <Hash size={16} />) : null}
                  <span>{title}</span>
                </div>
                <div className={s.paneTopic}>{activeChannel?.topic ?? ""}</div>
                <span className={s.live} title={live ? t("ch.live") : t("ch.offline")}><i className={`${s.liveDot}${live ? "" : ` ${s.liveDotOff}`}`} />{live ? t("ch.live") : ""}</span>
                {activeChannel && (
                  <>
                    {activeChannel.can_manage && (
                      <button type="button" className="icon-btn" data-channel-settings aria-label={t("ch.settings")} title={t("ch.settings")} onClick={() => setModal("settings")}>
                        <Settings size={15} />
                      </button>
                    )}
                    <ChannelMenu muted={activeChannel.muted} onMute={() => setMuted(activeChannel.id, !activeChannel.muted)} />
                  </>
                )}
                {activeDm && (
                  <ChannelMenu muted={activeDm.muted} onMute={() => setMuted(activeDm.id, !activeDm.muted)} />
                )}
              </div>
              <div className={s.msgs} ref={scroller}>
                {!current ? (
                  msgs.error ? <ErrorState message={msgs.error.message} onRetry={msgs.reload} /> : <div className={s.center}><Spinner size={18} /></div>
                ) : paneItems.length === 0 ? (
                  <div className={s.center}><Empty icon={<MessageSquare size={22} />} title={t("ch.empty_title")} hint={t("ch.empty_hint")} /></div>
                ) : (
                  <MessageList items={paneItems} tz={tz} hour12={hour12} onThread={(m) => setThread(m.id)} onChanged={() => { msgs.refresh(); thr.refresh(); }} />
                )}
              </div>
              <Composer key={active} placeholder={t("ch.composer_ph", { name: activeChannel ? `#${activeChannel.name}` : title })} onSend={(b) => send(b)} mentionables={mentionables} allowAll={allowAll} meId={meId} />
            </>
          )}
        </section>

        {/* ---- thread panel */}
        {active && thread && (
          <aside className={s.thread} aria-label={t("ch.thread")}>
            <div className={s.paneHead}>
              <div className={s.paneTitle}><MessageSquare size={15} /> {t("ch.thread")}</div>
              <div className={s.paneTopic}>{title}</div>
              <button type="button" className="icon-btn" aria-label={t("ch.close_thread")} onClick={() => setThread(null)}><X size={16} /></button>
            </div>
            <div className={s.msgs}>
              {!thr.data || thr.data.parent?.id !== thread ? (
                thr.error ? <ErrorState message={thr.error.message} onRetry={thr.reload} /> : <div className={s.center}><Spinner size={18} /></div>
              ) : (
                <>
                  <div className={s.threadParent}>
                    <MessageList items={[thr.data.parent!]} tz={tz} hour12={hour12} inThread onChanged={() => { thr.refresh(); msgs.refresh(); }} />
                  </div>
                  <MessageList items={thr.data.items} tz={tz} hour12={hour12} inThread onChanged={() => { thr.refresh(); msgs.refresh(); }} />
                </>
              )}
            </div>
            <Composer key={thread} placeholder={t("ch.reply_ph")} onSend={(b) => send(b, thread)} mentionables={mentionables} allowAll={allowAll} meId={meId} />
          </aside>
        )}
      </div>

      {modal === "channel" && data.can_manage_channels && <AddChannelModal data={data} meId={meId} onClose={() => setModal(null)} onCreated={(id) => { setModal(null); list.refresh(); select(id); }} />}
      {modal === "dm" && <StartDmModal data={data} meId={meId} onClose={() => setModal(null)} onOpened={(id) => { setModal(null); list.refresh(); select(id); }} />}
      {modal === "settings" && activeChannel?.can_manage && (
        <ChannelSettingsModal
          key={activeChannel.id + String(activeChannel.members.map((m) => m.id).join(",")) + activeChannel.visibility + activeChannel.topic + activeChannel.name}
          channel={activeChannel}
          people={data.people}
          onClose={() => setModal(null)}
          onChanged={() => list.refresh()}
          onDeleted={() => { setModal(null); setActive(null); list.refresh(); }}
        />
      )}
    </div>
  );
}

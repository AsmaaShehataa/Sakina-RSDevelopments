"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FileText, Plus, Trash2, Users } from "lucide-react";
import type { JSONContent } from "@tiptap/react";
import { del, newKey, patch, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { BlockNotesEditor, EMPTY_NOTES_DOC } from "@/components/block-notes-editor";
import { Avatar, Empty, ErrorState, Spinner } from "@/components/ui";

type NotesTab = "my" | "shared";

type PersonalNote = {
  id: string;
  title: string;
  notes_doc: JSONContent;
  version: number;
  updated_at: string;
};

type MemberLite = { id: string; display_name: string; email?: string | null; state: string };

type SharedReply = {
  id: string;
  note_id: string;
  body_doc: JSONContent;
  created_at: string;
  author: { id: string; display_name: string | null };
};

type SharedNote = {
  id: string;
  title: string;
  notes_doc: JSONContent;
  version: number;
  updated_at: string;
  author: { id: string; display_name: string | null };
  reply_count: number;
  participant_ids: string[];
  can_edit: boolean;
  replies?: SharedReply[];
};

function textToDoc(text: string): JSONContent {
  const trimmed = text.trim();
  if (!trimmed) return EMPTY_NOTES_DOC;
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: trimmed }] }],
  };
}

function docToPlain(doc: JSONContent | null | undefined): string {
  if (!doc?.content) return "";
  const parts: string[] = [];
  const walk = (nodes: any[]) => {
    for (const n of nodes) {
      if (n.type === "text" && n.text) parts.push(n.text);
      if (n.content) walk(n.content);
    }
  };
  walk(doc.content as any[]);
  return parts.join(" ").trim();
}

function mentionIdsFromText(body: string, members: MemberLite[]) {
  const lower = body.toLowerCase();
  return members
    .filter((m) => {
      if (lower.includes(("@" + m.display_name).toLowerCase())) return true;
      if (m.email && lower.includes(("@" + m.email).toLowerCase())) return true;
      return false;
    })
    .map((m) => m.id);
}

function AtMentionInput({
  members,
  selected,
  onChange,
  placeholder,
  label,
  hint,
}: {
  members: MemberLite[];
  selected: string[];
  onChange: (ids: string[]) => void;
  placeholder: string;
  label: string;
  hint: string;
}) {
  const { t } = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);

  const selectedMembers = useMemo(
    () => members.filter((m) => selected.includes(m.id)),
    [members, selected],
  );

  const candidates =
    mentionQuery === null
      ? []
      : members
          .filter((m) => !selected.includes(m.id))
          .filter((m) => {
            const q = mentionQuery.toLowerCase();
            if (!q) return true;
            return m.display_name.toLowerCase().includes(q) || (m.email?.toLowerCase().includes(q) ?? false);
          })
          .slice(0, 8);

  const detectMention = (next: string, caret: number) => {
    const before = next.slice(0, caret);
    const m = before.match(/(^|[\s([{])@([^\s@]*)$/);
    if (!m) {
      setMentionQuery(null);
      return;
    }
    setMentionQuery(m[2] ?? "");
    setMentionIndex(0);
  };

  const pick = (m: MemberLite) => {
    if (!selected.includes(m.id)) onChange([...selected, m.id]);
    setValue("");
    setMentionQuery(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  return (
    <div className="ms-notes-share">
      <div className="ms-notes-share-label">{label}</div>
      <p className="muted tiny">{hint}</p>
      <div className="ms-notes-share-field">
        <input
          ref={inputRef}
          className="ms-notes-share-input"
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            const next = e.target.value;
            setValue(next);
            detectMention(next, e.target.selectionStart ?? next.length);
          }}
          onClick={(e) => detectMention(value, (e.target as HTMLInputElement).selectionStart ?? value.length)}
          onKeyDown={(e) => {
            if (mentionQuery === null || !candidates.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setMentionIndex((i) => Math.min(i + 1, candidates.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setMentionIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              const m = candidates[mentionIndex];
              if (m) pick(m);
            } else if (e.key === "Escape") {
              setMentionQuery(null);
            }
          }}
        />
        {mentionQuery !== null ? (
          <div className="mention-menu" role="listbox">
            {candidates.length === 0 ? (
              <div className="mention-empty muted tiny">{t("task.mention_none")}</div>
            ) : (
              candidates.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  role="option"
                  aria-selected={i === mentionIndex}
                  className={`mention-option${i === mentionIndex ? " active" : ""}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(m);
                  }}
                >
                  <Avatar name={m.display_name} size={22} />
                  <span className="mention-option-text">
                    <strong>{m.display_name}</strong>
                    {m.email ? <span className="muted tiny">{m.email}</span> : null}
                  </span>
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>
      {selectedMembers.length ? (
        <div className="ms-notes-share-selected">
          {selectedMembers.map((m) => (
            <span key={m.id} className="ms-notes-share-chip">
              <Avatar name={m.display_name} size={18} />
              <span>{m.display_name}</span>
              <button
                type="button"
                className="ms-notes-share-chip-x"
                aria-label={t("my_space.notes.remove_person")}
                onClick={() => onChange(selected.filter((id) => id !== m.id))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function NotesPage() {
  const { t } = useT();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const { session } = useSession();
  const meId = session?.me?.id ?? "";
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab: NotesTab = searchParams.get("tab") === "shared" ? "shared" : "my";

  useCrumbs([{ label: t("nav.my_space") }, { label: t("my_space.notes.title") }]);

  const setTab = (next: NotesTab) => {
    const q = new URLSearchParams(searchParams.toString());
    if (next === "my") q.delete("tab");
    else q.set("tab", next);
    const s = q.toString();
    router.replace(s ? `/my-space/notes?${s}` : "/my-space/notes");
  };

  const membersApi = useApi<{ items: MemberLite[] }>("/members");
  const orgMembers = useMemo(
    () => (membersApi.data?.items ?? []).filter((m) => m.state === "active" && m.id !== meId),
    [membersApi.data?.items, meId],
  );

  // -------------------- My Notes --------------------
  const { data, error: loadError, loading, refresh } = useApi<{ items: PersonalNote[] }>(
    tab === "my" ? "/personal-notes" : null,
  );
  const [localItems, setLocalItems] = useState<PersonalNote[] | null>(null);
  const items = localItems ?? data?.items ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data?.items) return;
    setLocalItems((prev) => {
      if (!prev) return data.items;
      const byId = new Map(prev.map((n) => [n.id, n]));
      return data.items.map((server) => {
        const local = byId.get(server.id);
        if (local && local.version >= server.version) return local;
        return server;
      });
    });
  }, [data?.items]);

  useEffect(() => {
    if (tab !== "my") return;
    if (!selectedId && items.length) setSelectedId(items[0]!.id);
    if (selectedId && items.length && !items.some((n) => n.id === selectedId)) {
      setSelectedId(items[0]?.id ?? null);
    }
  }, [items, selectedId, tab]);

  const selected = useMemo(() => items.find((n) => n.id === selectedId) ?? null, [items, selectedId]);

  useEffect(() => {
    if (tab === "my") setTitleDraft(selected?.title ?? "");
  }, [selected?.id, selected?.title, tab]);

  const upsertLocal = useCallback(
    (note: PersonalNote) => {
      setLocalItems((prev) => {
        const base = prev ?? data?.items ?? [];
        const i = base.findIndex((n) => n.id === note.id);
        if (i < 0) return [note, ...base];
        const next = base.slice();
        next[i] = { ...next[i]!, ...note };
        return next;
      });
    },
    [data?.items],
  );

  const createNote = async () => {
    setBusy(true);
    try {
      const note = await post<PersonalNote>("/personal-notes", { title: t("my_space.notes.untitled") }, newKey());
      upsertLocal(note);
      setSelectedId(note.id);
      toast(t("my_space.notes.created"), "success");
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const saveTitle = async () => {
    if (!selected) return;
    const next = titleDraft.trim() || t("my_space.notes.untitled");
    if (next === selected.title) return;
    try {
      const updated = await patch<PersonalNote>(`/personal-notes/${selected.id}`, {
        expected_version: selected.version,
        title: next,
      });
      upsertLocal(updated);
      setSelectedId(updated.id);
    } catch (e) {
      error(e);
      setTitleDraft(selected.title);
    }
  };

  const onSaveDoc = useCallback(
    async (doc: JSONContent, expectedVersion: number) => {
      if (!selected) return { version: expectedVersion };
      const noteId = selected.id;
      const updated = await patch<PersonalNote>(`/personal-notes/${noteId}`, {
        expected_version: expectedVersion,
        notes_doc: doc,
      });
      setLocalItems((prev) => {
        const base = prev ?? data?.items ?? [];
        return base.map((n) =>
          n.id === noteId ? { ...n, version: updated.version, updated_at: updated.updated_at, notes_doc: doc } : n,
        );
      });
      return { version: updated.version };
    },
    [selected, data?.items],
  );

  const remove = async (note: PersonalNote) => {
    const ok = await confirm({
      title: t("my_space.notes.delete"),
      message: t("my_space.notes.delete_confirm", { title: note.title }),
      confirmLabel: t("my_space.notes.delete"),
      danger: true,
    });
    if (!ok) return;
    try {
      await del(`/personal-notes/${note.id}`);
      setLocalItems((prev) => (prev ?? data?.items ?? []).filter((n) => n.id !== note.id));
      if (selectedId === note.id) setSelectedId(null);
      toast(t("my_space.notes.deleted"), "success");
    } catch (e) {
      error(e);
    }
  };

  // -------------------- Shared Notes --------------------
  const {
    data: sharedData,
    error: sharedError,
    loading: sharedLoading,
    refresh: refreshShared,
  } = useApi<{ items: SharedNote[] }>(tab === "shared" ? "/shared-notes" : null);
  const sharedItems = sharedData?.items ?? [];
  const [sharedSelectedId, setSharedSelectedId] = useState<string | null>(null);
  const [sharedTitleDraft, setSharedTitleDraft] = useState("");
  const [shareWith, setShareWith] = useState<string[]>([]);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyMentionQuery, setReplyMentionQuery] = useState<string | null>(null);
  const [replyMentionIndex, setReplyMentionIndex] = useState(0);
  const replyRef = useRef<HTMLTextAreaElement>(null);

  const {
    data: sharedDetail,
    error: sharedDetailError,
    loading: sharedDetailLoading,
    refresh: refreshSharedDetail,
  } = useApi<SharedNote>(tab === "shared" && sharedSelectedId ? `/shared-notes/${sharedSelectedId}` : null);

  useEffect(() => {
    if (tab !== "shared") return;
    if (!sharedSelectedId && sharedItems.length) setSharedSelectedId(sharedItems[0]!.id);
    if (sharedSelectedId && sharedItems.length && !sharedItems.some((n) => n.id === sharedSelectedId)) {
      setSharedSelectedId(sharedItems[0]?.id ?? null);
    }
  }, [sharedItems, sharedSelectedId, tab]);

  useEffect(() => {
    if (tab !== "shared") return;
    setSharedTitleDraft(sharedDetail?.title ?? "");
    setShareWith(sharedDetail?.participant_ids ?? []);
    setReplyText("");
    setReplyMentionQuery(null);
  }, [sharedDetail?.id, sharedDetail?.title, sharedDetail?.participant_ids, tab]);

  const createShared = async () => {
    setBusy(true);
    try {
      const note = await post<SharedNote>("/shared-notes", { title: t("my_space.notes.untitled") }, newKey());
      refreshShared();
      setSharedSelectedId(note.id);
      setShareWith([]);
      toast(t("my_space.notes.created"), "success");
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const saveSharedTitle = async () => {
    if (!sharedDetail?.can_edit) return;
    const next = sharedTitleDraft.trim() || t("my_space.notes.untitled");
    if (next === sharedDetail.title) return;
    try {
      await patch<SharedNote>(`/shared-notes/${sharedDetail.id}`, {
        expected_version: sharedDetail.version,
        title: next,
      });
      refreshShared();
      refreshSharedDetail();
    } catch (e) {
      error(e);
      setSharedTitleDraft(sharedDetail.title);
    }
  };

  const onSaveSharedDoc = useCallback(
    async (doc: JSONContent, expectedVersion: number) => {
      if (!sharedDetail?.can_edit) return { version: expectedVersion };
      const updated = await patch<SharedNote>(`/shared-notes/${sharedDetail.id}`, {
        expected_version: expectedVersion,
        notes_doc: doc,
      });
      return { version: updated.version };
    },
    [sharedDetail],
  );

  const applyShares = async () => {
    if (!sharedDetail?.can_edit) return;
    if (!shareWith.length) return;
    setBusy(true);
    try {
      await patch<SharedNote>(`/shared-notes/${sharedDetail.id}`, {
        expected_version: sharedDetail.version,
        share_with: shareWith,
        mention_ids: shareWith,
      });
      refreshShared();
      refreshSharedDetail();
      toast(t("my_space.notes.shared_success"), "success");
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const removeShared = async (note: SharedNote) => {
    if (!note.can_edit) return;
    const ok = await confirm({
      title: t("my_space.notes.delete"),
      message: t("my_space.notes.delete_confirm", { title: note.title }),
      confirmLabel: t("my_space.notes.delete"),
      danger: true,
    });
    if (!ok) return;
    try {
      await del(`/shared-notes/${note.id}`);
      if (sharedSelectedId === note.id) setSharedSelectedId(null);
      refreshShared();
      toast(t("my_space.notes.deleted"), "success");
    } catch (e) {
      error(e);
    }
  };

  const replyCandidates =
    replyMentionQuery === null
      ? []
      : orgMembers
          .filter((m) => {
            const q = replyMentionQuery.toLowerCase();
            if (!q) return true;
            return m.display_name.toLowerCase().includes(q) || (m.email?.toLowerCase().includes(q) ?? false);
          })
          .slice(0, 8);

  const detectReplyMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const m = before.match(/(^|[\s([{])@([^\s@]*)$/);
    if (!m) {
      setReplyMentionQuery(null);
      return;
    }
    setReplyMentionQuery(m[2] ?? "");
    setReplyMentionIndex(0);
  };

  const insertReplyMention = (m: MemberLite) => {
    const el = replyRef.current;
    if (!el) return;
    const caret = el.selectionStart ?? replyText.length;
    const before = replyText.slice(0, caret);
    const after = replyText.slice(caret);
    const replaced = before.replace(/(^|[\s([{])@([^\s@]*)$/, `$1@${m.display_name} `);
    const next = replaced + after;
    setReplyText(next);
    setReplyMentionQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(replaced.length, replaced.length);
    });
  };

  const sendReply = async () => {
    if (!sharedDetail || !replyText.trim()) return;
    setReplyBusy(true);
    try {
      await post(`/shared-notes/${sharedDetail.id}/replies`, {
        body_doc: textToDoc(replyText),
        mention_ids: mentionIdsFromText(replyText, orgMembers),
      });
      setReplyText("");
      setReplyMentionQuery(null);
      refreshSharedDetail();
      refreshShared();
      toast(t("my_space.notes.reply_sent"), "success");
    } catch (e) {
      error(e);
    } finally {
      setReplyBusy(false);
    }
  };

  const removeReply = async (reply: SharedReply) => {
    if (!sharedDetail) return;
    const ok = await confirm({
      title: t("my_space.notes.reply_delete"),
      message: t("my_space.notes.reply_delete_confirm"),
      confirmLabel: t("my_space.notes.reply_delete"),
      danger: true,
    });
    if (!ok) return;
    try {
      await del(`/shared-notes/${sharedDetail.id}/replies/${reply.id}`);
      refreshSharedDetail();
      refreshShared();
    } catch (e) {
      error(e);
    }
  };

  return (
    <div className="page ms-notes">
      <div className="page-head ms-notes-head">
        <div>
          <h1>{t("my_space.notes.title")}</h1>
          <p className="page-sub">{t("my_space.notes.subtitle")}</p>
        </div>
        <button
          type="button"
          className="btn primary"
          onClick={() => void (tab === "my" ? createNote() : createShared())}
          disabled={busy}
        >
          <Plus size={16} /> {tab === "my" ? t("my_space.notes.new") : t("my_space.notes.new_shared")}
        </button>
      </div>

      <div className="ms-notes-tabs" role="tablist" aria-label={t("my_space.notes.title")}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "my"}
          className={`ms-notes-tab${tab === "my" ? " is-active" : ""}`}
          onClick={() => setTab("my")}
        >
          {t("my_space.notes.tab.my")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "shared"}
          className={`ms-notes-tab${tab === "shared" ? " is-active" : ""}`}
          onClick={() => setTab("shared")}
        >
          <Users size={14} /> {t("my_space.notes.tab.shared")}
        </button>
      </div>

      {tab === "my" ? (
        <>
          {loadError ? <ErrorState message={loadError.message} onRetry={refresh} /> : null}
          {loading && !data ? <Spinner /> : null}
          {!loading && !loadError ? (
            <div className="ms-notes-shell">
              <aside className="ms-notes-list" aria-label={t("my_space.notes.tab.my")}>
                {items.length === 0 ? (
                  <Empty
                    icon={<FileText size={28} />}
                    title={t("my_space.notes.empty_title")}
                    hint={t("my_space.notes.empty_hint")}
                    action={
                      <button type="button" className="btn primary" onClick={() => void createNote()}>
                        <Plus size={16} /> {t("my_space.notes.new")}
                      </button>
                    }
                  />
                ) : (
                  items.map((note) => (
                    <button
                      key={note.id}
                      type="button"
                      className={`ms-notes-item${note.id === selectedId ? " is-active" : ""}`}
                      onClick={() => setSelectedId(note.id)}
                    >
                      <span className="ms-notes-item-title" dir="auto">
                        {note.title || t("my_space.notes.untitled")}
                      </span>
                      <span className="muted tiny">{new Date(note.updated_at).toLocaleString()}</span>
                    </button>
                  ))
                )}
              </aside>

              <section className="ms-notes-editor">
                {selected ? (
                  <>
                    <div className="ms-notes-editor-bar">
                      <input
                        className="ms-notes-title"
                        dir="auto"
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        onBlur={() => void saveTitle()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        aria-label={t("my_space.notes.title_field")}
                      />
                      <button
                        type="button"
                        className="btn"
                        onClick={() => void remove(selected)}
                        aria-label={t("my_space.notes.delete")}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <BlockNotesEditor
                      key={selected.id}
                      doc={selected.notes_doc}
                      version={selected.version}
                      canEdit
                      onSave={onSaveDoc}
                      placeholder={t("task.notes.placeholder")}
                    />
                  </>
                ) : items.length ? (
                  <p className="muted">{t("my_space.notes.pick")}</p>
                ) : null}
              </section>
            </div>
          ) : null}
        </>
      ) : (
        <>
          {sharedError ? <ErrorState message={sharedError.message} onRetry={refreshShared} /> : null}
          {sharedLoading && !sharedData ? <Spinner /> : null}
          {!sharedLoading && !sharedError ? (
            <div className="ms-notes-shell ms-notes-shell-shared">
              <aside className="ms-notes-list" aria-label={t("my_space.notes.tab.shared")}>
                {sharedItems.length === 0 ? (
                  <Empty
                    icon={<Users size={28} />}
                    title={t("my_space.notes.shared_empty_title")}
                    hint={t("my_space.notes.shared_empty_hint")}
                    action={
                      <button type="button" className="btn primary" onClick={() => void createShared()}>
                        <Plus size={16} /> {t("my_space.notes.new_shared")}
                      </button>
                    }
                  />
                ) : (
                  sharedItems.map((note) => (
                    <button
                      key={note.id}
                      type="button"
                      className={`ms-notes-item${note.id === sharedSelectedId ? " is-active" : ""}`}
                      onClick={() => setSharedSelectedId(note.id)}
                    >
                      <span className="ms-notes-item-title" dir="auto">
                        {note.title || t("my_space.notes.untitled")}
                      </span>
                      <span className="muted tiny">
                        {note.author.display_name ?? "—"} · {t("my_space.notes.replies_count", { n: note.reply_count })}
                      </span>
                    </button>
                  ))
                )}
              </aside>

              <section className="ms-notes-editor ms-notes-shared-pane">
                {sharedSelectedId && sharedDetailLoading && !sharedDetail ? <Spinner /> : null}
                {sharedDetailError ? (
                  <ErrorState message={sharedDetailError.message} onRetry={refreshSharedDetail} />
                ) : null}
                {sharedDetail ? (
                  <>
                    <div className="ms-notes-editor-bar">
                      <input
                        className="ms-notes-title"
                        dir="auto"
                        value={sharedTitleDraft}
                        disabled={!sharedDetail.can_edit}
                        onChange={(e) => setSharedTitleDraft(e.target.value)}
                        onBlur={() => void saveSharedTitle()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        aria-label={t("my_space.notes.title_field")}
                      />
                      {sharedDetail.can_edit ? (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => void removeShared(sharedDetail)}
                          aria-label={t("my_space.notes.delete")}
                        >
                          <Trash2 size={15} />
                        </button>
                      ) : null}
                    </div>
                    <p className="ms-notes-shared-meta muted tiny">
                      {t("my_space.notes.shared_by", { name: sharedDetail.author.display_name ?? "—" })}
                      {!sharedDetail.can_edit ? ` · ${t("my_space.notes.readonly")}` : null}
                    </p>

                    <BlockNotesEditor
                      key={sharedDetail.id}
                      doc={sharedDetail.notes_doc}
                      version={sharedDetail.version}
                      canEdit={sharedDetail.can_edit}
                      onSave={onSaveSharedDoc}
                      placeholder={t("task.notes.placeholder")}
                    />

                    {sharedDetail.can_edit ? (
                      <div className="ms-notes-share-panel">
                        <AtMentionInput
                          members={orgMembers}
                          selected={shareWith}
                          onChange={setShareWith}
                          label={t("my_space.notes.share_with")}
                          hint={orgMembers.length ? t("my_space.notes.share_hint") : t("my_space.notes.no_members")}
                          placeholder={t("my_space.notes.share_placeholder")}
                        />
                        <div className="ms-notes-share-actions">
                          <button
                            type="button"
                            className="btn primary"
                            disabled={busy || !shareWith.length}
                            onClick={() => void applyShares()}
                          >
                            {t("my_space.notes.share_button")}
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <div className="ms-notes-replies">
                      <h3>{t("my_space.notes.replies")}</h3>
                      <ul className="ms-notes-reply-list">
                        {(sharedDetail.replies ?? []).map((reply) => {
                          const canDelete = reply.author.id === meId || sharedDetail.can_edit;
                          return (
                            <li key={reply.id} className="ms-notes-reply">
                              <div className="ms-notes-reply-head">
                                <Avatar name={reply.author.display_name} size={22} />
                                <strong>{reply.author.display_name ?? "—"}</strong>
                                <span className="muted tiny">{new Date(reply.created_at).toLocaleString()}</span>
                                {canDelete ? (
                                  <button
                                    type="button"
                                    className="btn ms-notes-reply-del"
                                    onClick={() => void removeReply(reply)}
                                    aria-label={t("my_space.notes.reply_delete")}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                ) : null}
                              </div>
                              <p className="ms-notes-reply-body" dir="auto">
                                {docToPlain(reply.body_doc) || "—"}
                              </p>
                            </li>
                          );
                        })}
                      </ul>

                      <div className="ms-notes-reply-composer">
                        <p className="muted tiny">{t("my_space.notes.mention_hint")}</p>
                        <div className="ms-notes-reply-compose-box">
                          <textarea
                            ref={replyRef}
                            className="ms-notes-reply-input"
                            rows={3}
                            value={replyText}
                            onChange={(e) => {
                              setReplyText(e.target.value);
                              detectReplyMention(e.target.value, e.target.selectionStart ?? e.target.value.length);
                            }}
                            onClick={(e) =>
                              detectReplyMention(replyText, (e.target as HTMLTextAreaElement).selectionStart)
                            }
                            onKeyDown={(e) => {
                              if (replyMentionQuery === null || !replyCandidates.length) return;
                              if (e.key === "ArrowDown") {
                                e.preventDefault();
                                setReplyMentionIndex((i) => Math.min(i + 1, replyCandidates.length - 1));
                              } else if (e.key === "ArrowUp") {
                                e.preventDefault();
                                setReplyMentionIndex((i) => Math.max(i - 1, 0));
                              } else if (e.key === "Enter" || e.key === "Tab") {
                                const m = replyCandidates[replyMentionIndex];
                                if (!m) return;
                                e.preventDefault();
                                insertReplyMention(m);
                              } else if (e.key === "Escape") {
                                setReplyMentionQuery(null);
                              }
                            }}
                            placeholder={t("my_space.notes.reply_placeholder")}
                          />
                          {replyMentionQuery !== null ? (
                            <div className="mention-menu" role="listbox">
                              {replyCandidates.length === 0 ? (
                                <div className="mention-empty muted tiny">{t("task.mention_none")}</div>
                              ) : (
                                replyCandidates.map((m, i) => (
                                  <button
                                    key={m.id}
                                    type="button"
                                    role="option"
                                    aria-selected={i === replyMentionIndex}
                                    className={`mention-option${i === replyMentionIndex ? " active" : ""}`}
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      insertReplyMention(m);
                                    }}
                                  >
                                    <Avatar name={m.display_name} size={22} />
                                    <span className="mention-option-text">
                                      <strong>{m.display_name}</strong>
                                      {m.email ? <span className="muted tiny">{m.email}</span> : null}
                                    </span>
                                  </button>
                                ))
                              )}
                            </div>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="btn primary"
                          disabled={replyBusy || !replyText.trim()}
                          onClick={() => void sendReply()}
                        >
                          {t("my_space.notes.reply_send")}
                        </button>
                      </div>
                    </div>
                  </>
                ) : sharedItems.length && !sharedDetailLoading ? (
                  <p className="muted">{t("my_space.notes.pick_shared")}</p>
                ) : null}
              </section>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

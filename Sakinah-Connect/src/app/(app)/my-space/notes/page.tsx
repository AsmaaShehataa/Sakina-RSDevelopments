"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Plus, Trash2 } from "lucide-react";
import type { JSONContent } from "@tiptap/react";
import { del, invalidateAll, newKey, patch, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useToast } from "@/components/providers";
import { BlockNotesEditor } from "@/components/block-notes-editor";
import { Empty, ErrorState, Spinner } from "@/components/ui";

type Note = {
  id: string;
  title: string;
  notes_doc: JSONContent;
  version: number;
  updated_at: string;
};

export default function NotesPage() {
  const { t } = useT();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  useCrumbs([{ label: t("nav.my_space") }, { label: t("my_space.notes.title") }]);

  const { data, error: loadError, loading, refresh } = useApi<{ items: Note[] }>("/personal-notes");
  const items = data?.items ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!selectedId && items.length) setSelectedId(items[0]!.id);
    if (selectedId && items.length && !items.some((n) => n.id === selectedId)) {
      setSelectedId(items[0]?.id ?? null);
    }
  }, [items, selectedId]);

  const selected = useMemo(() => items.find((n) => n.id === selectedId) ?? null, [items, selectedId]);

  useEffect(() => {
    setTitleDraft(selected?.title ?? "");
  }, [selected?.id, selected?.title]);

  const createNote = async () => {
    setBusy(true);
    try {
      const note = await post<Note>("/personal-notes", { title: t("my_space.notes.untitled") }, newKey());
      invalidateAll();
      refresh();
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
      const updated = await patch<Note>(`/personal-notes/${selected.id}`, {
        expected_version: selected.version,
        title: next,
      });
      invalidateAll();
      refresh();
      setSelectedId(updated.id);
    } catch (e) {
      error(e);
      setTitleDraft(selected.title);
    }
  };

  const onSaveDoc = useCallback(
    async (doc: JSONContent, expectedVersion: number) => {
      if (!selected) return { version: expectedVersion };
      const updated = await patch<Note>(`/personal-notes/${selected.id}`, {
        expected_version: expectedVersion,
        notes_doc: doc,
      });
      invalidateAll();
      return { version: updated.version };
    },
    [selected],
  );

  const remove = async (note: Note) => {
    const ok = await confirm({
      title: t("my_space.notes.delete"),
      message: t("my_space.notes.delete_confirm", { title: note.title }),
      confirmLabel: t("my_space.notes.delete"),
      danger: true,
    });
    if (!ok) return;
    try {
      await del(`/personal-notes/${note.id}`);
      invalidateAll();
      if (selectedId === note.id) setSelectedId(null);
      refresh();
      toast(t("my_space.notes.deleted"), "success");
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
        <button type="button" className="btn primary" onClick={() => void createNote()} disabled={busy}>
          <Plus size={16} /> {t("my_space.notes.new")}
        </button>
      </div>

      {loadError ? <ErrorState message={loadError.message} onRetry={refresh} /> : null}
      {loading && !data ? <Spinner /> : null}

      {!loading && !loadError ? (
        <div className="ms-notes-shell">
          <aside className="ms-notes-list" aria-label={t("my_space.notes.title")}>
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
                  <button type="button" className="btn" onClick={() => void remove(selected)} aria-label={t("my_space.notes.delete")}>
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
    </div>
  );
}

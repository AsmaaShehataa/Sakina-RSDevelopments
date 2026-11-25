"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { patch } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useConfirm, useToast } from "./providers";
import { Spinner } from "./ui";

/** Light Notion-style rendering: **bold**, bullets, nested indent. */
function NotesBody({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="sprint-notes-body">
      {lines.map((line, i) => {
        const indent = Math.min(Math.floor((line.match(/^ */)?.[0].length ?? 0) / 2), 4);
        const trimmed = line.trimStart();
        const numbered = trimmed.match(/^(\d+)\.\s+(.*)$/);
        const bulleted = trimmed.match(/^([•\-*])\s+(.*)$/);
        const content = numbered ? numbered[2] : bulleted ? bulleted[2] : trimmed;
        const parts = content.split(/(\*\*[^*]+\*\*)/g).map((part, j) => {
          if (part.startsWith("**") && part.endsWith("**")) {
            return <strong key={j}>{part.slice(2, -2)}</strong>;
          }
          return <span key={j}>{part}</span>;
        });
        if (!trimmed) {
          return <div key={i} className="sprint-notes-blank" />;
        }
        return (
          <div
            key={i}
            className={`sprint-notes-line${numbered ? " is-numbered" : ""}${bulleted ? " is-bullet" : ""}`}
            style={{ paddingInlineStart: indent * 16 }}
          >
            {numbered ? <span className="sprint-notes-marker">{numbered[1]}.</span> : null}
            {bulleted ? <span className="sprint-notes-marker">•</span> : null}
            <span className="sprint-notes-text">{parts}</span>
          </div>
        );
      })}
    </div>
  );
}

export function SprintPlanningNotes({
  sprintId,
  notes,
  canEdit,
  onSaved,
}: {
  sprintId: string;
  notes: string;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const { t } = useT();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(notes);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(notes);
  }, [notes, editing]);

  const template = t("sprints.planning_notes_template");
  const empty = !(notes ?? "").trim();

  const persist = async (value: string) => {
    if (!canEdit) return;
    const next = value.trimEnd();
    if (next === (notes ?? "").trimEnd()) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      await patch(`/sprints/${sprintId}`, { planning_notes: next });
      toast(t("common.saved"), "success");
      setEditing(false);
      onSaved();
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const startAdd = () => {
    if (!canEdit) return;
    setOpen(true);
    setDraft(empty ? template : `${notes.trimEnd()}\n• `);
    setEditing(true);
  };

  const startEdit = () => {
    if (!canEdit) return;
    setOpen(true);
    setDraft(notes?.trim() ? notes : template);
    setEditing(true);
  };

  const clearNotes = async () => {
    if (!canEdit || empty) return;
    const ok = await confirm({
      title: t("common.delete"),
      message: t("sprints.planning_notes_delete_confirm"),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await patch(`/sprints/${sprintId}`, { planning_notes: "" });
      setEditing(false);
      setDraft("");
      toast(t("sprints.planning_notes_deleted"), "success");
      onSaved();
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sprint-notes">
      <div className="sprint-notes-head">
        <button
          type="button"
          className="sprint-notes-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
          <span className="sprint-notes-title">{t("sprints.planning_notes_heading")}</span>
        </button>

        {canEdit && (
          <div className="sprint-notes-head-actions">
            <button
              type="button"
              className="sprint-notes-btn tone-add"
              disabled={busy || editing}
              onClick={startAdd}
            >
              <Plus size={14} aria-hidden />
              {t("common.add")}
            </button>
            <button
              type="button"
              className="sprint-notes-btn tone-edit"
              disabled={busy || editing || empty}
              onClick={startEdit}
            >
              <Pencil size={14} aria-hidden />
              {t("common.edit")}
            </button>
            <button
              type="button"
              className="sprint-notes-btn tone-delete"
              disabled={busy || empty}
              onClick={() => void clearNotes()}
            >
              <Trash2 size={14} aria-hidden />
              {t("common.delete")}
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className="sprint-notes-panel">
          {editing ? (
            <div className="sprint-notes-editor">
              <textarea
                className="sprint-notes-textarea"
                value={draft}
                rows={16}
                disabled={busy}
                autoFocus
                spellCheck
                aria-label={t("sprints.planning_notes")}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    void persist(draft);
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setDraft(notes);
                    setEditing(false);
                  }
                }}
              />
              <div className="sprint-notes-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    setDraft(notes);
                    setEditing(false);
                  }}
                >
                  {t("common.cancel")}
                </button>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void persist(draft)}>
                  {busy ? <Spinner size={14} /> : t("common.save")}
                </button>
              </div>
            </div>
          ) : empty ? (
            <div className="sprint-notes-empty">
              <p className="muted small">{t("sprints.no_planning_notes")}</p>
            </div>
          ) : (
            <div className="sprint-notes-view">
              <NotesBody text={notes} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { Blockquote } from "@tiptap/extension-blockquote";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TaskList } from "@tiptap/extension-task-list";
import { TaskItem } from "@tiptap/extension-task-item";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Typography } from "@tiptap/extension-typography";
import { AlignLeft, AlignRight, Languages, Trash2 } from "lucide-react";
import { ApiError } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useToast } from "./providers";

type TextDir = "ltr" | "rtl" | "auto";
import {
  Callout,
  NotesInputShortcuts,
  ToggleBlock,
  ToggleContent,
  ToggleSummary,
} from "./task-notes-extensions";

export const EMPTY_NOTES_DOC: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

/** Blockquote without the default `>` input rule (we use `>` for toggles). */
const QuietBlockquote = Blockquote.extend({
  addInputRules() {
    return [];
  },
});

type SlashItem = {
  id: string;
  label: string;
  keywords: string;
  run: (editor: Editor) => void;
};

function insertTable(editor: Editor) {
  editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
}

/** Delete the current table, or the top-level block under the caret / selection. */
function deleteNearestBlock(editor: Editor) {
  if (editor.isActive("table")) {
    editor.chain().focus().deleteTable().run();
    if (editor.isEmpty) editor.commands.setContent(EMPTY_NOTES_DOC, { emitUpdate: true });
    return;
  }

  const { state } = editor;
  const { from, to, empty } = state.selection;
  if (!empty && from !== to) {
    editor.chain().focus().deleteSelection().run();
    if (editor.isEmpty) editor.commands.setContent(EMPTY_NOTES_DOC, { emitUpdate: true });
    return;
  }

  const $from = state.selection.$from;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth - 1).type.name === "doc") {
      const pos = $from.before(depth);
      const node = $from.node(depth);
      editor
        .chain()
        .focus()
        .command(({ tr, dispatch }) => {
          if (dispatch) tr.delete(pos, pos + node.nodeSize);
          return true;
        })
        .run();
      if (editor.state.doc.childCount === 0 || editor.isEmpty) {
        editor.commands.setContent(EMPTY_NOTES_DOC, { emitUpdate: true });
      }
      return;
    }
  }
}

export type BlockNotesSaveResult = { version: number };

export function BlockNotesEditor({
  doc,
  version,
  canEdit,
  onSave,
  className,
  placeholder,
}: {
  doc: JSONContent | null | undefined;
  version: number;
  canEdit: boolean;
  onSave: (doc: JSONContent, expectedVersion: number) => Promise<BlockNotesSaveResult>;
  className?: string;
  placeholder?: string;
}) {
  const { t } = useT();
  const { error } = useToast();
  const [slash, setSlash] = useState<{ query: string; top: number; left: number; from: number } | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [inTable, setInTable] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const [blockDir, setBlockDir] = useState<TextDir>("auto");
  const versionRef = useRef(version);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slashRef = useRef(slash);
  const filteredRef = useRef<SlashItem[]>([]);
  const slashIndexRef = useRef(0);

  useEffect(() => {
    versionRef.current = version;
  }, [version]);

  const slashItems: SlashItem[] = useMemo(
    () => [
      {
        id: "text",
        label: t("task.notes.block.text"),
        keywords: "text paragraph",
        run: (ed) => ed.chain().focus().setParagraph().run(),
      },
      {
        id: "h1",
        label: t("task.notes.block.h1"),
        keywords: "heading 1 h1 title",
        run: (ed) => ed.chain().focus().toggleHeading({ level: 1 }).run(),
      },
      {
        id: "h2",
        label: t("task.notes.block.h2"),
        keywords: "heading 2 h2",
        run: (ed) => ed.chain().focus().toggleHeading({ level: 2 }).run(),
      },
      {
        id: "h3",
        label: t("task.notes.block.h3"),
        keywords: "heading 3 h3",
        run: (ed) => ed.chain().focus().toggleHeading({ level: 3 }).run(),
      },
      {
        id: "bullet",
        label: t("task.notes.block.bullet"),
        keywords: "bullet list ul",
        run: (ed) => ed.chain().focus().toggleBulletList().run(),
      },
      {
        id: "number",
        label: t("task.notes.block.number"),
        keywords: "numbered list ol 1.",
        run: (ed) => ed.chain().focus().toggleOrderedList().run(),
      },
      {
        id: "todo",
        label: t("task.notes.block.todo"),
        keywords: "todo checkbox task",
        run: (ed) => ed.chain().focus().toggleTaskList().run(),
      },
      {
        id: "toggle",
        label: t("task.notes.block.toggle"),
        keywords: "toggle collapse",
        run: (ed) => ed.chain().focus().setToggleBlock().run(),
      },
      {
        id: "quote",
        label: t("task.notes.block.quote"),
        keywords: "quote blockquote",
        run: (ed) => ed.chain().focus().toggleBlockquote().run(),
      },
      {
        id: "callout",
        label: t("task.notes.block.callout"),
        keywords: "callout info highlight",
        run: (ed) => ed.chain().focus().setCallout().run(),
      },
      {
        id: "divider",
        label: t("task.notes.block.divider"),
        keywords: "divider hr line ---",
        run: (ed) => ed.chain().focus().setHorizontalRule().run(),
      },
      {
        id: "code",
        label: t("task.notes.block.code"),
        keywords: "code block ```",
        run: (ed) => ed.chain().focus().toggleCodeBlock().run(),
      },
      {
        id: "table",
        label: t("task.notes.block.table"),
        keywords: "table grid",
        run: insertTable,
      },
      {
        id: "delete",
        label: t("task.notes.block.delete"),
        keywords: "delete remove block trash",
        run: deleteNearestBlock,
      },
      {
        id: "delete-table",
        label: t("task.notes.block.delete_table"),
        keywords: "delete table remove",
        run: (ed) => {
          if (ed.isActive("table")) ed.chain().focus().deleteTable().run();
          else deleteNearestBlock(ed);
        },
      },
      {
        id: "dir-auto",
        label: t("task.notes.dir.auto"),
        keywords: "direction auto bidi rtl ltr bidirectional",
        run: (ed) => ed.chain().focus().setTextDirection("auto").run(),
      },
      {
        id: "dir-ltr",
        label: t("task.notes.dir.ltr"),
        keywords: "direction ltr left english",
        run: (ed) => ed.chain().focus().setTextDirection("ltr").run(),
      },
      {
        id: "dir-rtl",
        label: t("task.notes.dir.rtl"),
        keywords: "direction rtl right arabic hebrew",
        run: (ed) => ed.chain().focus().setTextDirection("rtl").run(),
      },
    ],
    [t],
  );

  const filtered = useMemo(() => {
    if (!slash) return slashItems;
    const q = slash.query.toLowerCase().trim();
    if (!q) return slashItems;
    return slashItems.filter(
      (i) => i.label.toLowerCase().includes(q) || i.keywords.toLowerCase().includes(q) || i.id.includes(q),
    );
  }, [slash, slashItems]);

  useEffect(() => {
    slashRef.current = slash;
  }, [slash]);
  useEffect(() => {
    filteredRef.current = filtered;
  }, [filtered]);
  useEffect(() => {
    slashIndexRef.current = slashIndex;
  }, [slashIndex]);
  useEffect(() => {
    setSlashIndex(0);
  }, [slash?.query]);

  const persist = useCallback(
    async (nextDoc: JSONContent) => {
      if (!canEdit) return;
      setSaveState("saving");
      try {
        const result = await onSave(nextDoc, versionRef.current);
        if (result?.version) versionRef.current = result.version;
        setSaveState("saved");
        window.setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 1500);
      } catch (e) {
        setSaveState("error");
        void (e as ApiError);
        error(e);
      }
    },
    [canEdit, error, onSave],
  );

  const scheduleSave = useCallback(
    (nextDoc: JSONContent) => {
      if (!canEdit) return;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void persist(nextDoc), 700);
    },
    [canEdit, persist],
  );

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const applySlash = useCallback((ed: Editor, item: SlashItem, from: number) => {
    const to = ed.state.selection.from;
    ed.chain().focus().deleteRange({ from, to }).run();
    item.run(ed);
    setSlash(null);
  }, []);

  const updateSlashState = useCallback(
    (ed: Editor) => {
      if (!canEdit) {
        setSlash(null);
        return;
      }
      const { state, view } = ed;
      const { $from } = state.selection;
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
      const match = /(?:^|\s)\/([^\s/]*)$/.exec(textBefore);
      if (!match) {
        setSlash(null);
        return;
      }
      const query = match[1] ?? "";
      const slashCharPos = $from.pos - query.length - 1;
      const coords = view.coordsAtPos(slashCharPos);
      const parent = view.dom.getBoundingClientRect();
      setSlash({
        query,
        from: slashCharPos,
        top: coords.bottom - parent.top + 6,
        left: Math.max(0, coords.left - parent.left),
      });
    },
    [canEdit],
  );

  const syncBlockDir = useCallback((ed: Editor) => {
    const dir = (ed.getAttributes("paragraph").dir ||
      ed.getAttributes("heading").dir ||
      ed.getAttributes("blockquote").dir ||
      "auto") as TextDir;
    setBlockDir(dir === "ltr" || dir === "rtl" ? dir : "auto");
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    editable: canEdit,
    /** Per-block dir=auto so LTR, RTL, and mixed BiDi (incl. numbers) render without overlap. */
    textDirection: "auto",
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        blockquote: false,
      }),
      QuietBlockquote,
      Placeholder.configure({
        placeholder: placeholder ?? t("task.notes.placeholder"),
        showOnlyWhenEditable: true,
        showOnlyCurrent: true,
        includeChildren: false,
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Typography,
      Callout,
      ToggleSummary,
      ToggleContent,
      ToggleBlock,
      NotesInputShortcuts,
    ],
    content: doc && doc.type === "doc" ? doc : EMPTY_NOTES_DOC,
    editorProps: {
      attributes: {
        class: "tn-editor",
        spellcheck: "true",
        /** Isolate the surface from the app chrome dir; blocks carry their own dir. */
        dir: "auto",
      },
      handleKeyDown: (view, event) => {
        const open = slashRef.current;
        if (open) {
          const items = filteredRef.current;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setSlashIndex((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
            return true;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setSlashIndex((i) => Math.max(i - 1, 0));
            return true;
          }
          if (event.key === "Enter" || event.key === "Tab") {
            const item = items[slashIndexRef.current];
            const ed = editor;
            if (!item || !ed) return false;
            event.preventDefault();
            applySlash(ed, item, open.from);
            return true;
          }
          if (event.key === "Escape") {
            setSlash(null);
            return true;
          }
        }
        if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key === "Backspace") {
          event.preventDefault();
          if (editor) deleteNearestBlock(editor);
          return true;
        }
        if (event.key === "Backspace" && editor && view.state.selection.empty) {
          const { $from } = view.state.selection;
          const parent = $from.parent;
          if (parent.type.name === "paragraph" && parent.content.size === 0 && $from.depth >= 1) {
            const before = $from.before($from.depth);
            if (before > 1 || view.state.doc.childCount > 1) {
              // fall through
            }
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      updateSlashState(ed);
      setInTable(ed.isActive("table"));
      setHasSelection(!ed.state.selection.empty);
      syncBlockDir(ed);
      scheduleSave(ed.getJSON());
    },
    onSelectionUpdate: ({ editor: ed }) => {
      updateSlashState(ed);
      setInTable(ed.isActive("table"));
      setHasSelection(!ed.state.selection.empty);
      syncBlockDir(ed);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(canEdit);
  }, [editor, canEdit]);

  // Props hydrate once via useEditor({ content }). Remount on note change with key={id}.
  // Do NOT setContent from prop updates — parent list refresh used to push a stale /
  // empty notes_doc back in and wipe or jump the caret into a new block.
  useEffect(() => {
    versionRef.current = Math.max(versionRef.current, version);
  }, [version]);

  return (
    <div className={`tn-root${className ? ` ${className}` : ""}`}>
      <div className="tn-toolbar">
        <span className="muted tiny grow">
          {!canEdit ? (
            t("task.notes.readonly")
          ) : saveState === "saving" ? (
            t("task.notes.saving")
          ) : saveState === "saved" ? (
            t("task.notes.saved")
          ) : saveState === "error" ? (
            <span className="tn-save-error">{t("task.notes.save_error")}</span>
          ) : (
            t("task.notes.hint")
          )}
        </span>
        {canEdit && editor ? (
          <div className="tn-actions">
            <div className="tn-dir-group" role="group" aria-label={t("task.notes.dir.label")}>
              {(
                [
                  { id: "auto" as const, icon: Languages, label: t("task.notes.dir.auto_short") },
                  { id: "ltr" as const, icon: AlignLeft, label: t("task.notes.dir.ltr_short") },
                  { id: "rtl" as const, icon: AlignRight, label: t("task.notes.dir.rtl_short") },
                ] as const
              ).map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  className={`btn tn-action-btn tn-dir-btn${blockDir === id ? " is-active" : ""}`}
                  title={t(`task.notes.dir.${id}`)}
                  aria-pressed={blockDir === id}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    editor.chain().focus().setTextDirection(id).run();
                    setBlockDir(id);
                  }}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>
            {hasSelection ? (
              <button
                type="button"
                className="btn tn-action-btn"
                onMouseDown={(e) => {
                  e.preventDefault();
                  editor.chain().focus().deleteSelection().run();
                }}
              >
                <Trash2 size={13} /> {t("task.notes.delete_selection")}
              </button>
            ) : null}
            {inTable ? (
              <button
                type="button"
                className="btn tn-action-btn"
                onMouseDown={(e) => {
                  e.preventDefault();
                  editor.chain().focus().deleteTable().run();
                  if (editor.isEmpty) editor.commands.setContent(EMPTY_NOTES_DOC, { emitUpdate: true });
                }}
              >
                <Trash2 size={13} /> {t("task.notes.delete_table")}
              </button>
            ) : (
              <button
                type="button"
                className="btn tn-action-btn"
                onMouseDown={(e) => {
                  e.preventDefault();
                  deleteNearestBlock(editor);
                }}
                title={t("task.notes.delete_block_hint")}
              >
                <Trash2 size={13} /> {t("task.notes.delete_block")}
              </button>
            )}
          </div>
        ) : null}
      </div>
      <div className="tn-frame">
        {editor ? <EditorContent editor={editor} /> : null}
        {slash && filtered.length > 0 ? (
          <div className="tn-slash" style={{ top: slash.top, left: slash.left }} role="listbox" aria-label={t("task.notes.slash")}>
            {filtered.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={i === slashIndex}
                className={`tn-slash-item${i === slashIndex ? " is-active" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (editor) applySlash(editor, item, slash.from);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

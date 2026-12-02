"use client";

import { useCallback } from "react";
import type { JSONContent } from "@tiptap/react";
import { patch } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { BlockNotesEditor } from "./block-notes-editor";

export function NotesTab({
  taskId,
  version,
  notesDoc,
  canEdit,
  withReopen,
  onSaved,
}: {
  taskId: string;
  version: number;
  notesDoc: JSONContent | null | undefined;
  canEdit: boolean;
  withReopen: <T>(msg: string, run: (c: boolean) => Promise<T>) => Promise<T | null>;
  onSaved: () => void;
}) {
  const { t } = useT();

  const onSave = useCallback(
    async (doc: JSONContent, expectedVersion: number) => {
      const res = await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        patch<{ task?: { version?: number }; version?: number }>(`/tasks/${taskId}`, {
          expected_version: expectedVersion,
          notes_doc: doc,
          confirm_reopen,
        }),
      );
      if (!res) return { version: expectedVersion };
      const nextVersion = res.task?.version ?? res.version ?? expectedVersion + 1;
      // Defer parent refresh so TipTap is not reset mid-keystroke by invalidateAll.
      queueMicrotask(() => onSaved());
      return { version: nextVersion };
    },
    [onSaved, t, taskId, withReopen],
  );

  return <BlockNotesEditor doc={notesDoc} version={version} canEdit={canEdit} onSave={onSave} />;
}

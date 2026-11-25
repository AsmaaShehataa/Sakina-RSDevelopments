"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { FolderOpen, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { ApiError, del, get, post, put, newKey } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { WHITEBOARD_NAME_MAX } from "@/lib/shared/constants";
import { useConfirm, useToast } from "./providers";
import { Empty, ErrorState, Field, Modal, Spinner } from "./ui";

import "@excalidraw/excalidraw/index.css";

const WhiteboardExcalidraw = dynamic(
  async () => (await import("./whiteboard-excalidraw")).WhiteboardExcalidraw,
  {
    ssr: false,
    loading: () => (
      <div className="center-fill" style={{ minHeight: 320 }}>
        <Spinner size={20} />
      </div>
    ),
  },
);

type WbScene = {
  type?: string;
  version?: number;
  source?: string;
  elements?: readonly any[];
  appState?: Record<string, any>;
  files?: Record<string, any>;
};

type WbSummary = {
  id: string;
  name: string;
  version: number;
  updated_at?: string;
};

type WbPayload = WbSummary & {
  task_id: string;
  scene: WbScene;
  can_edit: boolean;
  read_only_reason: string | null;
};

type WbList = {
  task_id: string;
  can_edit: boolean;
  read_only_reason: string | null;
  items: WbSummary[];
};

function buildScene(elements: readonly any[], appState: Record<string, any>, files: Record<string, any>): WbScene {
  return {
    type: "excalidraw",
    version: 2,
    source: "sakinah-connect",
    elements,
    appState: {
      viewBackgroundColor: appState.viewBackgroundColor,
      currentItemStrokeColor: appState.currentItemStrokeColor,
      currentItemBackgroundColor: appState.currentItemBackgroundColor,
      currentItemFillStyle: appState.currentItemFillStyle,
      currentItemStrokeWidth: appState.currentItemStrokeWidth,
      currentItemStrokeStyle: appState.currentItemStrokeStyle,
      currentItemRoughness: appState.currentItemRoughness,
      currentItemOpacity: appState.currentItemOpacity,
      currentItemFontFamily: appState.currentItemFontFamily,
      currentItemFontSize: appState.currentItemFontSize,
      currentItemTextAlign: appState.currentItemTextAlign,
      currentItemStartArrowhead: appState.currentItemStartArrowhead,
      currentItemEndArrowhead: appState.currentItemEndArrowhead,
      scrollX: appState.scrollX,
      scrollY: appState.scrollY,
      zoom: appState.zoom,
      gridSize: appState.gridSize,
    },
    files: files ?? {},
  };
}

export function WhiteboardTab({ taskId }: { taskId: string }) {
  const { t, lang } = useT();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [boards, setBoards] = useState<WbSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [boardName, setBoardName] = useState("");
  const [initialData, setInitialData] = useState<WbScene | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved" | "conflict">("idle");
  const [boardKey, setBoardKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const versionRef = useRef(1);
  const selectedRef = useRef("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<WbScene | null>(null);
  const mountedRef = useRef(true);
  const readyRef = useRef(false);
  const savingRef = useRef(false);
  const saveChainRef = useRef(Promise.resolve());
  const apiRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  const putScene = useCallback(
    async (boardId: string, scene: WbScene) => {
      try {
        return await put<WbPayload>(`/tasks/${taskId}/whiteboards/${boardId}`, {
          expected_version: versionRef.current,
          scene,
        });
      } catch (err) {
        const ae = err as ApiError;
        // Usually our own overlapping autosave — refresh version and retry once.
        if (ae.code !== "conflict") throw err;
        const latest = await get<WbPayload>(`/tasks/${taskId}/whiteboards/${boardId}`);
        versionRef.current = latest.version;
        return await put<WbPayload>(`/tasks/${taskId}/whiteboards/${boardId}`, {
          expected_version: latest.version,
          scene,
        });
      }
    },
    [taskId],
  );

  const flushSave = useCallback(async () => {
    const scene = pendingRef.current;
    const boardId = selectedRef.current;
    if (!scene || !canEdit || !boardId) return;
    pendingRef.current = null;
    savingRef.current = true;
    setSaveState("saving");
    try {
      const res = await putScene(boardId, scene);
      if (!mountedRef.current) return;
      versionRef.current = res.version;
      setBoards((prev) => prev.map((b) => (b.id === boardId ? { ...b, version: res.version, name: res.name } : b)));
      setSaveState("saved");
    } catch (err) {
      if (!mountedRef.current) return;
      pendingRef.current = scene;
      const ae = err as ApiError;
      if (ae.code === "conflict") {
        setSaveState("conflict");
        toast(t("task.whiteboard_conflict"), "error");
      } else {
        setSaveState("dirty");
        error(err);
      }
    } finally {
      savingRef.current = false;
    }
  }, [canEdit, error, putScene, t, toast]);

  const enqueueSave = useCallback(() => {
    const run = saveChainRef.current.then(() => flushSave());
    saveChainRef.current = run.catch(() => undefined);
    return run;
  }, [flushSave]);

  const scheduleSave = useCallback(
    (scene: WbScene) => {
      if (!canEdit || !readyRef.current || !selectedRef.current) return;
      pendingRef.current = scene;
      setSaveState("dirty");
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        void enqueueSave().then(() => {
          if (mountedRef.current && pendingRef.current) void enqueueSave();
        });
      }, 1200);
    },
    [canEdit, enqueueSave],
  );

  const importLibrary = async (file: File) => {
    const api = apiRef.current;
    if (!api) return;
    setBusy(true);
    try {
      const { importExcalidrawLibraryFile } = await import("./whiteboard-excalidraw");
      await importExcalidrawLibraryFile(api, file);
      toast(t("task.whiteboard_library_imported"), "success");
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const loadBoard = useCallback(
    async (boardId: string, flags?: { can_edit: boolean }) => {
      readyRef.current = false;
      pendingRef.current = null;
      if (timerRef.current) clearTimeout(timerRef.current);
      const res = await get<WbPayload>(`/tasks/${taskId}/whiteboards/${boardId}`);
      if (!mountedRef.current) return;
      versionRef.current = res.version;
      setSelectedId(res.id);
      setBoardName(res.name);
      setCanEdit(flags?.can_edit ?? !!res.can_edit);
      setInitialData(res.scene ?? { elements: [], appState: {}, files: {} });
      setBoardKey((k) => k + 1);
      setSaveState("idle");
      setTimeout(() => {
        readyRef.current = true;
      }, 400);
    },
    [taskId],
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const list = await get<WbList>(`/tasks/${taskId}/whiteboards`);
      if (!mountedRef.current) return;
      setBoards(list.items);
      setCanEdit(!!list.can_edit);
      if (!list.items.length) {
        setSelectedId("");
        setBoardName("");
        setInitialData(null);
        return;
      }
      const keep = list.items.find((b) => b.id === selectedRef.current) ?? list.items[0];
      await loadBoard(keep.id, { can_edit: list.can_edit });
    } catch (err) {
      if (!mountedRef.current) return;
      const ae = err as ApiError;
      setLoadErr(ae.message || t("error.generic"));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [loadBoard, t, taskId]);

  useEffect(() => {
    mountedRef.current = true;
    void loadList();
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      const scene = pendingRef.current;
      const boardId = selectedRef.current;
      pendingRef.current = null;
      if (scene && boardId) {
        void putScene(boardId, scene).catch(() => null);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per task
  }, [taskId]);

  const onSelectBoard = async (boardId: string) => {
    if (!boardId || boardId === selectedId) return;
    if (saveState === "dirty" || saveState === "saving") await enqueueSave();
    setLoading(true);
    try {
      await loadBoard(boardId);
    } catch (err) {
      error(err);
    } finally {
      setLoading(false);
    }
  };

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    const name = nameDraft.trim();
    if (!name) return;
    setBusy(true);
    try {
      if (saveState === "dirty") await enqueueSave();
      const created = await post<WbPayload>(`/tasks/${taskId}/whiteboards`, { name }, newKey());
      toast(t("task.whiteboard_created"), "success");
      setCreateOpen(false);
      setNameDraft("");
      setBoards((prev) => [...prev, { id: created.id, name: created.name, version: created.version }].sort((a, b) => a.name.localeCompare(b.name)));
      setCanEdit(true);
      versionRef.current = created.version;
      setSelectedId(created.id);
      setBoardName(created.name);
      setInitialData(created.scene ?? { elements: [], appState: {}, files: {} });
      setBoardKey((k) => k + 1);
      setSaveState("idle");
      readyRef.current = false;
      setTimeout(() => {
        readyRef.current = true;
      }, 400);
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const submitRename = async (e: FormEvent) => {
    e.preventDefault();
    const name = nameDraft.trim();
    if (!name || !selectedId) return;
    setBusy(true);
    try {
      const res = await put<WbPayload>(`/tasks/${taskId}/whiteboards/${selectedId}`, {
        expected_version: versionRef.current,
        name,
      });
      versionRef.current = res.version;
      setBoardName(res.name);
      setBoards((prev) =>
        prev
          .map((b) => (b.id === selectedId ? { ...b, name: res.name, version: res.version } : b))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      setRenameOpen(false);
      toast(t("task.whiteboard_renamed"), "success");
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const removeBoard = async () => {
    if (!selectedId) return;
    const ok = await confirm({
      title: t("task.whiteboard_delete"),
      message: t("task.whiteboard_delete_confirm", { name: boardName }),
      confirmLabel: t("task.whiteboard_delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/tasks/${taskId}/whiteboards/${selectedId}`);
      toast(t("task.whiteboard_deleted"), "success");
      pendingRef.current = null;
      await loadList();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !boards.length && !initialData) {
    return (
      <div className="center-fill" style={{ minHeight: 320 }}>
        <Spinner size={20} />
      </div>
    );
  }
  if (loadErr) return <ErrorState message={loadErr} onRetry={loadList} />;

  const statusLabel =
    saveState === "saving"
      ? t("task.whiteboard_saving")
      : saveState === "saved"
        ? t("task.whiteboard_saved")
        : saveState === "dirty"
          ? t("task.whiteboard_unsaved")
          : saveState === "conflict"
            ? t("task.whiteboard_conflict")
            : !canEdit
              ? t("task.whiteboard_readonly")
              : null;

  return (
    <div className="tp-whiteboard">
      <div className="tp-whiteboard-bar row gap8">
        {boards.length > 0 ? (
          <select
            className="tp-whiteboard-select"
            value={selectedId}
            onChange={(e) => void onSelectBoard(e.target.value)}
            disabled={busy || loading}
            aria-label={t("task.whiteboard_choose")}
          >
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        ) : null}
        <span className={`muted tiny tp-whiteboard-status ${saveState === "conflict" ? "tp-whiteboard-warn" : ""}`}>
          {statusLabel ?? ""}
        </span>
        {canEdit && (
          <div className="tp-wb-actions" role="group" aria-label={t("task.whiteboard")}>
            <button
              type="button"
              className="tp-wb-fab create"
              disabled={busy}
              title={t("task.whiteboard_create")}
              aria-label={t("task.whiteboard_create")}
              onClick={() => {
                setNameDraft("");
                setCreateOpen(true);
              }}
            >
              <Plus size={18} strokeWidth={2.25} />
            </button>
            {!!selectedId && (
              <>
                <button
                  type="button"
                  className="tp-wb-fab edit"
                  disabled={busy}
                  title={t("task.whiteboard_rename")}
                  aria-label={t("task.whiteboard_rename")}
                  onClick={() => {
                    setNameDraft(boardName);
                    setRenameOpen(true);
                  }}
                >
                  <Pencil size={16} strokeWidth={2.25} />
                </button>
                <button
                  type="button"
                  className="tp-wb-fab delete"
                  disabled={busy}
                  title={t("task.whiteboard_delete")}
                  aria-label={t("task.whiteboard_delete")}
                  onClick={() => void removeBoard()}
                >
                  <Trash2 size={16} strokeWidth={2.25} />
                </button>
                <button
                  type="button"
                  className="tp-wb-fab save"
                  disabled={busy || (saveState !== "dirty" && saveState !== "conflict")}
                  title={t("task.whiteboard_save_now")}
                  aria-label={t("task.whiteboard_save_now")}
                  onClick={() => void enqueueSave()}
                >
                  <Save size={16} strokeWidth={2.25} />
                </button>
                <button
                  type="button"
                  className="tp-wb-fab import"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                  title={t("task.whiteboard_import_library_hint")}
                  aria-label={t("task.whiteboard_import_library")}
                >
                  <FolderOpen size={16} strokeWidth={2.25} />
                </button>
              </>
            )}
          </div>
        )}
        {saveState === "conflict" && (
          <button type="button" className="btn" onClick={() => void loadBoard(selectedId)}>
            {t("task.whiteboard_reload")}
          </button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept=".excalidrawlib,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importLibrary(f);
          }}
        />
      </div>

      {!boards.length ? (
        <Empty
          title={t("task.whiteboard_empty")}
          hint={canEdit ? t("task.whiteboard_empty_hint") : t("task.whiteboard_readonly")}
          action={
            canEdit ? (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  setNameDraft("");
                  setCreateOpen(true);
                }}
              >
                <Plus size={14} /> {t("task.whiteboard_create")}
              </button>
            ) : undefined
          }
        />
      ) : initialData ? (
        <div className="tp-whiteboard-canvas">
          <WhiteboardExcalidraw
            key={`${taskId}:${boardKey}`}
            langCode={lang === "ar" ? "ar-SA" : "en"}
            viewModeEnabled={!canEdit}
            initialData={initialData}
            onApi={(api) => {
              apiRef.current = api;
            }}
            onChange={(elements, appState, files) => {
              scheduleSave(buildScene(elements, appState as any, files as any));
            }}
          />
        </div>
      ) : (
        <div className="center-fill" style={{ minHeight: 320 }}>
          <Spinner size={20} />
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={t("task.whiteboard_create")} small>
        <form onSubmit={submitCreate} className="stack" style={{ gap: 12 }}>
          <Field label={t("task.whiteboard_name")} required>
            <input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              required
              autoFocus
              maxLength={WHITEBOARD_NAME_MAX}
              placeholder={t("task.whiteboard_name_placeholder")}
            />
          </Field>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setCreateOpen(false)} disabled={busy}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !nameDraft.trim()}>
              {busy ? <Spinner /> : null}
              {t("common.create")}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={renameOpen} onClose={() => setRenameOpen(false)} title={t("task.whiteboard_rename")} small>
        <form onSubmit={submitRename} className="stack" style={{ gap: 12 }}>
          <Field label={t("task.whiteboard_name")} required>
            <input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              required
              autoFocus
              maxLength={WHITEBOARD_NAME_MAX}
            />
          </Field>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setRenameOpen(false)} disabled={busy}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !nameDraft.trim()}>
              {busy ? <Spinner /> : null}
              {t("common.save")}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

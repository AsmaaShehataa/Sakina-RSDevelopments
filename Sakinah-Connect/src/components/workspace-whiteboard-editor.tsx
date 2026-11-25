"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Save, Star, Trash2 } from "lucide-react";
import { ApiError, del, get, patch, post, put, newKey } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { WHITEBOARD_NAME_MAX } from "@/lib/shared/constants";
import { useCrumbs } from "./shell";
import { useConfirm, useToast } from "./providers";
import { ErrorState, Field, Modal, Spinner } from "./ui";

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

type WbPayload = {
  id: string;
  name: string;
  version: number;
  scene: WbScene;
  can_edit: boolean;
  favorited?: boolean;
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

export function WorkspaceWhiteboardEditor({ boardId }: { boardId: string }) {
  const { t, lang } = useT();
  const router = useRouter();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [boardName, setBoardName] = useState("");
  useCrumbs([
    { label: t("whiteboards.title"), href: "/whiteboards" },
    { label: boardName || t("whiteboards.title") },
  ]);
  const [favorited, setFavorited] = useState(false);
  const [initialData, setInitialData] = useState<WbScene | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved" | "conflict">("idle");
  const [boardKey, setBoardKey] = useState(0);
  const [renameOpen, setRenameOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const versionRef = useRef(1);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<WbScene | null>(null);
  const mountedRef = useRef(true);
  const readyRef = useRef(false);
  const savingRef = useRef(false);
  const saveChainRef = useRef(Promise.resolve());

  const putScene = useCallback(
    async (scene: WbScene) => {
      try {
        return await put<WbPayload>(`/whiteboards/${boardId}`, {
          expected_version: versionRef.current,
          scene,
        });
      } catch (err) {
        const ae = err as ApiError;
        if (ae.code !== "conflict") throw err;
        const latest = await get<WbPayload>(`/whiteboards/${boardId}`);
        versionRef.current = latest.version;
        return await put<WbPayload>(`/whiteboards/${boardId}`, {
          expected_version: latest.version,
          scene,
        });
      }
    },
    [boardId],
  );

  const flushSave = useCallback(async () => {
    const scene = pendingRef.current;
    if (!scene) return;
    pendingRef.current = null;
    savingRef.current = true;
    setSaveState("saving");
    try {
      const res = await putScene(scene);
      if (!mountedRef.current) return;
      versionRef.current = res.version;
      setSaveState("saved");
    } catch (err) {
      if (!mountedRef.current) return;
      pendingRef.current = scene;
      const ae = err as ApiError;
      if (ae.code === "conflict") {
        setSaveState("conflict");
        toast(t("whiteboards.conflict"), "error");
      } else {
        setSaveState("dirty");
        error(err);
      }
    } finally {
      savingRef.current = false;
    }
  }, [error, putScene, t, toast]);

  const enqueueSave = useCallback(() => {
    const run = saveChainRef.current.then(() => flushSave());
    saveChainRef.current = run.catch(() => undefined);
    return run;
  }, [flushSave]);

  const scheduleSave = useCallback(
    (scene: WbScene) => {
      if (!readyRef.current) return;
      // Ignore spurious empty scenes right after mount (would erase templates).
      const els = (scene.elements as any[]) ?? [];
      if (!els.length && !pendingRef.current) return;
      pendingRef.current = scene;
      setSaveState("dirty");
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        void enqueueSave().then(() => {
          if (mountedRef.current && pendingRef.current) void enqueueSave();
        });
      }, 1200);
    },
    [enqueueSave],
  );

  const loadBoard = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    readyRef.current = false;
    pendingRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    try {
      const res = await get<WbPayload>(`/whiteboards/${boardId}`);
      if (!mountedRef.current) return;
      versionRef.current = res.version;
      setBoardName(res.name);
      setFavorited(!!res.favorited);
      setInitialData(res.scene ?? { elements: [], appState: {}, files: {} });
      setBoardKey((k) => k + 1);
      setSaveState("idle");
      // Wait for Excalidraw to finish applying initialData before autosave can run
      // (early onChange with [] would otherwise wipe template scenes).
      setTimeout(() => {
        readyRef.current = true;
      }, 1500);
    } catch (err) {
      if (!mountedRef.current) return;
      const ae = err as ApiError;
      setLoadErr(ae.message || t("error.generic"));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [boardId, t]);

  useEffect(() => {
    mountedRef.current = true;
    void loadBoard();
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      const scene = pendingRef.current;
      pendingRef.current = null;
      if (scene) void putScene(scene).catch(() => null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  const submitRename = async (e: FormEvent) => {
    e.preventDefault();
    const name = nameDraft.trim();
    if (!name) return;
    setBusy(true);
    try {
      const res = await patch<WbPayload>(`/whiteboards/${boardId}`, { name });
      versionRef.current = res.version;
      setBoardName(res.name);
      setRenameOpen(false);
      toast(t("whiteboards.renamed"), "success");
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const toggleFavorite = async () => {
    try {
      if (favorited) {
        await del(`/whiteboards/${boardId}/favorite`);
        setFavorited(false);
        toast(t("whiteboards.unstarred"), "success");
      } else {
        await post(`/whiteboards/${boardId}/favorite`, {}, newKey());
        setFavorited(true);
        toast(t("whiteboards.starred"), "success");
      }
    } catch (err) {
      error(err);
    }
  };

  const removeBoard = async () => {
    const ok = await confirm({
      title: t("whiteboards.delete"),
      message: t("whiteboards.delete_confirm", { name: boardName }),
      confirmLabel: t("whiteboards.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/whiteboards/${boardId}`);
      toast(t("whiteboards.deleted"), "success");
      router.push("/whiteboards");
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !initialData) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (loadErr) return <ErrorState message={loadErr} onRetry={loadBoard} />;
  if (!initialData) return null;

  const statusLabel =
    saveState === "saving"
      ? t("whiteboards.saving")
      : saveState === "saved"
        ? t("whiteboards.saved")
        : saveState === "dirty"
          ? t("whiteboards.unsaved")
          : saveState === "conflict"
            ? t("whiteboards.conflict")
            : null;

  return (
    <div className="wb-editor">
      <div className="wb-editor-bar row gap8">
        <Link href="/whiteboards" className="btn" title={t("whiteboards.back")}>
          <ArrowLeft size={14} /> {t("whiteboards.back")}
        </Link>
        <strong className="grow ellipsis">{boardName}</strong>
        <span className={`muted tiny ${saveState === "conflict" ? "tp-whiteboard-warn" : ""}`}>{statusLabel ?? ""}</span>
        {saveState === "conflict" && (
          <button type="button" className="btn" onClick={() => void loadBoard()}>
            {t("whiteboards.reload")}
          </button>
        )}
        <button
          type="button"
          className={`wb-star-btn${favorited ? " on" : ""}`}
          onClick={() => void toggleFavorite()}
          aria-label={favorited ? t("whiteboards.unstar") : t("whiteboards.star")}
        >
          <Star size={16} />
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            setNameDraft(boardName);
            setRenameOpen(true);
          }}
        >
          <Pencil size={14} /> {t("whiteboards.rename")}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy || (saveState !== "dirty" && saveState !== "saving")}
          onClick={() => void enqueueSave()}
        >
          <Save size={14} /> {t("whiteboards.save_now")}
        </button>
        <button type="button" className="btn danger" disabled={busy} onClick={() => void removeBoard()}>
          <Trash2 size={14} />
        </button>
      </div>
      <div className="wb-editor-canvas">
        <WhiteboardExcalidraw
          key={boardKey}
          langCode={lang === "ar" ? "ar-SA" : "en"}
          viewModeEnabled={false}
          initialData={initialData}
          onChange={(elements, appState, files) => scheduleSave(buildScene(elements, appState, files))}
        />
      </div>

      <Modal open={renameOpen} onClose={() => setRenameOpen(false)} title={t("whiteboards.rename")} small>
        <form className="stack" style={{ gap: 12 }} onSubmit={submitRename}>
          <Field label={t("whiteboards.name")} required>
            <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} required maxLength={WHITEBOARD_NAME_MAX} autoFocus />
          </Field>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setRenameOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !nameDraft.trim()}>
              {t("common.save")}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

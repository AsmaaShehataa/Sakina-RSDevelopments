"use client";
import { useMemo, useState, type FormEvent, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Copy,
  LayoutGrid,
  Link2,
  List,
  MoreHorizontal,
  Network,
  Pencil,
  Plus,
  Presentation,
  Route,
  Search,
  Star,
  Target,
  Trash2,
} from "lucide-react";
import { del, patch, post, useApi, newKey } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { Avatar, Empty, ErrorState, Field, Menu, Modal, Spinner } from "@/components/ui";
import { WHITEBOARD_NAME_MAX } from "@/lib/shared/constants";
import type { WhiteboardTemplateKey } from "@/lib/shared/whiteboard-templates";

type BoardItem = {
  id: string;
  name: string;
  updated_at: string;
  created_by?: string | null;
  created_by_name?: string | null;
  template_key?: string | null;
  favorited?: boolean;
};

type HubData = {
  items: BoardItem[];
  favorites: { id: string; name: string; updated_at: string; template_key?: string | null }[];
  recents: { id: string; name: string; updated_at: string; template_key?: string | null }[];
  templates: { key: WhiteboardTemplateKey; name: string; description_key: string; tone: string }[];
};

function editedLabel(iso: string, t: (k: string, v?: Record<string, string | number>) => string) {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return t("whiteboards.just_now");
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h`;
  return `${Math.floor(ms / 86_400_000)}d`;
}

const TEMPLATE_ICON: Record<string, typeof Network> = {
  org_chart: Network,
  action_plan: Target,
  journey_map: Route,
};

function previewTone(key?: string | null) {
  if (key === "org_chart") return "pink";
  if (key === "action_plan") return "green";
  if (key === "journey_map") return "blue";
  return "gray";
}

export default function WhiteboardsPage() {
  const { t } = useT();
  const router = useRouter();
  const { session } = useSession();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  useCrumbs([{ label: t("whiteboards.title") }]);

  const [scope, setScope] = useState<"all" | "mine">("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"updated" | "name">("updated");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [busy, setBusy] = useState(false);
  const [renameBoard, setRenameBoard] = useState<BoardItem | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const query = useMemo(() => {
    const p = new URLSearchParams();
    p.set("scope", scope);
    p.set("sort", sort);
    if (q.trim()) p.set("q", q.trim());
    return p.toString();
  }, [scope, sort, q]);

  const { data, error: loadError, loading, refresh } = useApi<HubData>(`/whiteboards?${query}`);

  const createBoard = async (opts?: { template_key?: WhiteboardTemplateKey; name?: string }) => {
    setBusy(true);
    try {
      const board = await post<{ id: string }>("/whiteboards", opts ?? {}, newKey());
      toast(t("whiteboards.created"), "success");
      router.push(`/whiteboards/${board.id}`);
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const toggleFavorite = async (board: BoardItem) => {
    try {
      if (board.favorited) {
        await del(`/whiteboards/${board.id}/favorite`);
        toast(t("whiteboards.unstarred"), "success");
      } else {
        await post(`/whiteboards/${board.id}/favorite`, {}, newKey());
        toast(t("whiteboards.starred"), "success");
      }
      refresh();
    } catch (err) {
      error(err);
    }
  };

  const copyLink = async (board: BoardItem) => {
    const url = `${window.location.origin}/whiteboards/${board.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(t("whiteboards.link_copied"), "success");
    } catch {
      toast(url, "info");
    }
  };

  const openRename = (board: BoardItem) => {
    setRenameBoard(board);
    setRenameDraft(board.name);
  };

  const submitRename = async (e: FormEvent) => {
    e.preventDefault();
    if (!renameBoard || !renameDraft.trim()) return;
    setBusy(true);
    try {
      await patch(`/whiteboards/${renameBoard.id}`, { name: renameDraft.trim() });
      toast(t("whiteboards.renamed"), "success");
      setRenameBoard(null);
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async (board: BoardItem) => {
    setBusy(true);
    try {
      const copy = await post<{ id: string }>(`/whiteboards/${board.id}/duplicate`, {}, newKey());
      toast(t("whiteboards.duplicated"), "success");
      refresh();
      router.push(`/whiteboards/${copy.id}`);
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (board: BoardItem) => {
    const ok = await confirm({
      title: t("whiteboards.delete"),
      message: t("whiteboards.delete_confirm", { name: board.name }),
      confirmLabel: t("whiteboards.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/whiteboards/${board.id}`);
      toast(t("whiteboards.deleted"), "success");
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const boardMenu = (board: BoardItem) => (
    <Menu
      label={t("whiteboards.actions")}
      className="wb-card-menu"
      align="end"
      trigger={
        <span aria-hidden>
          <MoreHorizontal size={16} />
        </span>
      }
      items={[
        {
          key: "favorite",
          label: board.favorited ? t("whiteboards.unfavorite") : t("whiteboards.favorite"),
          icon: <Star size={14} />,
          onSelect: () => void toggleFavorite(board),
          disabled: busy,
        },
        {
          key: "copy",
          label: t("whiteboards.copy_link"),
          icon: <Link2 size={14} />,
          onSelect: () => void copyLink(board),
          disabled: busy,
        },
        {
          key: "rename",
          label: t("whiteboards.rename"),
          icon: <Pencil size={14} />,
          onSelect: () => openRename(board),
          disabled: busy,
        },
        {
          key: "duplicate",
          label: t("whiteboards.duplicate"),
          icon: <Copy size={14} />,
          onSelect: () => void duplicate(board),
          disabled: busy,
        },
        { key: "sep", separator: true },
        {
          key: "delete",
          label: t("whiteboards.delete"),
          icon: <Trash2 size={14} />,
          onSelect: () => void remove(board),
          danger: true,
          disabled: busy,
        },
      ]}
    />
  );

  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (loadError) return <ErrorState message={loadError.message} onRetry={refresh} />;

  const items = data?.items ?? [];
  const favorites = data?.favorites ?? [];
  const recents = data?.recents ?? [];
  const templates = data?.templates ?? [];
  const title = scope === "mine" ? t("whiteboards.mine") : t("whiteboards.all");

  return (
    <div className="wb-hub">
      <aside className="wb-side panel" aria-label={t("whiteboards.title")}>
        <div className="wb-side-head">
          <strong>{t("whiteboards.title")}</strong>
          <button
            type="button"
            className="icon-btn"
            disabled={busy}
            onClick={() => createBoard()}
            aria-label={t("whiteboards.new")}
            title={t("whiteboards.new")}
          >
            <Plus size={16} />
          </button>
        </div>
        <div className="wb-side-nav">
          <button type="button" className={`wb-side-link${scope === "all" ? " active" : ""}`} onClick={() => setScope("all")}>
            {t("whiteboards.all")}
          </button>
          <button type="button" className={`wb-side-link${scope === "mine" ? " active" : ""}`} onClick={() => setScope("mine")}>
            {t("whiteboards.mine")}
          </button>
        </div>

        <div className="wb-side-section">
          <div className="wb-side-label">{t("whiteboards.favorites")}</div>
          {favorites.length ? (
            <ul className="wb-side-list">
              {favorites.map((b) => (
                <li key={b.id}>
                  <Link href={`/whiteboards/${b.id}`} className="wb-side-item">
                    <Star size={12} className="wb-star-on" />
                    <span className="ellipsis grow">{b.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted tiny wb-side-empty">{t("whiteboards.favorites_empty")}</p>
          )}
        </div>

        <div className="wb-side-section">
          <div className="wb-side-label">{t("whiteboards.recents")}</div>
          {recents.length ? (
            <ul className="wb-side-list">
              {recents.map((b) => (
                <li key={b.id}>
                  <Link href={`/whiteboards/${b.id}`} className="wb-side-item">
                    <Presentation size={12} />
                    <span className="ellipsis grow">{b.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted tiny wb-side-empty">{t("whiteboards.recents_empty")}</p>
          )}
        </div>
      </aside>

      <div className="wb-main stack" style={{ gap: 16 }}>
        <div className="page-head row gap8">
          <div className="grow">
            <h1>{title}</h1>
          </div>
          <button type="button" className="btn primary" disabled={busy} onClick={() => createBoard()}>
            <Plus size={14} /> {t("whiteboards.new")}
          </button>
        </div>

        <section className="wb-templates" aria-label={t("whiteboards.templates")}>
          <div className="wb-section-title">{t("whiteboards.templates")}</div>
          <div className="wb-template-row">
            {templates.map((tpl) => {
              const Icon = TEMPLATE_ICON[tpl.key] ?? Presentation;
              return (
                <button
                  key={tpl.key}
                  type="button"
                  className={`wb-template-card tone-${tpl.tone}`}
                  disabled={busy}
                  onClick={() => createBoard({ template_key: tpl.key })}
                >
                  <span className="wb-template-icon">
                    <Icon size={18} />
                  </span>
                  <span className="wb-template-copy">
                    <strong>{t(`whiteboards.template.${tpl.key}`)}</strong>
                    <span className="muted tiny">{t(tpl.description_key)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="wb-toolbar row gap8">
          <label className="wb-sort">
            <span className="muted tiny">{t("whiteboards.sort")}</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as "updated" | "name")}>
              <option value="updated">{t("whiteboards.sort.updated")}</option>
              <option value="name">{t("whiteboards.sort.name")}</option>
            </select>
          </label>
          <div className="wb-search grow">
            <Search size={14} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("whiteboards.search")}
              aria-label={t("whiteboards.search")}
            />
          </div>
          <div className="wb-view-toggle" role="group" aria-label={t("whiteboards.view.grid")}>
            <button
              type="button"
              className={`chip-btn${view === "grid" ? " active" : ""}`}
              onClick={() => setView("grid")}
              aria-pressed={view === "grid"}
              title={t("whiteboards.view.grid")}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              className={`chip-btn${view === "list" ? " active" : ""}`}
              onClick={() => setView("list")}
              aria-pressed={view === "list"}
              title={t("whiteboards.view.list")}
            >
              <List size={14} />
            </button>
          </div>
        </div>

        {!items.length ? (
          <Empty
            title={t("whiteboards.empty")}
            hint={t("whiteboards.empty_hint")}
            action={
              <button type="button" className="btn primary" disabled={busy} onClick={() => createBoard()}>
                <Plus size={14} /> {t("whiteboards.new")}
              </button>
            }
          />
        ) : view === "grid" ? (
          <div className="wb-grid">
            {items.map((b) => (
              <div
                key={b.id}
                className="wb-card panel"
                role="link"
                tabIndex={0}
                onClick={() => router.push(`/whiteboards/${b.id}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    router.push(`/whiteboards/${b.id}`);
                  }
                }}
              >
                <div className={`wb-card-preview tone-${previewTone(b.template_key)}`}>
                  <Presentation size={28} />
                </div>
                {boardMenu(b)}
                <div className="wb-card-body">
                  <div className="row gap8">
                    <strong className="grow ellipsis">{b.name}</strong>
                    {b.favorited ? <Star size={14} className="wb-star-on" aria-hidden /> : null}
                  </div>
                  <div className="row gap8 wb-card-meta">
                    <span className="muted tiny grow">{t("whiteboards.edited", { when: editedLabel(b.updated_at, t) })}</span>
                    <Avatar name={b.created_by_name || session?.me?.display_name} size={22} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="panel wb-list">
            <table className="table">
              <tbody>
                {items.map((b) => (
                  <tr key={b.id} className="wb-list-row" onClick={() => router.push(`/whiteboards/${b.id}`)}>
                    <td>
                      <div className="row gap8">
                        <Presentation size={14} className="muted" />
                        <strong>{b.name}</strong>
                        {b.favorited ? <Star size={12} className="wb-star-on" /> : null}
                      </div>
                    </td>
                    <td className="muted small">{t("whiteboards.edited", { when: editedLabel(b.updated_at, t) })}</td>
                    <td>
                      <Avatar name={b.created_by_name || session?.me?.display_name} size={22} />
                    </td>
                    <td className="wb-list-actions" onClick={(e: MouseEvent) => e.stopPropagation()}>
                      {boardMenu(b)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={!!renameBoard} onClose={() => setRenameBoard(null)} title={t("whiteboards.rename")} small>
        <form className="stack" style={{ gap: 12 }} onSubmit={submitRename}>
          <Field label={t("whiteboards.name")} required>
            <input
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              required
              maxLength={WHITEBOARD_NAME_MAX}
              autoFocus
            />
          </Field>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setRenameBoard(null)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !renameDraft.trim()}>
              {t("common.save")}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

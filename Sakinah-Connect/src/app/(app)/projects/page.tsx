"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderKanban, LayoutGrid, List, MoreHorizontal, Plus } from "lucide-react";
import { ApiError, del, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { EditProjectModal, NewProjectModal } from "@/components/forms";
import { Avatar, Chip, Empty, ErrorState, Menu, Spinner, TaskProgress } from "@/components/ui";

function glyphTone(key: string) {
  let n = 0;
  for (const c of key) n += c.charCodeAt(0);
  return n % 6;
}

export default function ProjectsPage() {
  const { t } = useT();
  const router = useRouter();
  const { session, memberName } = useSession();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  useCrumbs([
    { label: t("sprints.title"), href: "/sprints" },
    { label: t("projects.title") },
  ]);
  const [status, setStatus] = useState<string>("");
  const [q, setQ] = useState("");
  const [layout, setLayout] = useState<"cards" | "list">("cards");
  const [newOpen, setNewOpen] = useState(false);
  const [editProject, setEditProject] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (status) p.set("status", status);
    if (q.trim()) p.set("q", q.trim());
    return p.toString();
  }, [status, q]);
  const { data, error: loadError, loading, refresh } = useApi<{ items: any[]; counts: { software: number; automation: number; total: number } }>(
    `/projects${query ? `?${query}` : ""}`,
  );

  const remove = async (p: any) => {
    const ok = await confirm({
      title: t("projects.delete"),
      message: t("projects.delete_confirm", { name: p.name }),
      confirmLabel: t("projects.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/projects/${p.id}?confirm=true`);
      toast(t("projects.deleted"), "success");
      refresh();
    } catch (err) {
      const ae = err as ApiError;
      if (ae.code === "confirmation_required") {
        const again = await confirm({
          title: t("projects.delete"),
          message: ae.message,
          confirmLabel: t("projects.delete"),
          danger: true,
        });
        if (again) {
          try {
            await del(`/projects/${p.id}?confirm=true`);
            toast(t("projects.deleted"), "success");
            refresh();
          } catch (e2) {
            error(e2);
          }
        }
      } else {
        error(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const projectActions = (p: any) => (
    <Menu
      label={t("projects.actions")}
      className={busy ? "is-disabled" : undefined}
      trigger={
        <span className="btn" aria-hidden>
          <MoreHorizontal size={16} />
        </span>
      }
      items={[
        { key: "open", label: t("projects.open"), onSelect: () => router.push(`/projects/${p.id}`), disabled: busy },
        { key: "edit", label: t("projects.edit"), onSelect: () => setEditProject(p), disabled: busy },
        { key: "delete", label: t("projects.delete"), onSelect: () => remove(p), danger: true, disabled: busy },
      ]}
    />
  );

  const renderCard = (p: any) => {
    const st = p.completed_at ? "completed" : p.archived_at ? "archived" : p.status;
    const total = p.task_total ?? 0;
    const done = p.task_approved ?? 0;
    const members: string[] = (p.member_ids ?? []).slice(0, 4);
    return (
      <div key={p.id} className="card project-card">
        <div className="project-card-top">
          <Link href={`/projects/${p.id}`} className="row gap8 grow" style={{ textDecoration: "none", color: "inherit", minWidth: 0 }}>
            <span className={`project-glyph tone-${glyphTone(p.key_prefix || p.name)}`} aria-hidden>
              {(p.key_prefix || p.name).slice(0, 2).toUpperCase()}
            </span>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="project-card-title">{p.name}</div>
              <div className="project-card-meta">
                <Chip tone={st === "active" ? "lime" : st === "paused" ? "amber" : st === "completed" ? "green" : "gray"}>
                  {t(`projects.status.${st}`)}
                </Chip>
              </div>
            </div>
          </Link>
          <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            {projectActions(p)}
          </div>
        </div>
        <Link href={`/projects/${p.id}`} style={{ textDecoration: "none", color: "inherit" }}>
          <div className="project-card-purpose">{p.purpose || t("projects.no_purpose")}</div>
          <div>
            <TaskProgress done={done} total={total} counts={p.stage_counts} thick />
          </div>
          <div className="muted tiny" style={{ marginTop: 8 }}>
            {p.current_milestone_title ? (
              <>
                <span className="muted">{t("projects.current_milestone")}</span> {p.current_milestone_title}
              </>
            ) : total === 0 ? (
              t("projects.no_tasks_yet_line")
            ) : (
              t("projects.no_milestone")
            )}
          </div>
        </Link>
        <div className="project-card-foot">
          <span className="muted tiny">
            {p.milestone_count} {p.milestone_count === 1 ? t("projects.milestone_one") : t("projects.milestones_short")}
          </span>
          <div className="avatar-stack">
            {members.map((id: string) => {
              const name = memberName(id) || session?.members.find((m) => m.id === id)?.display_name;
              return name ? <Avatar key={id} name={name} size={22} owner={session?.members.find((m) => m.id === id)?.role === "super_admin"} /> : null;
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head row gap8">
        <div className="grow">
          <h1>{t("projects.title")}</h1>
          <div className="page-sub">{t("projects.subtitle")}</div>
        </div>
        <button className="btn primary" type="button" onClick={() => setNewOpen(true)}>
          <Plus size={14} className="accent" /> {t("projects.new")}
        </button>
      </div>

      <div className="toolbar">
        <span className="grow" />
        <select
          style={{ width: "auto", minWidth: 130 }}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label={t("projects.status_filter")}
        >
          <option value="">{t("projects.all_statuses")}</option>
          <option value="active">{t("projects.status.active")}</option>
          <option value="planned">{t("projects.status.planned")}</option>
          <option value="paused">{t("projects.status.paused")}</option>
          <option value="completed">{t("projects.status.completed")}</option>
        </select>
        <div className="view-sel" role="group" aria-label={t("projects.layout")}>
          <button type="button" className={`view-btn${layout === "cards" ? " active" : ""}`} onClick={() => setLayout("cards")}>
            <LayoutGrid size={14} /> {t("projects.cards")}
          </button>
          <button type="button" className={`view-btn${layout === "list" ? " active" : ""}`} onClick={() => setLayout("list")}>
            <List size={14} /> {t("projects.list")}
          </button>
        </div>
      </div>

      {loading && !data && (
        <div className="center-fill">
          <Spinner size={20} />
        </div>
      )}
      {loadError && <ErrorState message={loadError.message} onRetry={refresh} />}
      {data && !data.items.length && (
        <Empty
          icon={<FolderKanban size={28} />}
          title={t("projects.empty")}
          hint={t("projects.empty_hint")}
          action={
            <button className="btn primary" onClick={() => setNewOpen(true)}>
              {t("projects.new")}
            </button>
          }
        />
      )}

      {layout === "cards" ? (
        <div className="board-grid">{data?.items.map(renderCard)}</div>
      ) : (
        <div className="panel" style={{ padding: 0, overflow: "hidden" }}>
          <table className="table">
            <thead>
              <tr>
                <th>{t("projects.title")}</th>
                <th>{t("projects.status_label")}</th>
                <th>{t("progress.label")}</th>
                <th>{t("projects.current_milestone")}</th>
                <th aria-label={t("projects.actions")} />
              </tr>
            </thead>
            <tbody>
              {data?.items.map((p) => {
                const st = p.completed_at ? "completed" : p.archived_at ? "archived" : p.status;
                const total = p.task_total ?? 0;
                const done = p.task_approved ?? 0;
                return (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/projects/${p.id}`} className="row gap8" style={{ textDecoration: "none", color: "inherit" }}>
                        <span className={`project-glyph tone-${glyphTone(p.key_prefix || p.name)}`} style={{ width: 28, height: 28, fontSize: 10 }}>
                          {(p.key_prefix || p.name).slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <div className="strong">{p.name}</div>
                          <div className="muted tiny ellipsis" style={{ maxWidth: 280 }}>
                            {p.purpose}
                          </div>
                        </div>
                      </Link>
                    </td>
                    <td>
                      <Chip tone={st === "active" ? "lime" : "gray"}>{t(`projects.status.${st}`)}</Chip>
                    </td>
                    <td>
                      <div style={{ minWidth: 160 }}>
                        <TaskProgress done={done} total={total} counts={p.stage_counts} compact />
                      </div>
                    </td>
                    <td className="muted small">{p.current_milestone_title || "—"}</td>
                    <td onClick={(e) => e.stopPropagation()}>{projectActions(p)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <NewProjectModal open={newOpen} onClose={() => setNewOpen(false)} onCreated={() => refresh()} />
      <EditProjectModal
        open={!!editProject}
        project={editProject}
        onClose={() => setEditProject(null)}
        onSaved={() => refresh()}
      />
    </div>
  );
}

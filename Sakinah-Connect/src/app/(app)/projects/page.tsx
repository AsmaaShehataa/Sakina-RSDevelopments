"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { FolderKanban, LayoutGrid, List, Plus } from "lucide-react";
import { useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useSession } from "@/components/providers";
import { NewProjectModal } from "@/components/forms";
import { Avatar, Chip, Empty, ErrorState, ProgressLine, Spinner } from "@/components/ui";

function glyphTone(key: string) {
  let n = 0;
  for (const c of key) n += c.charCodeAt(0);
  return n % 6;
}

export default function ProjectsPage() {
  const { t } = useT();
  const { session, memberName } = useSession();
  useCrumbs([{ label: t("brand.workspace"), href: "/today" }, { label: t("projects.title") }]);
  const [type, setType] = useState<string>("");
  const [status, setStatus] = useState<string>("");
  const [q, setQ] = useState("");
  const [layout, setLayout] = useState<"cards" | "list">("cards");
  const [newOpen, setNewOpen] = useState(false);
  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (type) p.set("type", type);
    if (status) p.set("status", status);
    if (q.trim()) p.set("q", q.trim());
    return p.toString();
  }, [type, status, q]);
  const { data, error, loading, refresh } = useApi<{ items: any[]; counts: { software: number; automation: number; total: number } }>(
    `/projects${query ? `?${query}` : ""}`,
  );

  const renderCard = (p: any) => {
    const st = p.completed_at ? "completed" : p.archived_at ? "archived" : p.status;
    const total = p.task_total ?? 0;
    const done = p.task_approved ?? 0;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const members: string[] = (p.member_ids ?? []).slice(0, 4);
    return (
      <Link key={p.id} href={`/projects/${p.id}`} className="card project-card">
        <div className="project-card-top">
          <span className={`project-glyph tone-${glyphTone(p.key_prefix || p.name)}`} aria-hidden>
            {(p.key_prefix || p.name).slice(0, 2).toUpperCase()}
          </span>
          <div className="grow">
            <div className="project-card-title">{p.name}</div>
            <div className="project-card-meta">
              <Chip tone={p.type === "automation" ? "purple" : "blue"}>{t(`projects.type.${p.type}`)}</Chip>
              <Chip tone={st === "active" ? "lime" : st === "paused" ? "amber" : st === "completed" ? "green" : "gray"}>
                {t(`projects.status.${st}`)}
              </Chip>
            </div>
          </div>
        </div>
        <div className="project-card-purpose">{p.purpose || t("projects.no_purpose")}</div>
        <div>
          <div className="project-progress-head">
            <span className="muted tiny">
              {total === 0 ? t("progress.no_tasks_yet") : t("progress.tasks_approved", { done, total })}
            </span>
            <span className="pct">{total === 0 ? t("progress.not_started_short") : `${pct}%`}</span>
          </div>
          <ProgressLine done={done} total={total} thick />
        </div>
        <div className="muted tiny">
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
      </Link>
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
        <button type="button" className={`chip-btn${type === "" ? " active" : ""}`} onClick={() => setType("")}>
          {t("projects.all")} ({data?.counts.total ?? "–"})
        </button>
        <button type="button" className={`chip-btn${type === "internal_software" ? " active" : ""}`} onClick={() => setType("internal_software")}>
          {t("projects.type.internal_software")} ({data?.counts.software ?? "–"})
        </button>
        <button type="button" className={`chip-btn${type === "automation" ? " active" : ""}`} onClick={() => setType("automation")}>
          {t("projects.type.automation")} ({data?.counts.automation ?? "–"})
        </button>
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
      {error && <ErrorState message={error.message} onRetry={refresh} />}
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
                <th>{t("projects.type_label")}</th>
                <th>{t("projects.status_label")}</th>
                <th>{t("progress.label")}</th>
                <th>{t("projects.current_milestone")}</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((p) => {
                const st = p.completed_at ? "completed" : p.archived_at ? "archived" : p.status;
                const total = p.task_total ?? 0;
                const done = p.task_approved ?? 0;
                return (
                  <tr key={p.id} style={{ cursor: "pointer" }} onClick={() => (window.location.href = `/projects/${p.id}`)}>
                    <td>
                      <div className="row gap8">
                        <span className={`project-glyph tone-${glyphTone(p.key_prefix || p.name)}`} style={{ width: 28, height: 28, fontSize: 10 }}>
                          {(p.key_prefix || p.name).slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <div className="strong">{p.name}</div>
                          <div className="muted tiny ellipsis" style={{ maxWidth: 280 }}>
                            {p.purpose}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Chip tone={p.type === "automation" ? "purple" : "blue"}>{t(`projects.type.${p.type}`)}</Chip>
                    </td>
                    <td>
                      <Chip tone={st === "active" ? "lime" : "gray"}>{t(`projects.status.${st}`)}</Chip>
                    </td>
                    <td>
                      <div style={{ minWidth: 120 }}>
                        <div className="muted tiny" style={{ marginBottom: 4 }}>
                          {done}/{total}
                        </div>
                        <ProgressLine done={done} total={total} />
                      </div>
                    </td>
                    <td className="muted small">{p.current_milestone_title || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <NewProjectModal open={newOpen} onClose={() => setNewOpen(false)} onCreated={() => refresh()} />
    </div>
  );
}

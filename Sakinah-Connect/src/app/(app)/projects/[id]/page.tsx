"use client";
import { use, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { fmtDate } from "@/lib/shared/format";
import { useCrumbs } from "@/components/shell";
import { NewMilestoneModal, NewTaskModal } from "@/components/forms";
import { TaskViews } from "@/components/task-views";
import { Chip, Empty, ErrorState, ProgressLine, Spinner, Tabs } from "@/components/ui";

export default function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useT();
  const { data, error, loading, refresh } = useApi<{ project: any; milestones: any[]; decisions: any[] }>(`/projects/${id}`);
  const [tab, setTab] = useState<"work" | "milestones" | "context">("work");
  const [milestoneFilter, setMilestoneFilter] = useState<string>("");
  const [newTask, setNewTask] = useState(false);
  const [newMs, setNewMs] = useState(false);

  useCrumbs([
    { label: t("projects.title"), href: "/projects" },
    { label: data?.project?.name ?? t("common.loading") },
  ]);

  const taskQuery = useMemo(() => {
    const p = new URLSearchParams({ project_id: id, limit: "200", sort: milestoneFilter ? "manual" : "updated" });
    if (milestoneFilter) p.set("milestone_id", milestoneFilter);
    return p.toString();
  }, [id, milestoneFilter]);

  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (error) return <ErrorState message={error.message} onRetry={refresh} />;
  if (!data) return null;
  const p = data.project;
  const status = p.completed_at ? "completed" : p.archived_at ? "archived" : p.status;

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head row gap8" style={{ alignItems: "flex-start" }}>
        <div className="grow">
          <div className="row gap8" style={{ marginBottom: 6 }}>
            <Chip tone={p.type === "automation" ? "purple" : "blue"}>{t(`projects.type.${p.type}`)}</Chip>
            <Chip tone={status === "active" ? "green" : status === "paused" ? "amber" : "gray"}>{t(`projects.status.${status}`)}</Chip>
            <span className="mono muted">{p.key_prefix}</span>
          </div>
          <h1>{p.name}</h1>
          <p className="muted small" style={{ margin: "6px 0 0" }}>
            {p.purpose}
          </p>
          <div style={{ marginTop: 10, maxWidth: 360 }}>
            <ProgressLine done={p.task_approved} total={p.task_total} thick />
            <div className="muted tiny" style={{ marginTop: 4 }}>
              {t("progress.tasks_approved", { done: p.task_approved, total: p.task_total })}
            </div>
          </div>
        </div>
        <button className="btn" type="button" onClick={() => setNewMs(true)}>
          <Plus size={14} /> {t("milestones.new")}
        </button>
        <button className="btn primary" type="button" onClick={() => setNewTask(true)} disabled={!data.milestones.length}>
          <Plus size={14} /> {t("task.new")}
        </button>
      </div>

      <Tabs
        label={t("projects.tabs")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "work", label: t("projects.tab.work") },
          { id: "milestones", label: t("projects.tab.milestones") },
          { id: "context", label: t("projects.tab.context") },
        ]}
      />

      {tab === "work" && (
        <>
          <div className="row gap8">
            <button type="button" className={`chip-btn${!milestoneFilter ? " active" : ""}`} onClick={() => setMilestoneFilter("")}>
              {t("common.all")}
            </button>
            {data.milestones.map((m) => (
              <button key={m.id} type="button" className={`chip-btn${milestoneFilter === m.id ? " active" : ""}`} onClick={() => setMilestoneFilter(m.id)}>
                {m.title}
              </button>
            ))}
          </div>
          {!data.milestones.length ? (
            <Empty title={t("milestones.empty")} hint={t("milestones.empty_hint")} action={<button className="btn primary" onClick={() => setNewMs(true)}>{t("milestones.new")}</button>} />
          ) : (
            <TaskViews query={taskQuery} />
          )}
        </>
      )}

      {tab === "milestones" && (
        <div className="stack" style={{ gap: 10 }}>
          {!data.milestones.length && <Empty title={t("milestones.empty")} />}
          {data.milestones.map((m) => (
            <div key={m.id} className="card">
              <div className="row gap8">
                <strong className="grow">{m.title}</strong>
                {m.completed_at && <Chip tone="lime">{t("projects.status.completed")}</Chip>}
                {m.target_date && <span className="muted small">{fmtDate(m.target_date)}</span>}
              </div>
              <p className="muted small" style={{ margin: "6px 0 10px" }}>
                {m.outcome}
              </p>
              <ProgressLine done={m.task_approved} total={m.task_total} />
              <div className="muted tiny" style={{ marginTop: 6 }}>
                {t("progress.tasks_approved", { done: m.task_approved, total: m.task_total })}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "context" && (
        <div className="card">
          <strong className="small">{t("projects.context")}</strong>
          <pre className="context-pre">{p.context?.trim() || t("projects.no_context")}</pre>
          {!!data.decisions.length && (
            <>
              <strong className="small" style={{ display: "block", marginTop: 16 }}>
                {t("projects.decisions")}
              </strong>
              {data.decisions.map((d) => (
                <div key={d.id} className="task-row" style={{ alignItems: "flex-start" }}>
                  <div className="grow">
                    <div className="small">{d.body}</div>
                    <div className="muted tiny">
                      {d.author_name} · {fmtDate(d.created_at?.slice?.(0, 10) ?? d.created_at)}
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      <NewTaskModal
        open={newTask}
        onClose={() => setNewTask(false)}
        projectId={id}
        milestoneId={milestoneFilter || data.milestones[0]?.id}
        onCreated={() => refresh()}
      />
      <NewMilestoneModal open={newMs} onClose={() => setNewMs(false)} projectId={id} onCreated={() => refresh()} />
    </div>
  );
}

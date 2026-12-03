"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { List, Plus, Rows3 } from "lucide-react";
import { ApiError, get, post, del, newKey, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { fmtDate } from "@/lib/shared/format";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useToast } from "@/components/providers";
import { EditMilestoneModal, EditProjectModal, NewMilestoneModal, NewTaskModal } from "@/components/forms";
import { MilestoneWorkBoard, TaskViews } from "@/components/task-views";
import { Chip, ErrorState, Modal, Spinner, TaskProgress } from "@/components/ui";

type ProjectWorkView = "milestones" | "tasks";

type Milestone = {
  id: string;
  title: string;
  outcome: string;
  target_date?: string | null;
  completed_at?: string | null;
  archived_at?: string | null;
  version: number;
  task_total: number;
  task_approved: number;
  stage_counts?: Record<string, number> | null;
};

type DeptMember = { id: string; display_name: string; role?: string | null };

export default function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useT();
  const router = useRouter();
  const { toast, error: showError } = useToast();
  const confirm = useConfirm();
  const { data, error, loading, refresh } = useApi<{ project: any; milestones: Milestone[]; decisions: any[] }>(`/projects/${id}`);
  const [newTask, setNewTask] = useState(false);
  const [newMs, setNewMs] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editMs, setEditMs] = useState<Milestone | null>(null);
  const [readMs, setReadMs] = useState<Milestone | null>(null);
  const [taskMsId, setTaskMsId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [assignees, setAssignees] = useState<DeptMember[]>([]);
  const [workView, setWorkView] = useState<ProjectWorkView>("milestones");

  useCrumbs([
    { label: t("sprints.title"), href: "/sprints" },
    ...(data?.project?.sprint_id
      ? [{ label: data.project.sprint_name || t("sprints.title"), href: `/sprints/${data.project.sprint_id}` }]
      : [{ label: t("projects.title"), href: "/projects" }]),
    { label: data?.project?.name || data?.project?.key_prefix || t("projects.title") },
  ]);

  useEffect(() => {
    const deptIds = [
      data?.project?.department_id,
      ...((data?.project?.collaborating_departments as { id: string }[] | undefined) ?? []).map((d) => d.id),
    ].filter(Boolean) as string[];
    if (!deptIds.length) {
      setAssignees([]);
      return;
    }
    let cancelled = false;
    get<{ items: DeptMember[] }>(`/departments/members?ids=${encodeURIComponent(deptIds.join(","))}`)
      .then((r) => {
        if (!cancelled) setAssignees(r.items);
      })
      .catch(() => {
        if (!cancelled) setAssignees([]);
      });
    return () => {
      cancelled = true;
    };
  }, [data?.project?.department_id, data?.project?.collaborating_departments]);

  const remove = async () => {
    if (!data?.project) return;
    const p = data.project;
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
      router.push("/projects");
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
            router.push("/projects");
          } catch (e2) {
            showError(e2);
          }
        }
      } else {
        showError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const removeMilestone = async (m: Milestone) => {
    const ok = await confirm({
      title: t("milestones.delete"),
      message: t("milestones.delete_confirm", { name: m.title }),
      confirmLabel: t("milestones.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/milestones/${m.id}?confirm=true`);
      toast(t("milestones.deleted"), "success");
      refresh();
    } catch (err) {
      const ae = err as ApiError;
      if (ae.code === "confirmation_required") {
        const again = await confirm({
          title: t("milestones.delete"),
          message: ae.message,
          confirmLabel: t("milestones.delete"),
          danger: true,
        });
        if (again) {
          try {
            await del(`/milestones/${m.id}?confirm=true`);
            toast(t("milestones.deleted"), "success");
            refresh();
          } catch (e2) {
            showError(e2);
          }
        }
      } else {
        showError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const archiveMilestone = async (m: Milestone, archive: boolean) => {
    setBusy(true);
    try {
      await post(`/milestones/${m.id}/${archive ? "archive" : "unarchive"}`, {}, newKey());
      toast(archive ? t("milestones.archived") : t("milestones.unarchived"), "success");
      refresh();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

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
  const openSprint = p.sprint_status !== "closed";
  const openMilestones = data.milestones.filter((m) => !m.archived_at);
  const defaultMsId = openMilestones[0]?.id;

  return (
    <div className="page project-page">
      <div className="page-head project-head">
        <div className="project-head-main">
          <div className="row gap8">
            <Chip tone={status === "active" ? "green" : status === "paused" ? "amber" : "gray"}>{t(`projects.status.${status}`)}</Chip>
            <span className="mono muted">{p.key_prefix}</span>
            {p.department_name ? <Chip tone="gray">{p.department_name}</Chip> : null}
            {(p.collaborating_departments as { id: string; name: string }[] | undefined)?.map((d) => (
              <Chip key={d.id} tone="blue">
                {d.name}
              </Chip>
            ))}
          </div>
          <h1>{p.name}</h1>
          {p.purpose ? <p className="muted small project-purpose">{p.purpose}</p> : null}
          {p.task_total > 0 && (
            <div className="project-progress">
              <TaskProgress done={p.task_approved} total={p.task_total} counts={p.stage_counts} thick />
            </div>
          )}
        </div>
        <div className="project-head-actions">
          {openSprint && (
            <>
              <button className="btn" type="button" disabled={busy} onClick={() => setEditOpen(true)}>
                {t("projects.edit")}
              </button>
              <button className="btn" type="button" disabled={busy} onClick={remove}>
                {t("projects.delete")}
              </button>
            </>
          )}
          <button className="btn" type="button" onClick={() => setNewMs(true)}>
            <Plus size={14} /> {t("milestones.new")}
          </button>
          <button
            className="btn primary"
            type="button"
            onClick={() => {
              setTaskMsId(defaultMsId);
              setNewTask(true);
            }}
            disabled={!defaultMsId}
          >
            <Plus size={14} /> {t("task.new")}
          </button>
        </div>
      </div>

      <section className="project-section">
        <div className="view-toolbar project-work-toolbar">
          <div className="view-sel" role="group" aria-label={t("view.label")}>
            <button
              type="button"
              className={`view-btn${workView === "milestones" ? " active" : ""}`}
              aria-pressed={workView === "milestones"}
              onClick={() => setWorkView("milestones")}
              title={t("view.milestones")}
            >
              <Rows3 size={14} />
              <span className="only-desktop">{t("view.milestones")}</span>
            </button>
            <button
              type="button"
              className={`view-btn${workView === "tasks" ? " active" : ""}`}
              aria-pressed={workView === "tasks"}
              onClick={() => setWorkView("tasks")}
              title={t("tasks.title")}
            >
              <List size={14} />
              <span className="only-desktop">{t("tasks.title")}</span>
            </button>
          </div>
        </div>

        {workView === "milestones" ? (
          <MilestoneWorkBoard
            projectId={id}
            milestones={data.milestones}
            assignees={assignees}
            busy={busy}
            onRefresh={refresh}
            onNewMilestone={() => setNewMs(true)}
            onNewTask={(milestoneId) => {
              setTaskMsId(milestoneId || defaultMsId);
              setNewTask(true);
            }}
            onReadMilestone={(m) => setReadMs(m as Milestone)}
            onEditMilestone={(m) => setEditMs(m as Milestone)}
            onArchiveMilestone={(m, archive) => archiveMilestone(m as Milestone, archive)}
            onDeleteMilestone={(m) => removeMilestone(m as Milestone)}
          />
        ) : (
          <TaskViews
            key={`project-tasks-${id}`}
            query={`project_id=${encodeURIComponent(id)}&limit=200`}
            defaultView="list"
            views={["list"]}
            showSelector={false}
            listGroupBy="none"
            groupModes={["none", "stage", "assignee", "sprint"]}
            notionToolbar
            defaultPropsVisible={{ project: false, sprint: true }}
            propertyKeys={[
              "assignee",
              "collaborators",
              "due",
              "estimate",
              "urgency",
              "sprint",
              "subtasks",
              "status",
            ]}
            filterFields={["status", "assignee", "sprint"]}
            assignees={assignees}
            onRefresh={refresh}
            canQuickCreate={!!defaultMsId}
            onQuickCreate={
              defaultMsId
                ? async (title) => {
                    await post(
                      "/tasks",
                      { project_id: id, milestone_id: defaultMsId, title },
                      newKey(),
                    );
                    toast(t("task.created_quick"), "success");
                  }
                : undefined
            }
            emptyAction={
              defaultMsId ? (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    setTaskMsId(defaultMsId);
                    setNewTask(true);
                  }}
                >
                  <Plus size={14} /> {t("task.new")}
                </button>
              ) : undefined
            }
          />
        )}
      </section>

      <EditProjectModal open={editOpen} project={p} onClose={() => setEditOpen(false)} onSaved={() => refresh()} />
      <EditMilestoneModal open={!!editMs} milestone={editMs} onClose={() => setEditMs(null)} onSaved={() => refresh()} />
      <NewTaskModal
        open={newTask}
        onClose={() => setNewTask(false)}
        projectId={id}
        milestoneId={taskMsId || defaultMsId}
        onCreated={() => refresh()}
      />
      <NewMilestoneModal open={newMs} onClose={() => setNewMs(false)} projectId={id} onCreated={() => refresh()} />

      <Modal open={!!readMs} onClose={() => setReadMs(null)} title={t("milestones.read")} subtitle={readMs?.title}>
        {readMs && (
          <div className="stack" style={{ gap: 12 }}>
            <div>
              <div className="muted tiny">{t("milestones.outcome")}</div>
              <p className="small" style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>
                {readMs.outcome || "—"}
              </p>
            </div>
            <div className="row gap8">
              <span className="muted tiny grow">{t("milestones.target")}</span>
              <span className="small">{readMs.target_date ? fmtDate(readMs.target_date) : "—"}</span>
            </div>
            <div>
              <div className="muted tiny" style={{ marginBottom: 6 }}>{t("progress.label")}</div>
              <TaskProgress done={readMs.task_approved} total={readMs.task_total} counts={readMs.stage_counts} />
            </div>
            {readMs.archived_at && <Chip tone="gray">{t("milestones.archived_label")}</Chip>}
            {readMs.completed_at && <Chip tone="lime">{t("projects.status.completed")}</Chip>}
            <div className="row end gap8">
              {!readMs.archived_at && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setEditMs(readMs);
                    setReadMs(null);
                  }}
                >
                  {t("milestones.edit")}
                </button>
              )}
              <button type="button" className="btn primary" onClick={() => setReadMs(null)}>
                {t("common.close")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

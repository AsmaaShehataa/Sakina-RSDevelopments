"use client";
import Link from "next/link";
import { use, useMemo, useState, type FormEvent } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Hash,
  ListTodo,
  Loader,
  Plus,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { ApiError, useApi, post, patch, del, newKey } from "@/lib/client/api";
import { useT, type Lang } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { CloseSprintModal, NewProjectModal, NewTaskModal } from "@/components/forms";
import { SprintPlanningNotes } from "@/components/sprint-planning-notes";
import { TaskViews } from "@/components/task-views";
import { Chip, Empty, ErrorState, Field, Modal, ProgressLine, Spinner, Tabs, TaskProgress } from "@/components/ui";
import { fmtDate, fmtDateLong, todayCairo } from "@/lib/shared/format";

function sprintTimelinePct(startsOn?: string | null, endsOn?: string | null, tz = "Africa/Cairo") {
  if (!startsOn || !endsOn) return null;
  const start = startsOn.slice(0, 10);
  const end = endsOn.slice(0, 10);
  if (end <= start) return null;
  const today = todayCairo(tz);
  if (today <= start) return 0;
  if (today >= end) return 100;
  const s = Date.parse(`${start}T00:00:00Z`);
  const e = Date.parse(`${end}T00:00:00Z`);
  const n = Date.parse(`${today}T00:00:00Z`);
  return Math.round(((n - s) / (e - s)) * 100);
}

function SprintProperties({
  sprint,
  taskTotal,
  onOpenTasks,
  lang,
  tz,
}: {
  sprint: any;
  taskTotal: number;
  onOpenTasks: () => void;
  lang: Lang;
  tz: string;
}) {
  const { t } = useT();
  const [expanded, setExpanded] = useState(true);
  const pct = Number(sprint.completion_pct ?? 0);
  const timeline = sprintTimelinePct(sprint.starts_on, sprint.ends_on, tz);
  const sprintIdLabel = `${sprint.key_prefix || "SP"}-${String(sprint.position ?? 0).padStart(2, "0")}`;

  return (
    <div className="sprint-props">
      {expanded && (
        <div className="sprint-props-grid">
          <div className="sprint-prop">
            <span className="sprint-prop-label">
              <Hash size={14} aria-hidden />
              {t("sprint_props.id")}
            </span>
            <span className="sprint-prop-value mono">{sprintIdLabel}</span>
          </div>
          <div className="sprint-prop">
            <span className="sprint-prop-label">
              <Loader size={14} aria-hidden />
              {t("sprint_props.status")}
            </span>
            <span className="sprint-prop-value">
              <Chip tone={sprint.status === "current" ? "lime" : sprint.status === "planning" ? "blue" : "gray"}>
                {t(`sprints.status.${sprint.status}`)}
              </Chip>
            </span>
          </div>
          <div className="sprint-prop sprint-prop-target">
            <span className="sprint-prop-label">
              <Crosshair size={14} aria-hidden />
              {t("sprint_props.target")}
            </span>
            <span className="sprint-prop-value">
              {sprint.description?.trim() ? (
                <span className="sprint-target-text">{sprint.description.trim()}</span>
              ) : (
                <span className="muted">{t("sprint_props.no_target")}</span>
              )}
            </span>
          </div>
          <div className="sprint-prop sprint-prop-dates">
            <span className="sprint-prop-label">
              <CalendarDays size={14} aria-hidden />
              {t("sprint_props.dates")}
            </span>
            <span className="sprint-prop-value sprint-prop-dates-value">
              {sprint.starts_on || sprint.ends_on ? (
                <>
                  <span className="sprint-date-range">
                    {sprint.starts_on ? fmtDateLong(sprint.starts_on, lang) : "–"}
                    <span className="sprint-date-arrow" aria-hidden>
                      →
                    </span>
                    {sprint.ends_on ? fmtDateLong(sprint.ends_on, lang) : "–"}
                  </span>
                  {timeline != null && (
                    <span className="sprint-timeline" title={`${timeline}%`}>
                      <span className="sprint-timeline-fill" style={{ width: `${timeline}%` }} />
                    </span>
                  )}
                </>
              ) : (
                <span className="muted">{t("sprints.no_dates")}</span>
              )}
            </span>
          </div>
          <div className="sprint-prop">
            <span className="sprint-prop-label">
              <ListTodo size={14} aria-hidden />
              {t("sprint_props.total_tasks")}
            </span>
            <span className="sprint-prop-value">{taskTotal}</span>
          </div>
          <div className="sprint-prop">
            <span className="sprint-prop-label">
              <TrendingUp size={14} aria-hidden />
              {t("sprint_props.completion")}
            </span>
            <span className="sprint-prop-value sprint-prop-completion">
              <span className="sprint-completion-pct">{pct.toFixed(2)}%</span>
              <span
                className="sprint-completion-ring"
                style={{ background: `conic-gradient(var(--lime-deep, #7ad62e) ${pct}%, var(--chip-gray-bg) 0)` }}
                aria-hidden
              />
            </span>
          </div>
        </div>
      )}
      <div className="sprint-props-foot">
        <button type="button" className="sprint-props-toggle" onClick={() => setExpanded((v) => !v)}>
          {expanded ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
          {expanded ? t("sprint_props.hide") : t("sprint_props.show")}
        </button>
        <div className="sprint-props-relations">
          <span className="sprint-props-relations-label">{t("sprint_props.relations")}</span>
          <button type="button" className="sprint-props-relation" onClick={onOpenTasks}>
            <ListTodo size={14} aria-hidden />
            {t("sprint_props.n_tasks", { n: taskTotal })}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SprintDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, lang } = useT();
  const router = useRouter();
  const { session } = useSession();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const tz = session?.workspace.timezone ?? "Africa/Cairo";
  const [tab, setTab] = useState<"tasks" | "projects" | "members" | "progress" | "requests" | "details">("tasks");
  const [closeOpen, setCloseOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [planningNotes, setPlanningNotes] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [status, setStatus] = useState<"planning" | "current" | "closed">("planning");
  const [memberId, setMemberId] = useState("");

  const { data, error: err, loading, refresh } = useApi<{
    sprint: any;
    projects: any[];
    members: any[];
    can_manage: boolean;
    can_delete: boolean;
  }>(`/sprints/${id}`);
  const { data: sprintsList } = useApi<{ items: { id: string; name: string; status: string }[] }>("/sprints");
  const { data: requests, refresh: refreshRequests } = useApi<{ items: any[] }>(
    data?.can_manage ? `/project-requests?sprint_id=${id}` : null,
  );
  const currentConflict = useMemo(() => {
    if (status !== "current") return null;
    const other = (sprintsList?.items ?? []).find((s) => s.status === "current" && s.id !== id);
    return other ?? null;
  }, [status, sprintsList?.items, id]);

  useCrumbs([
    { label: t("sprints.title"), href: "/sprints" },
    {
      label: data?.sprint?.name || t("sprints.title"),
      href: tab === "tasks" ? undefined : `/sprints/${id}`,
    },
    ...(tab === "projects"
      ? [{ label: t("sprints.projects") }]
      : tab === "members"
        ? [{ label: t("sprints.members") }]
        : tab === "progress"
          ? [{ label: t("sprints.progress_tab") }]
          : tab === "details"
            ? [{ label: t("sprints.details") }]
            : tab === "requests"
              ? [{ label: t("requests.title") }]
              : []),
  ]);

  const openEdit = () => {
    const s = data?.sprint;
    if (!s) return;
    // Seed once on open — do not re-sync from poll while the modal is open,
    // or typed fields (Sprint Target, etc.) get wiped before Save.
    setName(s.name ?? "");
    setDescription(s.description ?? "");
    setPlanningNotes(s.planning_notes ?? "");
    setStartsOn(s.starts_on ? String(s.starts_on).slice(0, 10) : "");
    setEndsOn(s.ends_on ? String(s.ends_on).slice(0, 10) : "");
    setStatus(s.status === "current" || s.status === "closed" ? s.status : "planning");
    setEditOpen(true);
  };

  const roster = session?.members ?? [];
  const availableMembers = useMemo(() => {
    const taken = new Set((data?.members ?? []).map((m: any) => m.id));
    return roster.filter((m) => !taken.has(m.id) && m.state !== "inactive");
  }, [roster, data?.members]);

  const remove = async () => {
    if (!data?.sprint) return;
    const s = data.sprint;
    const ok = await confirm({
      title: t("sprints.delete"),
      message: t("sprints.delete_confirm", { name: s.name }),
      confirmLabel: t("sprints.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/sprints/${id}?confirm=true`);
      toast(t("sprints.deleted"), "success");
      router.push("/sprints");
    } catch (err) {
      const ae = err as ApiError;
      if (ae.code === "confirmation_required") {
        const again = await confirm({
          title: t("sprints.delete"),
          message: ae.message,
          confirmLabel: t("sprints.delete"),
          danger: true,
        });
        if (again) {
          try {
            await del(`/sprints/${id}?confirm=true`);
            toast(t("sprints.deleted"), "success");
            router.push("/sprints");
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

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (currentConflict) {
      toast(t("sprints.one_current_exists", { name: currentConflict.name }), "error");
      return;
    }
    setBusy(true);
    try {
      await patch(`/sprints/${id}`, {
        name: name.trim(),
        description: description.trim(),
        planning_notes: planningNotes.trim(),
        starts_on: startsOn || null,
        ends_on: endsOn || null,
        status,
      });
      toast(t("sprints.saved"), "success");
      setEditOpen(false);
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const addMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!memberId) return;
    setBusy(true);
    try {
      await post(`/sprints/${id}/members`, { member_ids: [memberId] }, newKey());
      toast(t("sprints.member_added"), "success");
      setAddMemberOpen(false);
      setMemberId("");
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const removeMember = async (mid: string) => {
    setBusy(true);
    try {
      await del(`/sprints/${id}/members/${mid}`);
      toast(t("sprints.member_removed"), "success");
      refresh();
    } catch (err) {
      error(err);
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
  if (err) return <ErrorState message={err.message} onRetry={refresh} />;
  if (!data) return null;
  const s = data.sprint;
  const openSprint = s.status !== "closed";
  const manage = data.can_manage && openSprint;
  const sprintProjects = (data.projects ?? []).map((p: { id: string; name: string; key_prefix?: string }) => ({
    id: p.id,
    name: p.name,
    key_prefix: p.key_prefix ?? "",
  }));
  const sprintAssignees = (data.members ?? []).map((m: { id: string; display_name: string; role?: string | null }) => ({
    id: m.id,
    display_name: m.display_name,
    role: m.role,
  }));

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head row gap8" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="grow">
          <h1>{s.name}</h1>
        </div>
        <div className="row gap8" style={{ flexWrap: "wrap" }}>
          {manage && (
            <button type="button" className="btn" onClick={openEdit}>
              {t("sprints.edit")}
            </button>
          )}
          {manage && (
            <button type="button" className="btn primary" onClick={() => setProjectOpen(true)}>
              <Plus size={14} /> {t("projects.new")}
            </button>
          )}
          {data.can_manage && s.status === "current" && (
            <button type="button" className="btn" onClick={() => setCloseOpen(true)}>
              {t("sprints.close")}
            </button>
          )}
          {data.can_delete && (
            <button type="button" className="btn" disabled={busy} onClick={remove}>
              {t("sprints.delete")}
            </button>
          )}
        </div>
      </div>

      <SprintProperties
        sprint={s}
        taskTotal={s.task_total ?? 0}
        onOpenTasks={() => setTab("tasks")}
        lang={lang}
        tz={tz}
      />

      <Tabs
        label={t("sprints.title")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "tasks", label: t("sprints.tasks") },
          { id: "projects", label: t("sprints.projects") },
          { id: "members", label: t("sprints.members") },
          { id: "progress", label: t("sprints.progress_tab") },
          { id: "details", label: t("sprints.details") },
          ...(data.can_manage ? [{ id: "requests" as const, label: t("requests.title") }] : []),
        ]}
      />

      {tab === "tasks" && (
        <div className="stack" style={{ gap: 28 }}>
          <div className="row end">
            {openSprint && (
              <button type="button" className="btn primary" onClick={() => setNewTaskOpen(true)} disabled={!sprintProjects.length}>
                <Plus size={14} /> {t("task.new")}
              </button>
            )}
          </div>
          <TaskViews
            key={`sprint-tasks-${id}`}
            query={`sprint_id=${encodeURIComponent(id)}&limit=500&sort=updated`}
            defaultView="list"
            views={["list"]}
            showSelector={false}
            listGroupBy="stage"
            groupModes={["stage", "assignee", "project"]}
            notionToolbar
            showInvolvementFilter
            defaultPropsVisible={{ sprint: true }}
            propertyKeys={[
              "assignee",
              "collaborators",
              "due",
              "estimate",
              "urgency",
              "project",
              "sprint",
              "subtasks",
              "status",
            ]}
            filterFields={["project", "status", "assignee"]}
            assignees={sprintAssignees}
            onRefresh={refresh}
            canQuickCreate={!!(openSprint && sprintProjects.length)}
            onQuickCreate={
              openSprint && sprintProjects.length
                ? async (title) => {
                    setQuickTaskTitle(title);
                    setNewTaskOpen(true);
                  }
                : undefined
            }
            emptyAction={
              openSprint && sprintProjects.length ? (
                <button type="button" className="btn primary" onClick={() => setNewTaskOpen(true)}>
                  <Plus size={14} /> {t("task.new")}
                </button>
              ) : undefined
            }
          />
          <SprintPlanningNotes
            sprintId={id}
            notes={s.planning_notes ?? ""}
            canEdit={!!manage}
            onSaved={refresh}
          />
          <NewTaskModal
            open={newTaskOpen}
            onClose={() => {
              setNewTaskOpen(false);
              setQuickTaskTitle("");
            }}
            projectId={sprintProjects.length === 1 ? sprintProjects[0].id : undefined}
            projectOptions={sprintProjects}
            initialTitle={quickTaskTitle}
            onCreated={() => refresh()}
          />
        </div>
      )}

      {tab === "projects" && (
        <div className="stack" style={{ gap: 14 }}>
          {manage && !!data.projects?.length && (
            <div className="row end">
              <button type="button" className="btn primary" onClick={() => setProjectOpen(true)}>
                <Plus size={14} /> {t("projects.new")}
              </button>
            </div>
          )}
          {!data.projects?.length ? (
            <Empty
              title={t("sprints.no_projects")}
              hint={manage ? t("sprints.no_projects_hint") : undefined}
              action={
                manage ? (
                  <button type="button" className="btn primary" onClick={() => setProjectOpen(true)}>
                    <Plus size={14} /> {t("projects.new")}
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="project-card-grid">
              {data.projects.map((p: any) => (
                <Link key={p.id} href={`/projects/${p.id}`} className="card project-card">
                  <div className="row gap8" style={{ marginBottom: 8 }}>
                    <Chip tone={p.type === "automation" ? "purple" : "blue"}>
                      {p.type === "internal_software" || p.type === "automation"
                        ? t(`projects.type.${p.type}`)
                        : p.type}
                    </Chip>
                    <Chip tone={p.status === "active" ? "green" : p.status === "paused" ? "amber" : "gray"}>
                      {t(`projects.status.${p.completed_at ? "completed" : p.status}`)}
                    </Chip>
                    <span className="mono muted tiny">{p.key_prefix}</span>
                  </div>
                  <strong className="project-card-title">{p.name}</strong>
                  {p.purpose && <p className="muted small project-card-purpose">{p.purpose}</p>}
                  <div className="project-card-foot" style={{ flexDirection: "column", alignItems: "stretch" }}>
                    {p.task_total > 0 ? (
                      <TaskProgress done={p.task_approved ?? 0} total={p.task_total} counts={p.stage_counts} compact />
                    ) : (
                      <span className="muted tiny">{t("sprints.open_project_hint")}</span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "progress" && (
        <div className="panel stack" style={{ padding: 16, gap: 12 }}>
          <div className="row gap8">
            <span className="grow">
              <strong>{t("sprints.progress_tab")}</strong>
              <div className="muted small" style={{ marginTop: 4 }}>
                {t("sprints.progress_hint")}
              </div>
            </span>
            <span className="pct">{s.completion_pct}%</span>
          </div>
          {s.task_total > 0 ? (
            <>
              <ProgressLine done={s.task_done} total={s.task_total} thick />
              <div className="muted small">{t("sprints.progress", { approved: s.task_done, total: s.task_total })}</div>
            </>
          ) : (
            <Empty title={t("sprints.progress_empty")} />
          )}
        </div>
      )}

      {tab === "members" && (
        <div className="stack" style={{ gap: 8 }}>
          {manage && (
            <div className="row end">
              <button type="button" className="btn primary" onClick={() => setAddMemberOpen(true)}>
                <UserPlus size={14} /> {t("sprints.add_member")}
              </button>
            </div>
          )}
          {!data.members?.length && <Empty title={t("sprints.no_members")} />}
          {data.members?.map((m: any) => (
            <div key={m.id} className="panel row gap8" style={{ padding: 12, alignItems: "center" }}>
              <span className="grow">
                {m.display_name}
                {m.department_name ? ` — ${m.department_name}` : ""}
              </span>
              {m.is_admin && <Chip tone="lime">{t("sprints.sprint_admin")}</Chip>}
              {manage && !m.is_admin && (
                <button type="button" className="btn" disabled={busy} onClick={() => removeMember(m.id)}>
                  {t("sprints.remove_member")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "details" && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="panel" style={{ padding: 14 }}>
            <strong className="small">{t("sprints.description")}</strong>
            <p className="muted small" style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>
              {s.description?.trim() || t("sprints.no_description")}
            </p>
          </div>
          <div className="panel" style={{ padding: 14 }}>
            <strong className="small">{t("sprints.planning_notes")}</strong>
            <p className="muted small" style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>
              {s.planning_notes?.trim() || t("sprints.no_planning_notes")}
            </p>
          </div>
          <div className="panel" style={{ padding: 14 }}>
            <div className="stack" style={{ gap: 6 }}>
              <div className="row gap8">
                <span className="muted small grow">{t("sprints.status_label")}</span>
                <Chip tone={s.status === "current" ? "lime" : s.status === "planning" ? "blue" : "gray"}>
                  {t(`sprints.status.${s.status}`)}
                </Chip>
              </div>
              <div className="row gap8">
                <span className="muted small grow">{t("sprints.starts")}</span>
                <span className="small">{s.starts_on ? fmtDate(s.starts_on) : "–"}</span>
              </div>
              <div className="row gap8">
                <span className="muted small grow">{t("sprints.ends")}</span>
                <span className="small">{s.ends_on ? fmtDate(s.ends_on) : "–"}</span>
              </div>
              {s.managing_department_name && (
                <div className="row gap8">
                  <span className="muted small grow">{t("sprints.managing_department")}</span>
                  <span className="small">{s.managing_department_name}</span>
                </div>
              )}
            </div>
          </div>
          {manage && (
            <div className="row end">
              <button type="button" className="btn" onClick={() => setEditOpen(true)}>
                {t("sprints.edit")}
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "requests" && data.can_manage && (
        <div className="stack" style={{ gap: 8 }}>
          {!requests?.items?.length && <Empty title={t("requests.none")} />}
          {requests?.items?.map((r: any) => (
            <div key={r.id} className="panel row gap8" style={{ padding: 12, alignItems: "center" }}>
              <div className="grow">
                <strong>{r.proposed_name}</strong>
                <div className="muted small">{r.status}</div>
              </div>
              {r.status === "pending" && (
                <>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await post(`/project-requests/${r.id}/review`, { action: "accept" }, newKey());
                        toast(t("requests.reviewed"), "success");
                        refreshRequests();
                        refresh();
                      } catch (err) {
                        error(err);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {t("requests.approve")}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await post(`/project-requests/${r.id}/review`, { action: "reject", note: "Rejected" }, newKey());
                        toast(t("requests.reviewed"), "success");
                        refreshRequests();
                      } catch (err) {
                        error(err);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {t("requests.reject")}
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title={t("sprints.edit")} subtitle={s.name} wide>
        <form onSubmit={save} className="sprint-edit-form">
          <Field label={t("sprints.name")} required>
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={160} />
          </Field>

          <div className="sprint-edit-props">
            <div className="sprint-edit-prop">
              <span className="sprint-edit-prop-label">
                <Hash size={14} aria-hidden />
                {t("sprint_props.id")}
              </span>
              <span className="sprint-edit-prop-value mono">
                {`${s.key_prefix || "SP"}-${String(s.position ?? 0).padStart(2, "0")}`}
              </span>
            </div>
            <div className="sprint-edit-prop">
              <span className="sprint-edit-prop-label">
                <Loader size={14} aria-hidden />
                {t("sprint_props.status")}
              </span>
              <span className="sprint-edit-prop-value">
                <select
                  className="sprint-edit-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as "planning" | "current" | "closed")}
                >
                  <option value="planning">{t("sprints.status.planning")}</option>
                  <option value="current">{t("sprints.status.current")}</option>
                  <option value="closed">{t("sprints.status.closed")}</option>
                </select>
              </span>
            </div>
            <div className="sprint-edit-prop sprint-edit-prop-target">
              <span className="sprint-edit-prop-label">
                <Crosshair size={14} aria-hidden />
                {t("sprint_props.target")}
              </span>
              <span className="sprint-edit-prop-value">
                <input
                  className="sprint-edit-target-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t("sprint_props.no_target")}
                  aria-label={t("sprint_props.target")}
                  maxLength={2000}
                />
              </span>
            </div>
            <div className="sprint-edit-prop sprint-edit-prop-dates">
              <span className="sprint-edit-prop-label">
                <CalendarDays size={14} aria-hidden />
                {t("sprint_props.dates")}
              </span>
              <span className="sprint-edit-prop-value sprint-edit-dates">
                <input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} required />
                <span className="sprint-date-arrow" aria-hidden>
                  →
                </span>
                <input
                  type="date"
                  value={endsOn}
                  onChange={(e) => setEndsOn(e.target.value)}
                  required
                  min={startsOn || undefined}
                />
              </span>
            </div>
            <div className="sprint-edit-prop">
              <span className="sprint-edit-prop-label">
                <ListTodo size={14} aria-hidden />
                {t("sprint_props.total_tasks")}
              </span>
              <span className="sprint-edit-prop-value muted">{s.task_total ?? 0}</span>
            </div>
            <div className="sprint-edit-prop">
              <span className="sprint-edit-prop-label">
                <TrendingUp size={14} aria-hidden />
                {t("sprint_props.completion")}
              </span>
              <span className="sprint-edit-prop-value sprint-prop-completion">
                <span className="sprint-completion-pct">{Number(s.completion_pct ?? 0).toFixed(2)}%</span>
                <span
                  className="sprint-completion-ring"
                  style={{
                    background: `conic-gradient(var(--lime-deep, #7ad62e) ${Number(s.completion_pct ?? 0)}%, var(--chip-gray-bg) 0)`,
                  }}
                  aria-hidden
                />
              </span>
            </div>
          </div>

          {startsOn && endsOn && endsOn < startsOn && (
            <p className="muted tiny" style={{ color: "var(--danger, #b42318)" }}>
              {t("sprints.ends_before_starts")}
            </p>
          )}
          {currentConflict ? (
            <div className="stack" style={{ gap: 8 }}>
              <p className="muted tiny" style={{ color: "var(--danger, #b42318)", margin: 0 }}>
                {t("sprints.one_current_exists", { name: currentConflict.name })}
              </p>
              <p className="muted tiny" style={{ margin: 0 }}>
                {t("sprints.one_current_choose_edit")}
              </p>
              <div className="sprint-type-actions">
                <button
                  type="button"
                  className="sprint-type-action planning"
                  onClick={() => setStatus("planning")}
                  aria-label={t("sprints.use_planning")}
                >
                  <span className="sprint-type-action-icon" aria-hidden>
                    <CalendarDays size={20} strokeWidth={2.25} />
                  </span>
                  {t("sprints.status.planning")}
                </button>
              </div>
            </div>
          ) : status === "current" ? (
            <p className="muted tiny">{t("sprints.one_current_only")}</p>
          ) : null}

          <Field label={t("sprints.planning_notes")}>
            <textarea rows={3} value={planningNotes} onChange={(e) => setPlanningNotes(e.target.value)} />
          </Field>

          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setEditOpen(false)}>
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="btn primary"
              disabled={busy || !name.trim() || !startsOn || !endsOn || endsOn < startsOn || !!currentConflict}
            >
              {t("common.save")}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={addMemberOpen} onClose={() => setAddMemberOpen(false)} title={t("sprints.add_member")} small>
        <form onSubmit={addMember} className="stack" style={{ gap: 12 }}>
          <Field label={t("sprints.pick_member")} required>
            <select value={memberId} onChange={(e) => setMemberId(e.target.value)} required>
              <option value="">{t("sprints.pick_member")}</option>
              {availableMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                  {m.email ? ` (${m.email})` : ""}
                </option>
              ))}
            </select>
          </Field>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setAddMemberOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !memberId}>
              {t("sprints.add_member")}
            </button>
          </div>
        </form>
      </Modal>

      <CloseSprintModal
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        sprintId={id}
        sprintName={s.name}
        onClosed={() => refresh()}
      />

      <NewProjectModal
        open={projectOpen}
        onClose={() => setProjectOpen(false)}
        sprintId={id}
        onCreated={() => refresh()}
      />
    </div>
  );
}


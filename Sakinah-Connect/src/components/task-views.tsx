"use client";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays, ChevronDown, Columns3, LayoutGrid, List, MoreHorizontal, Plus, Sparkles, Type, Users } from "lucide-react";
import { ApiError, invalidateAll, newKey, patch, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { STAGES, TASK_VIEWS, type Stage, type TaskView } from "@/lib/shared/constants";
import { fmtDate, isOverdueDate } from "@/lib/shared/format";
import { useSession, useToast } from "./providers";
import { openTask } from "./task-panel";
import { useRouter } from "next/navigation";
import {
  Avatar,
  Chip,
  Empty,
  ErrorState,
  Menu,
  PriorityChip,
  TaskProgress,
  SegmentedProgress,
  Spinner,
  StageChip,
  StageMenu,
} from "./ui";

type Task = {
  id: string;
  key: string;
  title: string;
  stage: Stage;
  priority: string;
  due_date: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_role?: string | null;
  assigned_by?: string | null;
  assigned_by_name?: string | null;
  assigned_by_role?: string | null;
  verify_failed?: boolean;
  project_id?: string;
  milestone_id?: string;
  project_name?: string;
  milestone_title?: string;
  sub_done: number;
  sub_total: number;
  version: number;
  overdue?: boolean;
  has_blocker?: boolean;
  comment_count?: number;
};

export type MilestoneGroup = {
  id: string;
  title: string;
  outcome?: string;
  target_date?: string | null;
  completed_at?: string | null;
  archived_at?: string | null;
  task_total: number;
  task_approved: number;
  stage_counts?: Partial<Record<Stage, number>> | null;
};

type ListResp = { items: Task[]; stage_counts: Record<string, number>; total: number };

export function ViewSelector({ value, onChange }: { value: TaskView; onChange: (v: TaskView) => void }) {
  const { t } = useT();
  const icons: Record<TaskView, typeof Columns3> = { kanban: Columns3, board: LayoutGrid, list: List, calendar: CalendarDays };
  return (
    <div className="view-sel" role="group" aria-label={t("view.label")}>
      {TASK_VIEWS.map((v) => {
        const Icon = icons[v];
        return (
          <button key={v} type="button" className={`view-btn${value === v ? " active" : ""}`} aria-pressed={value === v} onClick={() => onChange(v)} title={t(`view.${v}`)}>
            <Icon size={14} />
            <span className="only-desktop">{t(`view.${v}`)}</span>
          </button>
        );
      })}
    </div>
  );
}

async function changeStage(
  task: Task,
  to: Stage,
  toast: (m: string, k?: "error" | "success" | "info") => void,
  error: (e: unknown) => void,
  t: (k: string) => string,
  open?: () => void,
) {
  if (to === task.stage) return;
  try {
    await post(`/tasks/${task.id}/stage`, { to, expected_version: task.version }, newKey());
    invalidateAll();
  } catch (e) {
    const err = e as ApiError;
    if (err.code === "owner_only_stage" || err.code === "owner_only") toast(err.message || t("stage.owner_only"), "error");
    else if (err.code === "not_ready_for_review") {
      toast(t("task.ready_checklist_toast"), "info");
      open?.();
    } else error(e);
  }
}

function TaskCard({
  task,
  onOpen,
  onStage,
  showStage = true,
}: {
  task: Task;
  onOpen: () => void;
  onStage: (to: Stage) => void;
  showStage?: boolean;
}) {
  const { session } = useSession();
  const { t } = useT();
  const tz = session?.workspace.timezone ?? "Africa/Cairo";
  const overdue = task.overdue || isOverdueDate(task.due_date, task.stage, tz);
  return (
    <article className="task-card">
      <button type="button" className="task-card-open" onClick={onOpen}>
        <div className="task-card-top">
          <span className="mono muted tiny">{task.key}</span>
          <span className="grow" />
          <PriorityChip priority={task.priority} compact />
          {overdue && <span className="chip red">{t("task.overdue")}</span>}
          {task.has_blocker && <span className="chip amber">{t("task.blocked")}</span>}
        </div>
        <div className="task-card-title">{task.title}</div>
      </button>
      <div className="task-card-meta">
        {task.assignee_name ? <Avatar name={task.assignee_name} size={20} /> : <span className="muted tiny">{t("task.unassigned")}</span>}
        {task.due_date && <span className={`tiny ${overdue ? "chip red" : "muted"}`}>{fmtDate(task.due_date)}</span>}
        <span className="grow" />
        {showStage && <StageMenu stage={task.stage} role={session?.me.role ?? "employee"} onSelect={onStage} compact />}
      </div>
      {task.sub_total > 0 && (
        <div className="task-card-subs">
          <SegmentedProgress done={task.sub_done} total={task.sub_total} />
          <span className="muted tiny">
            {task.sub_done}/{task.sub_total}
          </span>
        </div>
      )}
    </article>
  );
}

export function KanbanBoard({
  items,
  onStage,
  emptyAction,
}: {
  items: Task[];
  onStage: (task: Task, to: Stage) => void;
  emptyAction?: ReactNode;
}) {
  const { t } = useT();
  const router = useRouter();
  const by = useMemo(() => {
    const m: Record<string, Task[]> = Object.fromEntries(STAGES.map((s) => [s, []]));
    for (const it of items) m[it.stage]?.push(it);
    return m;
  }, [items]);

  if (!items.length) {
    return (
      <Empty
        title={t("view.no_tasks")}
        hint={t("view.no_tasks_hint")}
        action={emptyAction}
      />
    );
  }

  return (
    <div className="kanban">
      {STAGES.map((s) => (
        <div key={s} className={`kanban-col stage-${s}`}>
          <div className="kanban-col-head">
            <StageChip stage={s} />
            <span className="kanban-count">{by[s].length}</span>
          </div>
          <div className={`kanban-col-body${by[s].length ? "" : " is-empty"}`}>
            {by[s].map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                onOpen={() => openTask(router, task.key)}
                onStage={(to) => onStage(task, to)}
                showStage={false}
              />
            ))}
            {!by[s].length && <div className="kanban-col-placeholder">{t("view.empty_col")}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function BoardGrid({
  items,
  onStage,
  emptyAction,
}: {
  items: Task[];
  onStage: (task: Task, to: Stage) => void;
  emptyAction?: ReactNode;
}) {
  const router = useRouter();
  const { t } = useT();
  if (!items.length) {
    return <Empty title={t("view.no_tasks")} hint={t("view.no_tasks_hint")} action={emptyAction} />;
  }
  return (
    <div className="board-grid">
      {items.map((task) => (
        <TaskCard key={task.id} task={task} onOpen={() => openTask(router, task.key)} onStage={(to) => onStage(task, to)} />
      ))}
    </div>
  );
}

type AssigneeOpt = { id: string; display_name: string; role?: string | null };

function roleLabel(t: (k: string) => string, role?: string | null) {
  if (!role) return "";
  const key = `role.${role}`;
  const mapped = t(key);
  return mapped && mapped !== key ? mapped : role;
}

export function TaskTable({
  items,
  onStage,
  onPatched,
  assignees = [],
  emptyAction,
  emptyTitle,
  emptyHint,
  onQuickCreate,
  canQuickCreate = false,
  showHeader = true,
}: {
  items: Task[];
  onStage: (task: Task, to: Stage) => void;
  onPatched?: () => void;
  assignees?: AssigneeOpt[];
  emptyAction?: ReactNode;
  emptyTitle?: string;
  emptyHint?: string;
  onQuickCreate?: (title: string) => Promise<void>;
  canQuickCreate?: boolean;
  showHeader?: boolean;
}) {
  const { t } = useT();
  const { session } = useSession();
  const { error } = useToast();
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [creating, setCreating] = useState(false);

  const patchField = async (task: Task, body: Record<string, unknown>) => {
    try {
      await patch(`/tasks/${task.id}`, { expected_version: task.version, ...body });
      invalidateAll();
      onPatched?.();
    } catch (e) {
      error(e);
    }
  };

  const submitQuick = async (e?: FormEvent) => {
    e?.preventDefault();
    const title = draft.trim();
    if (!title || !onQuickCreate || creating) return;
    setCreating(true);
    try {
      await onQuickCreate(title);
      setDraft("");
    } catch (err) {
      error(err);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className={`task-db${showHeader ? "" : " task-db-nested"}`}>
      <div className="task-db-scroll">
        <table className="task-db-table">
          {showHeader && (
            <thead>
              <tr>
                <th className="task-db-col-name">
                  <span className="task-db-th">
                    <Type size={13} aria-hidden />
                    {t("task.title")}
                  </span>
                </th>
                <th className="task-db-col-assignee">
                  <span className="task-db-th">
                    <Users size={13} aria-hidden />
                    {t("task.assignee")}
                  </span>
                </th>
                <th className="task-db-col-assigned-by">
                  <span className="task-db-th">
                    <Users size={13} aria-hidden />
                    {t("task.assigned_by")}
                  </span>
                </th>
                <th className="task-db-col-status">
                  <span className="task-db-th">
                    <Sparkles size={13} aria-hidden />
                    {t("task.stage")}
                  </span>
                </th>
                <th className="task-db-col-due">
                  <span className="task-db-th">
                    <CalendarDays size={13} aria-hidden />
                    {t("task.due")}
                  </span>
                </th>
              </tr>
            </thead>
          )}
          <tbody>
            {items.map((task) => {
              const overdue = task.overdue || isOverdueDate(task.due_date, task.stage, session?.workspace.timezone ?? "Africa/Cairo");
              return (
                <tr key={task.id} className="task-db-row">
                  <td className="task-db-col-name">
                    <button type="button" className="task-db-name" onClick={() => openTask(router, task.key)}>
                      <span className="task-db-doc" aria-hidden />
                      <span className="task-db-title ellipsis">{task.title}</span>
                      <span className="mono muted tiny task-db-key">{task.key}</span>
                    </button>
                  </td>
                  <td className="task-db-col-assignee" onClick={(e) => e.stopPropagation()}>
                    <div className="task-db-person-stack">
                      <label className="task-db-cell-control">
                        {task.assignee_name ? <Avatar name={task.assignee_name} size={20} /> : null}
                        <select
                          className="task-db-select"
                          value={task.assignee_id ?? ""}
                          aria-label={t("task.assignee")}
                          onChange={(e) => patchField(task, { assignee_id: e.target.value || null })}
                        >
                          <option value="">{t("task.unassigned")}</option>
                          {assignees.map((m) => (
                            <option key={m.id} value={m.id} title={m.role ? roleLabel(t, m.role) : undefined}>
                              {m.display_name}
                            </option>
                          ))}
                          {task.assignee_id && task.assignee_name && !assignees.some((m) => m.id === task.assignee_id) && (
                            <option value={task.assignee_id}>{task.assignee_name}</option>
                          )}
                        </select>
                      </label>
                      {task.assignee_name && task.assignee_role ? (
                        <span className="muted tiny task-db-role">{roleLabel(t, task.assignee_role)}</span>
                      ) : null}
                    </div>
                  </td>
                  <td className="task-db-col-assigned-by">
                    <div className="task-db-assigned-by-cell">
                      {task.assigned_by_name ? (
                        <div className="task-db-person-stack">
                          <span className="task-db-person">
                            <Avatar name={task.assigned_by_name} size={20} />
                            <span className="ellipsis">{task.assigned_by_name}</span>
                          </span>
                          {task.assigned_by_role ? (
                            <span className="muted tiny task-db-role">{roleLabel(t, task.assigned_by_role)}</span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="muted tiny">—</span>
                      )}
                      {task.verify_failed ? (
                        <Chip tone="red" title={t("task.verify_failed_hint")}>
                          {t("check.failed")}
                        </Chip>
                      ) : null}
                    </div>
                  </td>
                  <td className="task-db-col-status" onClick={(e) => e.stopPropagation()}>
                    <StageMenu stage={task.stage} role={session?.me.role ?? "employee"} onSelect={(to) => onStage(task, to)} />
                  </td>
                  <td className="task-db-col-due" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="date"
                      className={`task-db-date${overdue ? " is-overdue" : ""}`}
                      value={task.due_date ? String(task.due_date).slice(0, 10) : ""}
                      aria-label={t("task.due")}
                      onChange={(e) => patchField(task, { due_date: e.target.value || null })}
                    />
                  </td>
                </tr>
              );
            })}
            {!items.length && (
              <tr className="task-db-empty-row">
                <td colSpan={5}>
                  <Empty title={emptyTitle ?? t("view.no_tasks")} hint={emptyHint ?? t("view.no_tasks_hint")} action={emptyAction} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {canQuickCreate && onQuickCreate && (
        <form className="task-db-new" onSubmit={submitQuick}>
          <Plus size={14} aria-hidden />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("task.quick_add")}
            disabled={creating}
            aria-label={t("task.quick_add")}
          />
          {creating ? <Spinner size={14} /> : null}
        </form>
      )}
    </div>
  );
}

export function ListView({
  items,
  onStage,
  groupBy = "stage",
  emptyAction,
  emptyTitle,
  emptyHint,
  onPatched,
  assignees,
  onQuickCreate,
  canQuickCreate,
}: {
  items: Task[];
  onStage: (task: Task, to: Stage) => void;
  groupBy?: "stage" | "none";
  emptyAction?: ReactNode;
  emptyTitle?: string;
  emptyHint?: string;
  onPatched?: () => void;
  assignees?: AssigneeOpt[];
  onQuickCreate?: (title: string) => Promise<void>;
  canQuickCreate?: boolean;
}) {
  const { t } = useT();

  if (groupBy === "none") {
    return (
      <TaskTable
        items={items}
        onStage={onStage}
        onPatched={onPatched}
        assignees={assignees}
        emptyAction={emptyAction}
        emptyTitle={emptyTitle}
        emptyHint={emptyHint}
        onQuickCreate={onQuickCreate}
        canQuickCreate={canQuickCreate}
      />
    );
  }

  const groups = STAGES.map((s) => ({ key: s, label: t(`stage.${s}`), items: items.filter((i) => i.stage === s) })).filter(
    (g) => g.items.length,
  );

  if (!items.length) {
    return (
      <TaskTable
        items={[]}
        onStage={onStage}
        onPatched={onPatched}
        assignees={assignees}
        emptyAction={emptyAction}
        emptyTitle={emptyTitle}
        emptyHint={emptyHint}
        onQuickCreate={onQuickCreate}
        canQuickCreate={canQuickCreate}
      />
    );
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      {groups.map((g) => (
        <div key={g.key} className="stack" style={{ gap: 6 }}>
          <div className="task-db-group-label">{g.label}</div>
          <TaskTable items={g.items} onStage={onStage} onPatched={onPatched} assignees={assignees} />
        </div>
      ))}
      {canQuickCreate && onQuickCreate && (
        <TaskTable items={[]} onStage={onStage} onQuickCreate={onQuickCreate} canQuickCreate assignees={assignees} />
      )}
    </div>
  );
}

export function CalendarView({ items }: { items: Task[] }) {
  const { t } = useT();
  const router = useRouter();
  const withDue = items.filter((i) => i.due_date).sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1));
  const undated = items.filter((i) => !i.due_date);
  const byDate = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const it of withDue) {
      const arr = m.get(it.due_date!) ?? [];
      arr.push(it);
      m.set(it.due_date!, arr);
    }
    return [...m.entries()];
  }, [withDue]);

  if (!items.length) return <Empty title={t("view.no_tasks")} />;

  return (
    <div className="stack" style={{ gap: 16 }}>
      {byDate.map(([date, tasks]) => (
        <div key={date} className="panel">
          <div className="table-head">{fmtDate(date)}</div>
          {tasks.map((task) => (
            <button key={task.id} type="button" className="task-row" style={{ width: "100%", textAlign: "start" }} onClick={() => openTask(router, task.key)}>
              <span className="mono muted">{task.key}</span>
              <span className="grow ellipsis">{task.title}</span>
              <StageChip stage={task.stage} />
            </button>
          ))}
        </div>
      ))}
      {!!undated.length && (
        <div className="panel">
          <div className="table-head">{t("view.no_due")}</div>
          {undated.map((task) => (
            <button key={task.id} type="button" className="task-row" style={{ width: "100%", textAlign: "start" }} onClick={() => openTask(router, task.key)}>
              <span className="mono muted">{task.key}</span>
              <span className="grow ellipsis">{task.title}</span>
              <StageChip stage={task.stage} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TaskViews({
  query,
  showSelector = true,
  defaultView,
  listGroupBy,
  emptyAction,
  emptyTitle,
  emptyHint,
  assignees,
  onQuickCreate,
  canQuickCreate,
  views,
  onRefresh,
}: {
  query: string;
  showSelector?: boolean;
  defaultView?: TaskView;
  listGroupBy?: "stage" | "none";
  emptyAction?: ReactNode;
  emptyTitle?: string;
  emptyHint?: string;
  assignees?: AssigneeOpt[];
  onQuickCreate?: (title: string) => Promise<void>;
  canQuickCreate?: boolean;
  views?: TaskView[];
  onRefresh?: () => void;
}) {
  const { t } = useT();
  const { session, refresh: refreshSession } = useSession();
  const { toast, error } = useToast();
  const router = useRouter();
  const pref = (session?.me.preferences?.preferred_view as TaskView | undefined) || "kanban";
  const allowed = views?.length ? views : (TASK_VIEWS as readonly TaskView[]);
  const initial = defaultView && allowed.includes(defaultView) ? defaultView : allowed.includes(pref) ? pref : allowed[0];
  const [view, setView] = useState<TaskView>(initial);
  const path = `/tasks?${query}`;
  const { data, error: err, loading, refresh } = useApi<ListResp>(path);
  const allowedKey = allowed.join(",");

  useEffect(() => {
    if (!allowed.includes(view)) setView(allowed[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedKey, view]);

  const setPreferred = async (v: TaskView) => {
    setView(v);
    try {
      await patch("/me/preferences", { preferred_view: v });
      refreshSession();
    } catch {
      /* local switch still applies */
    }
  };

  const onStage = async (task: Task, to: Stage) => {
    await changeStage(task, to, toast, error, t, () => openTask(router, task.key));
    refresh();
    onRefresh?.();
  };

  const icons: Record<TaskView, typeof Columns3> = { kanban: Columns3, board: LayoutGrid, list: List, calendar: CalendarDays };

  return (
    <div className="task-views">
      {showSelector && (
        <div className="view-toolbar">
          <div className="view-sel" role="group" aria-label={t("view.label")}>
            {allowed.map((v) => {
              const Icon = icons[v];
              return (
                <button
                  key={v}
                  type="button"
                  className={`view-btn${view === v ? " active" : ""}`}
                  aria-pressed={view === v}
                  onClick={() => setPreferred(v)}
                  title={t(`view.${v}`)}
                >
                  <Icon size={14} />
                  <span className="only-desktop">{t(`view.${v === "list" ? "table" : v}`)}</span>
                </button>
              );
            })}
          </div>
          {data && <span className="muted small view-count">{t("view.count", { n: data.total })}</span>}
        </div>
      )}
      {loading && !data && (
        <div className="center-fill">
          <Spinner size={20} />
        </div>
      )}
      {err && <ErrorState message={err.message} onRetry={refresh} />}
      {data && view === "kanban" && <KanbanBoard items={data.items} onStage={onStage} emptyAction={emptyAction} />}
      {data && view === "board" && <BoardGrid items={data.items} onStage={onStage} emptyAction={emptyAction} />}
      {data && view === "list" && (
        <ListView
          items={data.items}
          onStage={onStage}
          groupBy={listGroupBy}
          emptyAction={emptyAction}
          emptyTitle={emptyTitle}
          emptyHint={emptyHint}
          assignees={assignees}
          onPatched={() => {
            refresh();
            onRefresh?.();
          }}
          onQuickCreate={
            onQuickCreate
              ? async (title) => {
                  await onQuickCreate(title);
                  refresh();
                  onRefresh?.();
                }
              : undefined
          }
          canQuickCreate={canQuickCreate}
        />
      )}
      {data && view === "calendar" && <CalendarView items={data.items} />}
    </div>
  );
}

/** Project work: each milestone is a collapsible header; tasks nest underneath in the shared table design. */
export function MilestoneWorkBoard({
  projectId,
  milestones,
  assignees = [],
  onRefresh,
  onNewTask,
  onNewMilestone,
  onEditMilestone,
  onReadMilestone,
  onArchiveMilestone,
  onDeleteMilestone,
  busy = false,
}: {
  projectId: string;
  milestones: MilestoneGroup[];
  assignees?: AssigneeOpt[];
  onRefresh?: () => void;
  onNewTask?: (milestoneId: string) => void;
  onNewMilestone?: () => void;
  onEditMilestone?: (m: MilestoneGroup) => void;
  onReadMilestone?: (m: MilestoneGroup) => void;
  onArchiveMilestone?: (m: MilestoneGroup, archive: boolean) => void;
  onDeleteMilestone?: (m: MilestoneGroup) => void;
  busy?: boolean;
}) {
  const { t } = useT();
  const { toast, error } = useToast();
  const router = useRouter();
  const path = `/tasks?project_id=${encodeURIComponent(projectId)}&limit=200`;
  const { data, error: err, loading, refresh } = useApi<ListResp>(path);
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(milestones.filter((m) => !m.archived_at).map((m) => [m.id, true])),
  );

  useEffect(() => {
    setOpen((prev) => {
      const next = { ...prev };
      for (const m of milestones) {
        if (next[m.id] === undefined) next[m.id] = !m.archived_at;
      }
      return next;
    });
  }, [milestones]);

  const byMilestone = useMemo(() => {
    const map: Record<string, Task[]> = {};
    for (const m of milestones) map[m.id] = [];
    for (const task of data?.items ?? []) {
      const mid = task.milestone_id;
      if (mid && map[mid]) map[mid].push(task);
      else if (mid) map[mid] = [task];
    }
    return map;
  }, [data?.items, milestones]);

  const onStage = async (task: Task, to: Stage) => {
    await changeStage(task, to, toast, error, t, () => openTask(router, task.key));
    refresh();
    onRefresh?.();
  };

  const quickCreate = async (milestoneId: string, title: string) => {
    await post(
      "/tasks",
      {
        project_id: projectId,
        milestone_id: milestoneId,
        title,
      },
      newKey(),
    );
    toast(t("task.created_quick"), "success");
    refresh();
    onRefresh?.();
  };

  if (!milestones.length) {
    return (
      <Empty
        title={t("milestones.empty")}
        hint={t("milestones.empty_hint")}
        action={
          <button type="button" className="btn primary" onClick={() => onNewMilestone?.()}>
            {t("milestones.new")}
          </button>
        }
      />
    );
  }

  return (
    <div className="ms-work">
      {loading && !data && (
        <div className="center-fill">
          <Spinner size={20} />
        </div>
      )}
      {err && <ErrorState message={err.message} onRetry={refresh} />}
      {milestones.map((m) => {
        const expanded = !!open[m.id];
        const tasks = byMilestone[m.id] ?? [];
        const liveCounts = STAGES.reduce(
          (acc, s) => {
            acc[s] = tasks.filter((x) => x.stage === s).length;
            return acc;
          },
          {} as Record<Stage, number>,
        );
        const counts = tasks.length ? liveCounts : m.stage_counts;
        return (
          <section key={m.id} className={`ms-group${m.archived_at ? " is-archived" : ""}`}>
            <div className="ms-group-head">
              <button
                type="button"
                className="ms-group-toggle"
                aria-expanded={expanded}
                onClick={() => setOpen((s) => ({ ...s, [m.id]: !expanded }))}
              >
                <ChevronDown size={16} className={`ms-chevron${expanded ? " open" : ""}`} aria-hidden />
                <span className="ms-group-title ellipsis">{m.title}</span>
                {m.archived_at && <Chip tone="gray">{t("milestones.archived_label")}</Chip>}
                {m.completed_at && !m.archived_at && <Chip tone="lime">{t("projects.status.completed")}</Chip>}
                <span className="muted tiny ms-group-count">{t("view.count", { n: tasks.length })}</span>
              </button>
              <div className="ms-group-meta">
                {m.target_date && <span className="muted tiny">{fmtDate(m.target_date)}</span>}
                {(m.task_total > 0 || tasks.length > 0) && (
                  <div className="ms-group-progress">
                    <TaskProgress
                      done={counts ? (counts.successfully_done ?? m.task_approved) : m.task_approved}
                      total={tasks.length || m.task_total}
                      counts={counts}
                      compact
                    />
                  </div>
                )}
                {!m.archived_at && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => onNewTask?.(m.id)}
                    title={t("task.new")}
                  >
                    <Plus size={14} />
                    <span className="only-desktop">{t("task.new")}</span>
                  </button>
                )}
                <Menu
                  label={t("milestones.actions")}
                  trigger={
                    <span className="btn" aria-hidden>
                      <MoreHorizontal size={16} />
                    </span>
                  }
                  items={[
                    { key: "read", label: t("milestones.read"), onSelect: () => onReadMilestone?.(m) },
                    ...(!m.archived_at
                      ? ([
                          { key: "edit", label: t("milestones.edit"), onSelect: () => onEditMilestone?.(m), disabled: busy },
                          {
                            key: "archive",
                            label: t("milestones.archive"),
                            onSelect: () => onArchiveMilestone?.(m, true),
                            disabled: busy,
                          },
                        ] as const)
                      : ([
                          {
                            key: "unarchive",
                            label: t("milestones.unarchive"),
                            onSelect: () => onArchiveMilestone?.(m, false),
                            disabled: busy,
                          },
                        ] as const)),
                    {
                      key: "delete",
                      label: t("milestones.delete"),
                      onSelect: () => onDeleteMilestone?.(m),
                      danger: true,
                      disabled: busy,
                    },
                  ]}
                />
              </div>
            </div>
            {m.outcome ? <p className="ms-group-outcome muted small">{m.outcome}</p> : null}
            {expanded && (
              <div className="ms-group-body">
                <TaskTable
                  items={tasks}
                  showHeader={tasks.length > 0}
                  onStage={onStage}
                  onPatched={() => {
                    refresh();
                    onRefresh?.();
                  }}
                  assignees={assignees}
                  canQuickCreate={!m.archived_at}
                  onQuickCreate={!m.archived_at ? (title) => quickCreate(m.id, title) : undefined}
                  emptyAction={
                    !m.archived_at ? (
                      <button type="button" className="btn primary" onClick={() => onNewTask?.(m.id)}>
                        {t("task.new")}
                      </button>
                    ) : undefined
                  }
                />
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

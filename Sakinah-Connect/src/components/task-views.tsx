"use client";
import { useMemo, useState } from "react";
import { CalendarDays, Columns3, LayoutGrid, List } from "lucide-react";
import { ApiError, invalidateAll, newKey, patch, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { STAGES, TASK_VIEWS, type Stage, type TaskView } from "@/lib/shared/constants";
import { fmtDate, isOverdueDate } from "@/lib/shared/format";
import { useSession, useToast } from "./providers";
import { openTask } from "./task-panel";
import { useRouter } from "next/navigation";
import {
  Avatar,
  Empty,
  ErrorState,
  PriorityChip,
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
  project_name?: string;
  milestone_title?: string;
  sub_done: number;
  sub_total: number;
  version: number;
  overdue?: boolean;
  has_blocker?: boolean;
  comment_count?: number;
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

async function changeStage(task: Task, to: Stage, toast: (m: string, k?: "error" | "success" | "info") => void, error: (e: unknown) => void, t: (k: string) => string) {
  if (to === task.stage) return;
  try {
    await post(`/tasks/${task.id}/stage`, { to, expected_version: task.version }, newKey());
    invalidateAll();
  } catch (e) {
    const err = e as ApiError;
    if (err.code === "owner_only_stage" || err.code === "owner_only") toast(err.message || t("stage.owner_only"), "error");
    else error(e);
  }
}

function TaskCard({ task, onOpen, onStage }: { task: Task; onOpen: () => void; onStage: (to: Stage) => void }) {
  const { session } = useSession();
  const { t } = useT();
  const tz = session?.workspace.timezone ?? "Africa/Cairo";
  const overdue = task.overdue || isOverdueDate(task.due_date, task.stage, tz);
  return (
    <button type="button" className="task-card" onClick={onOpen}>
      <div className="row gap8" style={{ marginBottom: 6 }}>
        <PriorityChip priority={task.priority} />
        {overdue && <span className="chip red">{t("task.overdue")}</span>}
        {task.has_blocker && <span className="chip amber">{t("task.blocked")}</span>}
        <span className="grow" />
        <span className="mono muted tiny" onClick={(e) => e.stopPropagation()}>
          {task.key}
        </span>
      </div>
      <div className="small strong" style={{ textAlign: "start", marginBottom: 4, fontSize: 13 }}>
        {task.title}
      </div>
      <div className="row gap8" style={{ marginTop: 8 }}>
        {task.assignee_name && <Avatar name={task.assignee_name} size={22} />}
        {task.due_date && <span className={`tiny ${overdue ? "chip red" : "muted"}`}>{fmtDate(task.due_date)}</span>}
        <span className="grow" />
        <span onClick={(e) => e.stopPropagation()}>
          <StageMenu stage={task.stage} role={session?.me.role ?? "employee"} onSelect={onStage} compact />
        </span>
      </div>
      {task.sub_total > 0 && (
        <div style={{ marginTop: 8 }}>
          <SegmentedProgress done={task.sub_done} total={task.sub_total} />
          <div className="muted tiny" style={{ marginTop: 4, textAlign: "start" }}>
            {task.sub_done}/{task.sub_total}
          </div>
        </div>
      )}
      {task.sub_total === 0 && (
        <div className="muted tiny" style={{ marginTop: 8, textAlign: "start" }}>
          {t("progress.no_subtasks")}
        </div>
      )}
    </button>
  );
}

export function KanbanBoard({ items, onStage }: { items: Task[]; onStage: (task: Task, to: Stage) => void }) {
  const { t } = useT();
  const router = useRouter();
  const by = useMemo(() => {
    const m: Record<string, Task[]> = Object.fromEntries(STAGES.map((s) => [s, []]));
    for (const it of items) m[it.stage]?.push(it);
    return m;
  }, [items]);
  return (
    <div className="kanban">
      {STAGES.map((s) => (
        <div key={s} className="list-group">
          <div className="kanban-col-head">
            <StageChip stage={s} />
            <span className="nav-badge" style={{ background: "#eef0f2", color: "var(--muted)" }}>
              {by[s].length}
            </span>
          </div>
          <div className="kanban-col-body">
            {by[s].map((task) => (
              <TaskCard key={task.id} task={task} onOpen={() => openTask(router, task.key)} onStage={(to) => onStage(task, to)} />
            ))}
            {!by[s].length && <div className="muted tiny center" style={{ padding: 16 }}>{t("view.empty_col")}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function BoardGrid({ items, onStage }: { items: Task[]; onStage: (task: Task, to: Stage) => void }) {
  const router = useRouter();
  const { t } = useT();
  if (!items.length) return <Empty title={t("view.no_tasks")} />;
  return (
    <div className="board-grid">
      {items.map((task) => (
        <TaskCard key={task.id} task={task} onOpen={() => openTask(router, task.key)} onStage={(to) => onStage(task, to)} />
      ))}
    </div>
  );
}

export function ListView({ items, onStage, groupBy = "stage" }: { items: Task[]; onStage: (task: Task, to: Stage) => void; groupBy?: "stage" | "none" }) {
  const { t } = useT();
  const { session } = useSession();
  const router = useRouter();
  const groups = useMemo(() => {
    if (groupBy === "none") return [{ key: "all", label: t("my_work.all"), items }];
    return STAGES.map((s) => ({ key: s, label: t(`stage.${s}`), items: items.filter((i) => i.stage === s) })).filter((g) => g.items.length);
  }, [items, groupBy, t]);

  if (!items.length) return <Empty title={t("view.no_tasks")} />;

  return (
    <div className="stack" style={{ gap: 16 }}>
      {groups.map((g) => (
        <div key={g.key} className="panel">
          <div className="table-head">{g.label}</div>
          {g.items.map((task) => (
            <div key={task.id} className="task-row" role="button" tabIndex={0} onClick={() => openTask(router, task.key)} onKeyDown={(e) => e.key === "Enter" && openTask(router, task.key)}>
              <span className="mono muted">{task.key}</span>
              <span className="grow ellipsis">{task.title}</span>
              {task.project_name && <span className="muted tiny only-desktop">{task.project_name}</span>}
              <PriorityChip priority={task.priority} />
              <span onClick={(e) => e.stopPropagation()}>
                <StageMenu stage={task.stage} role={session?.me.role ?? "employee"} onSelect={(to) => onStage(task, to)} />
              </span>
              {task.assignee_name ? <Avatar name={task.assignee_name} size={22} /> : <span className="muted tiny">–</span>}
              <span className={`tiny ${task.overdue ? "chip red" : "muted"}`}>{task.due_date ? fmtDate(task.due_date) : "–"}</span>
            </div>
          ))}
        </div>
      ))}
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
}: {
  query: string;
  showSelector?: boolean;
  defaultView?: TaskView;
  listGroupBy?: "stage" | "none";
}) {
  const { t } = useT();
  const { session, refresh: refreshSession } = useSession();
  const { toast, error } = useToast();
  const pref = (session?.me.preferences?.preferred_view as TaskView | undefined) || "kanban";
  const [view, setView] = useState<TaskView>(defaultView ?? pref);
  const path = `/tasks?${query}`;
  const { data, error: err, loading, refresh } = useApi<ListResp>(path);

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
    await changeStage(task, to, toast, error, t);
    refresh();
  };

  return (
    <div className="stack" style={{ gap: 12 }}>
      {showSelector && (
        <div className="row gap8">
          <ViewSelector value={view} onChange={setPreferred} />
          <span className="grow" />
          {data && (
            <span className="muted small">
              {t("view.count", { n: data.total })}
            </span>
          )}
        </div>
      )}
      {loading && !data && (
        <div className="center-fill">
          <Spinner size={20} />
        </div>
      )}
      {err && <ErrorState message={err.message} onRetry={refresh} />}
      {data && view === "kanban" && <KanbanBoard items={data.items} onStage={onStage} />}
      {data && view === "board" && <BoardGrid items={data.items} onStage={onStage} />}
      {data && view === "list" && <ListView items={data.items} onStage={onStage} groupBy={listGroupBy} />}
      {data && view === "calendar" && <CalendarView items={data.items} />}
    </div>
  );
}

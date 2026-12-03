"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDashed,
  Columns3,
  Crosshair,
  Eye,
  EyeOff,
  GripVertical,
  Hash,
  Hourglass,
  LayoutGrid,
  List,
  ListFilter,
  ListTodo,
  ListTree,
  MoreHorizontal,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Target,
  Timer,
  Type,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ApiError, invalidateAll, newKey, patch, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { BOARD_STAGES, PRIORITIES, STAGES, TASK_VIEWS, type Priority, type Stage, type TaskView } from "@/lib/shared/constants";
import { fmtDate, isOverdueDate } from "@/lib/shared/format";
import { useSession, useToast } from "./providers";
import { openTask } from "./task-panel";
import Link from "next/link";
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

/** Notion-style layouts for Tasks (subset of Notion database layouts). */
export const NOTION_LAYOUTS = ["table", "board", "list", "gallery"] as const;
export type NotionLayout = (typeof NOTION_LAYOUTS)[number];

type SortField =
  | "title"
  | "assignee"
  | "due"
  | "estimate"
  | "parent"
  | "priority"
  | "project"
  | "sprint"
  | "status"
  | "subtasks"
  | "key";
type SortDir = "asc" | "desc";
type BoardBucket = "todo" | "in_progress" | "complete";

const SORT_OPTIONS: { field: SortField; labelKey: string; icon: LucideIcon; defaultDir: SortDir }[] = [
  { field: "title", labelKey: "view.sort_title", icon: Type, defaultDir: "asc" },
  { field: "assignee", labelKey: "view.sort_assignee", icon: Users, defaultDir: "asc" },
  { field: "due", labelKey: "view.sort_due", icon: CalendarDays, defaultDir: "asc" },
  { field: "estimate", labelKey: "view.sort_estimate", icon: Hourglass, defaultDir: "desc" },
  { field: "parent", labelKey: "view.sort_parent", icon: ArrowUpRight, defaultDir: "asc" },
  { field: "priority", labelKey: "view.sort_priority", icon: Crosshair, defaultDir: "desc" },
  { field: "project", labelKey: "view.sort_project", icon: Target, defaultDir: "asc" },
  { field: "sprint", labelKey: "view.sort_sprint", icon: Timer, defaultDir: "asc" },
  { field: "status", labelKey: "view.sort_status", icon: CircleDashed, defaultDir: "asc" },
  { field: "subtasks", labelKey: "view.sort_subtasks", icon: ListTree, defaultDir: "desc" },
  { field: "key", labelKey: "view.sort_key", icon: Hash, defaultDir: "asc" },
];

const BOARD_BUCKET_STAGES: Record<BoardBucket, Stage[]> = {
  todo: ["todo"],
  in_progress: ["in_progress"],
  complete: ["completed"],
};

function boardBucketFor(stage: Stage): BoardBucket {
  if (BOARD_BUCKET_STAGES.complete.includes(stage)) return "complete";
  if (BOARD_BUCKET_STAGES.in_progress.includes(stage)) return "in_progress";
  return "todo";
}

const BOARD_BUCKET_ORDER: BoardBucket[] = ["todo", "in_progress", "complete"];

type Task = {
  id: string;
  key: string;
  title: string;
  stage: Stage;
  priority: string | number;
  due_date: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_role?: string | null;
  assigned_by?: string | null;
  assigned_by_name?: string | null;
  assigned_by_role?: string | null;
  collaborators?: { id: string; display_name: string }[];
  verify_failed?: boolean;
  project_id?: string;
  milestone_id?: string;
  project_name?: string | null;
  sprint_name?: string | null;
  milestone_title?: string;
  estimate_minutes?: number | null;
  parent_task_id?: string | null;
  parent_task_title?: string | null;
  parent_task_key?: string | null;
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
    if (err.code === "owner_only" || err.code === "assignee_only_status") toast(err.message || t("stage.owner_only"), "error");
    else error(e);
  }
}

function BoardUrgency({ priority, label }: { priority: string | number; label: string }) {
  const n = typeof priority === "number" ? priority : Number(priority) || 3;
  const level = n >= 5 ? 5 : n <= 1 ? 1 : 3;
  const dots = level === 5 ? 3 : level === 3 ? 2 : 1;
  const tone = level === 5 ? "high" : level === 3 ? "medium" : "low";
  return (
    <span className={`board-urgency tone-${tone}`} title={label} aria-label={label}>
      {Array.from({ length: dots }, (_, i) => (
        <span key={i} className="board-urgency-dot" />
      ))}
    </span>
  );
}

function TaskCard({
  task,
  onOpen,
  onStage,
  showStage = true,
  boardStages = false,
  boardChrome = false,
}: {
  task: Task;
  onOpen: () => void;
  onStage: (to: Stage) => void;
  showStage?: boolean;
  /** Use simplified Todo / In progress / Completed stage control. */
  boardStages?: boolean;
  /** Cleaner card chrome for the Tasks board layout. */
  boardChrome?: boolean;
}) {
  const { session } = useSession();
  const { t } = useT();
  const tz = session?.workspace.timezone ?? "Africa/Cairo";
  const overdue = task.overdue || isOverdueDate(task.due_date, task.stage, tz);
  const boardLabels: Partial<Record<Stage, string>> = {
    todo: t("sprint_board.stage.todo"),
    in_progress: t("sprint_board.stage.in_progress"),
    completed: t("sprint_board.stage.completed"),
  };
  const urgencyLabel = t(`priority.${Number(task.priority) >= 5 ? 5 : Number(task.priority) <= 1 ? 1 : 3}`);

  if (boardChrome) {
    const bucket = boardBucketFor(task.stage);
    const estimateLabel = formatEstimateLabel(task.estimate_minutes, t);
    const collab = task.collaborators ?? [];
  return (
      <article className="task-card is-board">
        <div className="task-card-top">
          <BoardUrgency priority={task.priority} label={urgencyLabel} />
        <span className="grow" />
          <Menu
            label={t("common.more")}
            align="end"
            fixed
            trigger={
              <span className="task-card-more" title={t("common.more")}>
                <MoreHorizontal size={14} />
        </span>
            }
            items={[
              { key: "open", label: t("task.open"), onSelect: onOpen },
              { key: "sep", separator: true },
              ...BOARD_STAGES.map((s) => ({
                key: `to-${s}`,
                label: t("view.move_to", { status: boardLabels[s] ?? t(`stage.${s}`) }),
                disabled: boardBucketFor(s) === bucket,
                onSelect: () => onStage(s),
              })),
            ]}
          />
      </div>
        <button type="button" className="task-card-open task-card-open-center" onClick={onOpen}>
          <div className="task-card-title">{task.title}</div>
          {(task.project_name || task.sprint_name) && (
            <div className="task-card-context muted tiny">
              {[task.project_name, task.sprint_name].filter(Boolean).join(" · ")}
      </div>
          )}
        </button>
        <button type="button" className="task-hover-open task-card-hover-open" onClick={onOpen}>
          {t("sprint_board.open")}
        </button>
        {(overdue || task.has_blocker) && (
          <div className="task-card-flags">
        {overdue && <span className="chip red">{t("task.overdue")}</span>}
        {task.has_blocker && <span className="chip amber">{t("task.blocked")}</span>}
          </div>
        )}
        <div className="task-card-props">
          {task.assignee_name ? (
            <span className="task-card-prop" title={task.assignee_name}>
              <Avatar name={task.assignee_name} size={18} />
              <span>{task.assignee_name}</span>
            </span>
          ) : (
            <span className="task-card-prop muted">{t("task.unassigned")}</span>
          )}
          {collab.length > 0 && (
            <span className="task-card-prop task-card-collab" title={collab.map((c) => c.display_name).join(", ")}>
              {collab.slice(0, 3).map((c) => (
                <Avatar key={c.id} name={c.display_name} size={16} />
              ))}
              {collab.length > 3 ? <span className="muted tiny">+{collab.length - 3}</span> : null}
            </span>
          )}
          {task.due_date && (
            <span className={`task-card-prop tiny ${overdue ? "danger-text" : "muted"}`}>
              <CalendarDays size={12} aria-hidden />
              {fmtDate(task.due_date)}
            </span>
          )}
          {estimateLabel && (
            <span className="task-card-prop muted tiny">
              <Hourglass size={12} aria-hidden />
              {estimateLabel}
            </span>
          )}
          {task.sub_total > 0 && (
            <span className="task-card-prop muted tiny">
              <ListTodo size={12} aria-hidden />
              {task.sub_done}/{task.sub_total}
            </span>
          )}
        </div>
        {showStage && (
          <div className="task-card-stage">
            <StageMenu
              stage={task.stage}
              role={session?.me.role ?? "employee"}
              onSelect={onStage}
              compact
              stages={BOARD_STAGES}
              labels={boardLabels}
              freeMove
            />
          </div>
        )}
      </article>
    );
  }

  return (
    <article className="task-card">
      <button type="button" className="task-card-open" onClick={onOpen}>
        <div className="task-card-top">
        <span className="grow" />
          <PriorityChip priority={task.priority} compact />
          {overdue && <span className="chip red">{t("task.overdue")}</span>}
          {task.has_blocker && <span className="chip amber">{t("task.blocked")}</span>}
        </div>
        <div className="task-card-title">{task.title}</div>
        {(task.project_name || task.sprint_name) && (
          <div className="task-card-context muted tiny ellipsis">
            {[task.project_name, task.sprint_name].filter(Boolean).join(" · ")}
          </div>
        )}
      </button>
      <button type="button" className="task-hover-open task-card-hover-open" onClick={onOpen}>
        {t("sprint_board.open")}
      </button>
      <div className="task-card-meta">
        {task.assignee_name ? <Avatar name={task.assignee_name} size={20} /> : <span className="muted tiny">{t("task.unassigned")}</span>}
        {task.due_date && <span className={`tiny ${overdue ? "chip red" : "muted"}`}>{fmtDate(task.due_date)}</span>}
        <span className="grow" />
        {showStage && (
          <StageMenu
            stage={task.stage}
            role={session?.me.role ?? "employee"}
            onSelect={onStage}
            compact
            stages={boardStages ? BOARD_STAGES : undefined}
            labels={boardStages ? boardLabels : undefined}
            freeMove={boardStages}
          />
        )}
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

type KanbanColumn = { key: string; label: string; tone: "gray" | "amber" | "green" | "blue"; items: Task[]; icon: LucideIcon };

export function KanbanBoard({
  items,
  onStage,
  emptyAction,
  compactBuckets = false,
  groupBy = "stage",
}: {
  items: Task[];
  onStage: (task: Task, to: Stage) => void;
  emptyAction?: ReactNode;
  /** Three columns: Todo / In progress / Completed (Tasks board layout). */
  compactBuckets?: boolean;
  groupBy?: GroupMode;
}) {
  const { t } = useT();
  const router = useRouter();
  const propertyGrouped = groupBy === "assignee" || groupBy === "project" || groupBy === "sprint";

  const columns = useMemo<KanbanColumn[]>(() => {
    if (groupBy === "assignee") {
      return groupTasksByAssignee(items, t("task.unassigned")).map((g) => ({
        key: g.key,
        label: g.label,
        tone: g.key === "unassigned" ? "gray" : "blue",
        items: g.items,
        icon: Users,
      }));
    }
    if (groupBy === "project") {
      return groupTasksByProject(items, t("view.no_project")).map((g) => ({
        key: g.key,
        label: g.label,
        tone: g.key === "none" ? "gray" : "blue",
        items: g.items,
        icon: Target,
      }));
    }
    if (groupBy === "sprint") {
      return groupTasksBySprint(items, t("view.no_sprint")).map((g) => ({
        key: g.key,
        label: g.label,
        tone: g.key === "none" ? "gray" : "blue",
        items: g.items,
        icon: Timer,
      }));
    }
    if (compactBuckets) {
      return BOARD_BUCKET_ORDER.map((key) => {
        const icon = key === "todo" ? Circle : key === "in_progress" ? PlayCircle : CheckCircle2;
        const tone = key === "todo" ? "gray" : key === "in_progress" ? "amber" : "green";
        const label =
          key === "todo"
            ? t("sprint_board.stage.todo")
            : key === "in_progress"
              ? t("sprint_board.stage.in_progress")
              : t("sprint_board.stage.completed");
        return {
          key,
          label,
          tone: tone as KanbanColumn["tone"],
          items: items.filter((i) => boardBucketFor(i.stage) === key),
          icon,
        };
      });
    }
    return STAGES.map((s) => ({
      key: s,
      label: t(`stage.${s}`),
      tone: (s === "todo" ? "gray" : s === "completed" ? "green" : "amber") as KanbanColumn["tone"],
      items: items.filter((i) => i.stage === s),
      icon: s === "todo" ? Circle : s === "completed" ? CheckCircle2 : PlayCircle,
    }));
  }, [compactBuckets, groupBy, items, t]);

  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => {
    setOpen((prev) => {
      const next = { ...prev };
      for (const c of columns) {
        if (next[c.key] === undefined) next[c.key] = true;
      }
      return next;
    });
  }, [columns]);

  if (!items.length) {
    return <Empty title={t("view.no_tasks")} hint={t("view.no_tasks_hint")} action={emptyAction} />;
  }

  return (
    <div className={`kanban${compactBuckets || propertyGrouped ? " is-board" : ""}${propertyGrouped ? " is-assignee" : ""}`}>
      {columns.map((col) => {
        const expanded = open[col.key] !== false;
        const Icon = col.icon;
        return (
          <section key={col.key} className={`kanban-col tone-${col.tone}${expanded ? " is-open" : ""}`}>
            <button
              type="button"
              className="kanban-col-toggle"
              aria-expanded={expanded}
              onClick={() => setOpen((s) => ({ ...s, [col.key]: !expanded }))}
            >
              <ChevronRight size={14} className={`kanban-col-chevron${expanded ? " open" : ""}`} aria-hidden />
              {groupBy === "assignee" && col.key !== "unassigned" ? (
                <Avatar name={col.label} size={20} />
              ) : (
                <span className={`kanban-col-icon tone-${col.tone}`} aria-hidden>
                  <Icon size={14} strokeWidth={2.25} />
                </span>
              )}
              <span className="kanban-col-title ellipsis">{col.label}</span>
              <span className="kanban-count">{col.items.length}</span>
            </button>
            {expanded && (
              <div className={`kanban-col-body${col.items.length ? "" : " is-empty"}`}>
                {col.items.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    onOpen={() => openTask(router, task.key)}
                    onStage={(to) => onStage(task, to)}
                    showStage={propertyGrouped}
                    boardStages={compactBuckets || propertyGrouped}
                    boardChrome={compactBuckets || propertyGrouped}
                  />
                ))}
                {!col.items.length && <div className="kanban-col-placeholder muted tiny">{t("view.empty_board_col")}</div>}
          </div>
            )}
          </section>
        );
      })}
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

/** Compact Notion-style List layout (rows, not full table). */
export function SimpleListView({
  items,
  onStage,
  emptyAction,
  emptyTitle,
  emptyHint,
}: {
  items: Task[];
  onStage: (task: Task, to: Stage) => void;
  emptyAction?: ReactNode;
  emptyTitle?: string;
  emptyHint?: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const { session } = useSession();
  if (!items.length) {
    return <Empty title={emptyTitle ?? t("view.no_tasks")} hint={emptyHint ?? t("view.no_tasks_hint")} action={emptyAction} />;
  }
  return (
    <div className="task-simple-list">
      {items.map((task) => (
        <div key={task.id} className="task-simple-row">
          <button type="button" className="task-simple-open" onClick={() => openTask(router, task.key)}>
            <span className="task-simple-title ellipsis">{task.title}</span>
          </button>
          <button type="button" className="task-hover-open" onClick={() => openTask(router, task.key)}>
            {t("sprint_board.open")}
          </button>
          <div className="task-simple-meta">
            {task.assignee_name ? <Avatar name={task.assignee_name} size={18} /> : null}
            <StageMenu stage={task.stage} role={session?.me.role ?? "employee"} onSelect={(to) => onStage(task, to)} compact />
          </div>
        </div>
      ))}
    </div>
  );
}

function cmpText(a: string, b: string) {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

function cmpNullableText(a: string | null | undefined, b: string | null | undefined) {
  const left = (a ?? "").trim();
  const right = (b ?? "").trim();
  if (!left && right) return 1;
  if (left && !right) return -1;
  return cmpText(left, right);
}

function sortTasks(items: Task[], field: SortField, dir: SortDir): Task[] {
  const mul = dir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case "title":
        cmp = cmpText(a.title, b.title);
        break;
      case "assignee":
        cmp = cmpNullableText(a.assignee_name, b.assignee_name);
        break;
      case "due": {
        const ad = a.due_date ?? "";
        const bd = b.due_date ?? "";
        if (!ad && bd) cmp = 1;
        else if (ad && !bd) cmp = -1;
        else cmp = ad.localeCompare(bd);
        break;
      }
      case "estimate":
        cmp = (a.estimate_minutes ?? 0) - (b.estimate_minutes ?? 0);
        break;
      case "parent":
        cmp = cmpNullableText(a.parent_task_title ?? a.parent_task_key, b.parent_task_title ?? b.parent_task_key);
        break;
      case "priority":
        cmp = Number(a.priority) - Number(b.priority);
        break;
      case "project":
        cmp = cmpNullableText(a.project_name, b.project_name);
        break;
      case "sprint":
        cmp = cmpNullableText(a.sprint_name, b.sprint_name);
        break;
      case "status":
        cmp = STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage);
        break;
      case "subtasks":
        cmp = (a.sub_total ?? 0) - (b.sub_total ?? 0);
        break;
      case "key":
        cmp = cmpText(a.key, b.key);
        break;
    }
    return cmp * mul;
  });
}

function NotionSortPicker({
  field,
  dir,
  onChange,
}: {
  field: SortField;
  dir: SortDir;
  onChange: (field: SortField, dir: SortDir) => void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQ("");
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const needle = q.trim().toLowerCase();
  const options = SORT_OPTIONS.filter((o) => !needle || t(o.labelKey).toLowerCase().includes(needle));

  return (
    <div className="notion-action" ref={ref}>
      <button
        type="button"
        className={`notion-action-btn${open ? " active" : ""}`}
        aria-label={t("view.sort")}
        aria-expanded={open}
        title={t("view.sort")}
        onClick={() => setOpen((v) => !v)}
      >
        <ArrowDownUp size={15} />
      </button>
      {open && (
        <div className="notion-sort-pop" role="dialog" aria-label={t("view.sort")}>
          <input
            ref={inputRef}
            className="notion-sort-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("view.sort_ph")}
            aria-label={t("view.sort_ph")}
          />
          <div className="notion-sort-list" role="listbox">
            {options.map((o) => {
              const Icon = o.icon;
              const active = field === o.field;
              return (
                <button
                  key={o.field}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`notion-sort-opt${active ? " active" : ""}`}
                  onClick={() => {
                    if (active) onChange(o.field, dir === "asc" ? "desc" : "asc");
                    else onChange(o.field, o.defaultDir);
                    setOpen(false);
                  }}
                >
                  <Icon size={15} aria-hidden />
                  <span className="grow">{t(o.labelKey)}</span>
                  {active && <span className="notion-sort-dir muted tiny">{dir === "asc" ? "↑" : "↓"}</span>}
                </button>
              );
            })}
            {!options.length && <div className="notion-sort-empty muted small">{t("view.sort_empty")}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Same property set as the sprint board table (title is always shown). */
export type TablePropKey =
  | "assignee"
  | "collaborators"
  | "assigned_by"
  | "due"
  | "estimate"
  | "urgency"
  | "project"
  | "sprint"
  | "subtasks"
  | "status";
export type PropFilterField = "sprint" | "project" | "status" | "assignee" | "relationship";
export type PropFilter = { id: string; field: PropFilterField; values: string[] };
export type RelationshipFilterValue = "assigned" | "assigned_by" | "collaborating";
type AssigneeOpt = { id: string; display_name: string; role?: string | null };

const RELATIONSHIP_VALUES: RelationshipFilterValue[] = ["assigned", "assigned_by", "collaborating"];
const STATUS_BUCKET_VALUES: BoardBucket[] = ["todo", "in_progress", "complete"];
const STATUS_FILTER_ALL = "all";

function statusFilterIsActive(values: string[]) {
  return values.some((v) => v !== STATUS_FILTER_ALL);
}

function filterFieldIcon(field: PropFilterField): LucideIcon {
  if (field === "sprint") return Timer;
  if (field === "project") return Target;
  if (field === "assignee") return Users;
  if (field === "relationship") return UserCheck;
  return CircleDashed;
}

function newFilterId(field: PropFilterField) {
  return `${field}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

const TABLE_PROPS: { key: TablePropKey; labelKey: string; icon: LucideIcon }[] = [
  { key: "assignee", labelKey: "task.assignee", icon: Users },
  { key: "collaborators", labelKey: "task.collaborators", icon: UserPlus },
  { key: "assigned_by", labelKey: "task.assigned_by", icon: Users },
  { key: "due", labelKey: "task.due", icon: CalendarDays },
  { key: "estimate", labelKey: "sprint_board.estimate", icon: Hourglass },
  { key: "urgency", labelKey: "task.urgency", icon: Crosshair },
  { key: "project", labelKey: "task.project", icon: Target },
  { key: "sprint", labelKey: "task.sprint", icon: Timer },
  { key: "subtasks", labelKey: "task.subtasks", icon: ListTodo },
  { key: "status", labelKey: "task.stage", icon: CircleDashed },
];

const DEFAULT_TABLE_PROPS: Record<TablePropKey, boolean> = {
  assignee: true,
  collaborators: true,
  assigned_by: false,
  due: true,
  estimate: true,
  urgency: true,
  project: true,
  sprint: true,
  subtasks: true,
  status: true,
};

function formatEstimateLabel(minutes: number | null | undefined, t: (k: string, v?: Record<string, string | number>) => string) {
  if (minutes == null || minutes <= 0) return null;
  if (minutes < 60) {
    return t("sprint_board.estimate_mins", { mm: String(Math.round(minutes)).padStart(2, "0") });
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hh = String(h).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  return h === 1 && m === 0
    ? t("sprint_board.estimate_hour", { hh, mm })
    : t("sprint_board.estimate_hours", { hh, mm });
}

function parseEstimateInput(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s || s === "—" || s === "-") return null;
  const clock = /^(\d{1,3}):(\d{2})\b/.exec(s);
  if (clock) {
    const h = Number(clock[1]);
    const m = Number(clock[2]);
    if (!Number.isFinite(h) || !Number.isFinite(m) || m >= 60 || h < 0 || m < 0) return null;
    return h * 60 + m;
  }
  const hours = /^(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)?$/.exec(s.replace(/\s+/g, " "));
  if (hours && !/min/.test(s)) {
    const n = Number(hours[1]);
    if (!Number.isFinite(n) || n < 0) return null;
    if (!hours[2] && n > 24 && Number.isInteger(n)) return Math.round(n);
    return Math.round(n * 60);
  }
  const mins = /^(\d+)\s*(m|min|mins|minute|minutes)$/.exec(s);
  if (mins) {
    const n = Number(mins[1]);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n);
  }
  return null;
}

function minutesToClock(minutes: number | null | undefined): string {
  if (minutes == null || minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function TableEstimateCell({
  minutes,
  onSave,
}: {
  minutes: number | null | undefined;
  onSave: (mins: number | null) => void;
}) {
  const { t } = useT();
  const label = formatEstimateLabel(minutes, t);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(minutesToClock(minutes));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(minutesToClock(minutes));
  }, [minutes, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = () => {
    const next = parseEstimateInput(draft);
    setEditing(false);
    if (next === (minutes ?? null)) return;
    onSave(next);
  };

  if (editing) {
    return (
      <span className="sprint-estimate-edit">
        <input
          ref={inputRef}
          type="text"
          className="sprint-estimate-edit-input"
          value={draft}
          placeholder="01:00"
          aria-label={t("sprint_board.estimate")}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setDraft(minutesToClock(minutes));
              setEditing(false);
            }
          }}
        />
              </span>
    );
  }

  return (
    <button
      type="button"
      className={`sprint-estimate-cap${label ? "" : " is-empty"}`}
      title={t("sprint_board.estimate_hint")}
      aria-label={t("sprint_board.estimate")}
      onClick={() => setEditing(true)}
    >
      <span className="sprint-estimate-cap-text">{label ?? t("sprint_board.estimate_empty")}</span>
    </button>
  );
}

function TableUrgencyCell({
  value,
  onChange,
}: {
  value: number;
  onChange: (p: Priority) => void;
}) {
  const { t } = useT();
  const level: Priority = value >= 5 ? 5 : value <= 1 ? 1 : 3;
  const dots = level === 5 ? 3 : level === 3 ? 2 : 1;
  const tone = level === 5 ? "high" : level === 3 ? "medium" : "low";
  const label = t(`urgency.${level}`);
  return (
    <label className={`sprint-urgency tone-${tone} is-editable`} title={label}>
      <span className="sprint-urgency-visual" aria-hidden>
        {Array.from({ length: dots }, (_, i) => (
          <span key={i} className="sprint-urgency-dot" />
        ))}
      </span>
      <select
        className="sprint-urgency-input"
        value={level}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value) as Priority)}
      >
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {t(`urgency.${p}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

function TableCollaboratorsCell({
  task,
  roster,
  onSave,
}: {
  task: Task;
  roster: AssigneeOpt[];
  onSave: (ids: string[]) => void;
}) {
  const { t } = useT();
  const collaborators = task.collaborators ?? [];
  const selected = collaborators.map((c) => c.id);
  const options = roster.filter((m) => m.id !== task.assignee_id);
  const shown = collaborators.slice(0, 3);
  const extra = Math.max(0, collaborators.length - shown.length);
  const names = collaborators.map((c) => c.display_name).join(", ");
  return (
    <label
      className={`sprint-collab-pick is-stack${selected.length ? " has-people" : ""}`}
      title={names || t("task.add_collaborator")}
    >
      <span className="sprint-collab-face" aria-hidden>
        {shown.length ? (
          <span className="sprint-collab-stack">
            {shown.map((c) => (
              <Avatar key={c.id} name={c.display_name} size={22} />
            ))}
            {extra > 0 ? <span className="sprint-collab-more">+{extra}</span> : null}
          </span>
        ) : (
          <span className="sprint-collab-empty">
            <UserPlus size={13} />
            <span>{t("task.collaborators_add_short")}</span>
          </span>
        )}
        {selected.length ? <span className="sprint-collab-edit">{t("task.collaborators_edit_short")}</span> : null}
      </span>
      <select
        className="sprint-collab-input"
        value=""
        aria-label={t("task.collaborators")}
        onChange={(e) => {
          const id = e.target.value;
          if (!id) return;
          if (selected.includes(id)) onSave(selected.filter((x) => x !== id));
          else onSave([...selected, id]);
        }}
      >
        <option value="">{selected.length ? t("task.collaborators_edit") : t("task.add_collaborator")}</option>
        {options.map((m) => (
          <option key={m.id} value={m.id}>
            {selected.includes(m.id) ? "✓ " : ""}
            {m.display_name}
          </option>
        ))}
      </select>
    </label>
  );
}

type ViewSettingsPanel = "main" | "layout" | "properties" | "filters" | "group";
type FiltersSubPanel = "list" | "add" | "edit";

function ViewSettings({
  layout,
  onLayout,
  propsVisible,
  onPropsVisible,
  propertyKeys,
  filters,
  onFilters,
  filterFields,
  filterOptions,
  groupBy,
  onGroupBy,
  groupModes,
  hideEmptyGroups,
  onHideEmptyGroups,
  groupKeys,
  hiddenGroups,
  onHiddenGroups,
  openToFilters = false,
  onOpenToFiltersConsumed,
}: {
  layout: NotionLayout;
  onLayout: (v: NotionLayout) => void;
  propsVisible: Record<TablePropKey, boolean>;
  onPropsVisible: (next: Record<TablePropKey, boolean>) => void;
  propertyKeys: TablePropKey[];
  filters: PropFilter[];
  onFilters: (next: PropFilter[]) => void;
  filterFields: PropFilterField[];
  filterOptions: { field: PropFilterField; values: { id: string; label: string }[] }[];
  groupBy: ListGroupBy;
  onGroupBy: (g: ListGroupBy) => void;
  groupModes: GroupMode[];
  hideEmptyGroups: boolean;
  onHideEmptyGroups: (v: boolean) => void;
  groupKeys: { key: string; label: string }[];
  hiddenGroups: Set<string>;
  onHiddenGroups: (next: Set<string>) => void;
  openToFilters?: boolean;
  onOpenToFiltersConsumed?: () => void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<ViewSettingsPanel>("main");
  const [filtersSub, setFiltersSub] = useState<FiltersSubPanel>("list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filterSearch, setFilterSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setPanel("main");
      setFiltersSub("list");
      setEditingId(null);
      setFilterSearch("");
    }
  }, [open]);

  useEffect(() => {
    if (!openToFilters) return;
    setOpen(true);
    setPanel("filters");
    setFiltersSub("list");
    onOpenToFiltersConsumed?.();
  }, [openToFilters, onOpenToFiltersConsumed]);

  const layoutIcons: Record<NotionLayout, typeof Table2> = {
    table: Table2,
    board: Columns3,
    list: List,
    gallery: LayoutGrid,
  };

  const propsList = TABLE_PROPS.filter((p) => propertyKeys.includes(p.key));
  const visibleCount = propsList.filter((p) => propsVisible[p.key]).length;
  const groupLabel =
    groupBy === "none" ? t("view.group_all") : t(`view.group_${groupBy === "stage" ? "stage" : groupBy}`);

  const labelForValue = (field: PropFilterField, id: string) => {
    const opt = filterOptions.find((o) => o.field === field)?.values.find((v) => v.id === id);
    return opt?.label ?? id;
  };

  const summarizeFilter = (f: PropFilter) => {
    if (!f.values.length) return t(`view.filter_field_${f.field}`);
    if (f.field === "status" && !statusFilterIsActive(f.values)) {
      return `${t("view.filter_field_status")}: ${t("view.filter_is")} ${t("view.filter_all_statuses")}`;
    }
    const labels = f.values.filter((v) => v !== STATUS_FILTER_ALL).map((v) => labelForValue(f.field, v));
    const joined = labels.length <= 2 ? labels.join(", ") : `${labels[0]} +${labels.length - 1}`;
    return `${t(`view.filter_field_${f.field}`)}: ${t("view.filter_is")} ${joined}`;
  };

  const addFilter = (field: PropFilterField) => {
    const existing = filters.find((f) => f.field === field);
    if (existing) {
      setEditingId(existing.id);
      setFiltersSub("edit");
      return;
    }
    const id = newFilterId(field);
    // Status defaults to All — no narrowing until a concrete bucket is picked.
    onFilters([...filters, { id, field, values: field === "status" ? [STATUS_FILTER_ALL] : [] }]);
    setEditingId(id);
    setFiltersSub("edit");
  };

  const editing = editingId ? filters.find((f) => f.id === editingId) : null;
  const editingOpts = editing ? filterOptions.find((o) => o.field === editing.field)?.values ?? [] : [];

  const toggleEditValue = (valueId: string) => {
    if (!editing) return;
    if (editing.field === "status") {
      if (valueId === STATUS_FILTER_ALL) {
        onFilters(filters.map((f) => (f.id === editing.id ? { ...f, values: [STATUS_FILTER_ALL] } : f)));
        return;
      }
      const withoutAll = editing.values.filter((v) => v !== STATUS_FILTER_ALL);
      const has = withoutAll.includes(valueId);
      const next = has ? withoutAll.filter((v) => v !== valueId) : [...withoutAll, valueId];
      onFilters(
        filters.map((f) =>
          f.id === editing.id ? { ...f, values: next.length ? next : [STATUS_FILTER_ALL] } : f,
        ),
      );
      return;
    }
    const has = editing.values.includes(valueId);
    const nextValues = has ? editing.values.filter((v) => v !== valueId) : [...editing.values, valueId];
    onFilters(filters.map((f) => (f.id === editing.id ? { ...f, values: nextValues } : f)));
  };

  const availableAddFields = filterFields.filter((field) => {
    const q = filterSearch.trim().toLowerCase();
    const label = t(`view.filter_field_${field}`).toLowerCase();
    if (q && !label.includes(q) && !field.includes(q)) return false;
    return true;
  });

  const panelTitle =
    panel === "main"
      ? t("view.settings")
      : panel === "layout"
        ? t("view.layout")
        : panel === "properties"
          ? t("view.property_visibility")
          : panel === "filters"
            ? filtersSub === "add"
              ? t("view.add_filter")
              : filtersSub === "edit" && editing
                ? t(`view.filter_field_${editing.field}`)
                : t("view.filters")
            : t("view.group");

  const filtersBack = () => {
    if (filtersSub === "edit" || filtersSub === "add") {
      setFiltersSub("list");
      setEditingId(null);
      setFilterSearch("");
      return;
    }
    setPanel("main");
  };

  return (
    <div className="notion-action" ref={ref}>
      <button
        type="button"
        className={`notion-action-btn${open ? " active" : ""}`}
        aria-label={t("view.settings")}
        aria-expanded={open}
        title={t("view.settings")}
        onClick={() => setOpen((v) => !v)}
      >
        <SlidersHorizontal size={15} />
      </button>
      {open && (
        <div className="notion-settings-pop" role="dialog" aria-label={t("view.settings")}>
          <div className="notion-settings-head">
            {panel !== "main" ? (
              <button
                type="button"
                className="notion-settings-back"
                onClick={() => (panel === "filters" ? filtersBack() : setPanel("main"))}
                aria-label={t("common.back")}
              >
                <ArrowLeft size={14} />
              </button>
            ) : (
              <span className="notion-settings-back-spacer" />
            )}
            <strong className="notion-settings-title">{panelTitle}</strong>
            <button type="button" className="notion-settings-close" onClick={() => setOpen(false)} aria-label={t("common.close")}>
              <X size={14} />
            </button>
            </div>

          {panel === "main" && (
            <div className="notion-settings-list">
              <button type="button" className="notion-settings-row" onClick={() => setPanel("layout")}>
                <LayoutGrid size={15} aria-hidden />
                <span className="grow">{t("view.layout")}</span>
                <span className="muted tiny">{t(`view.layout_${layout}`)}</span>
                <ChevronRight size={14} className="muted" aria-hidden />
              </button>
              <button type="button" className="notion-settings-row" onClick={() => setPanel("properties")}>
                <Eye size={15} aria-hidden />
                <span className="grow">{t("view.property_visibility")}</span>
                <span className="muted tiny">{visibleCount}</span>
                <ChevronRight size={14} className="muted" aria-hidden />
              </button>
              <button
                type="button"
                className="notion-settings-row"
                onClick={() => {
                  setPanel("filters");
                  setFiltersSub("list");
                }}
              >
                <ListFilter size={15} aria-hidden />
                <span className="grow">{t("view.filter")}</span>
                <span className="muted tiny">
                  {filters.filter((f) =>
                    f.field === "status" ? statusFilterIsActive(f.values) : f.values.length > 0,
                  ).length
                    ? String(
                        filters.filter((f) =>
                          f.field === "status" ? statusFilterIsActive(f.values) : f.values.length > 0,
                        ).length,
                      )
                    : ""}
                </span>
                <ChevronRight size={14} className="muted" aria-hidden />
              </button>
              <button type="button" className="notion-settings-row" onClick={() => setPanel("group")}>
                <Users size={15} aria-hidden />
                <span className="grow">{t("view.group")}</span>
                <span className="muted tiny">{groupLabel}</span>
                <ChevronRight size={14} className="muted" aria-hidden />
              </button>
            </div>
          )}

          {panel === "layout" && (
            <div className="notion-layout-grid notion-settings-pad">
              {NOTION_LAYOUTS.map((l) => {
                const Icon = layoutIcons[l];
                return (
                  <button
                    key={l}
                    type="button"
                    className={`notion-layout-opt${layout === l ? " active" : ""}`}
                    aria-pressed={layout === l}
                    onClick={() => onLayout(l)}
                  >
                    <Icon size={18} aria-hidden />
                    <span>{t(`view.layout_${l}`)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {panel === "properties" && (
            <div className="notion-settings-list">
              {propsList.map((p) => {
                const Icon = p.icon;
                const on = propsVisible[p.key];
                return (
                  <button
                    key={p.key}
                    type="button"
                    className="notion-settings-row"
                    onClick={() => onPropsVisible({ ...propsVisible, [p.key]: !on })}
                  >
                    <Icon size={15} aria-hidden />
                    <span className="grow">{t(p.labelKey)}</span>
                    {on ? <Eye size={15} className="muted" /> : <EyeOff size={15} className="muted" />}
                  </button>
                );
              })}
            </div>
          )}

          {panel === "filters" && filtersSub === "list" && (
            <div className="notion-settings-pad stack" style={{ gap: 8 }}>
              {filters.map((f) => {
                const FieldIcon = filterFieldIcon(f.field);
                const active = f.field === "status" ? statusFilterIsActive(f.values) : f.values.length > 0;
                return (
                  <div key={f.id} className="notion-filter-row">
                    <span className="notion-filter-grip" aria-hidden>
                      <GripVertical size={14} />
                    </span>
                    <button
                      type="button"
                      className={`notion-filter-pill${active ? " is-active" : ""}`}
                      onClick={() => {
                        setEditingId(f.id);
                        setFiltersSub("edit");
                      }}
                    >
                      <FieldIcon size={13} aria-hidden />
                      <span className="notion-filter-pill-text ellipsis">{summarizeFilter(f)}</span>
                      <ChevronDown size={12} className="muted" aria-hidden />
                      {!active ? <span className="notion-filter-pending" aria-hidden /> : null}
                    </button>
                    <button
                      type="button"
                      className="notion-settings-icon-btn"
                      aria-label={t("common.delete")}
                      onClick={() => onFilters(filters.filter((x) => x.id !== f.id))}
                    >
                      <X size={14} />
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                className="notion-filter-add-btn"
                onClick={() => {
                  setFilterSearch("");
                  setFiltersSub("add");
                }}
              >
                <Plus size={14} aria-hidden />
                {t("view.add_filter")}
              </button>
              {filters.length ? (
                <>
                  <div className="notion-filter-divider" />
                  <button type="button" className="notion-filter-add-btn" onClick={() => onFilters([])}>
                    <RotateCcw size={14} aria-hidden />
                    {t("view.reset_filters")}
                  </button>
                </>
              ) : null}
            </div>
          )}

          {panel === "filters" && filtersSub === "add" && (
            <div className="notion-settings-pad stack" style={{ gap: 8 }}>
              <label className="ptc-type-search notion-filter-search">
                <Search size={14} aria-hidden />
                <input
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  placeholder={t("view.filter_by_ph")}
                  autoFocus
                />
              </label>
              <ul className="ptc-type-list">
                {availableAddFields.map((field) => {
                  const Icon = filterFieldIcon(field);
                  const already = filters.some((f) => f.field === field);
                  return (
                    <li key={field}>
                      <button type="button" className="notion-settings-row" onClick={() => addFilter(field)}>
                        <Icon size={15} aria-hidden />
                        <span className="grow">{t(`view.filter_field_${field}`)}</span>
                        {already ? <span className="muted tiny">{t("view.filter_edit")}</span> : null}
                      </button>
                    </li>
                  );
                })}
                {!availableAddFields.length ? (
                  <li className="ptc-type-empty muted tiny">{t("view.filter_no_match")}</li>
                ) : null}
              </ul>
            </div>
          )}

          {panel === "filters" && filtersSub === "edit" && editing && (
            <div className="notion-settings-pad stack" style={{ gap: 8 }}>
              <div className="notion-filter-op muted tiny">
                {t(`view.filter_field_${editing.field}`)} <strong>{t("view.filter_is")}</strong>
              </div>
              <ul className="ptc-type-list notion-filter-values">
                {editingOpts.map((opt) => {
                  const checked =
                    editing.field === "status" && opt.id === STATUS_FILTER_ALL
                      ? !statusFilterIsActive(editing.values)
                      : editing.values.includes(opt.id);
                  return (
                    <li key={opt.id}>
                      <button
                        type="button"
                        className={`notion-filter-value${checked ? " is-checked" : ""}`}
                        onClick={() => toggleEditValue(opt.id)}
                      >
                        <span className={`notion-filter-check${checked ? " on" : ""}`} aria-hidden>
                          {checked ? <CheckCircle2 size={15} /> : <span className="notion-filter-check-box" />}
                        </span>
                        {editing.field === "status" ? (
                          <span className={`notion-filter-status-pill bucket-${opt.id}`}>{opt.label}</span>
                        ) : (
                          <span className="grow">{opt.label}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {editing.values.length && (editing.field !== "status" || statusFilterIsActive(editing.values)) ? (
                <button
                  type="button"
                  className="notion-filter-add-btn"
                  onClick={() =>
                    onFilters(
                      filters.map((f) =>
                        f.id === editing.id
                          ? { ...f, values: editing.field === "status" ? [STATUS_FILTER_ALL] : [] }
                          : f,
                      ),
                    )
                  }
                >
                  {t("view.clear_selection")}
                </button>
              ) : null}
            </div>
          )}

          {panel === "group" && (
            <div className="notion-settings-pad stack" style={{ gap: 12 }}>
              <label className="notion-settings-field">
                <span>{t("view.group_by")}</span>
                <select
                  value={groupBy}
                  onChange={(e) => onGroupBy(e.target.value as ListGroupBy)}
                >
                  {groupModes.map((m) => (
                    <option key={m} value={m}>
                      {t(m === "none" ? "view.group_all" : `view.group_${m}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="notion-settings-toggle">
                <span>{t("view.hide_empty_groups")}</span>
                <span className={`notion-switch${hideEmptyGroups ? " on" : ""}`}>
                  <input type="checkbox" checked={hideEmptyGroups} onChange={(e) => onHideEmptyGroups(e.target.checked)} />
                </span>
              </label>
              <div className="notion-settings-groups">
                <div className="notion-settings-groups-head">
                  <span className="muted tiny">{t("view.groups")}</span>
                  <button
                    type="button"
                    className="notion-settings-link"
                    onClick={() => {
                      if (hiddenGroups.size >= groupKeys.length) onHiddenGroups(new Set());
                      else onHiddenGroups(new Set(groupKeys.map((g) => g.key)));
                    }}
                  >
                    {hiddenGroups.size >= groupKeys.length ? t("view.show_all_groups") : t("view.hide_all_groups")}
                  </button>
        </div>
                {groupKeys.map((g) => {
                  const hidden = hiddenGroups.has(g.key);
                  return (
                    <button
                      key={g.key}
                      type="button"
                      className={`notion-settings-row${hidden ? " is-muted" : ""}`}
                      onClick={() => {
                        const next = new Set(hiddenGroups);
                        if (hidden) next.delete(g.key);
                        else next.add(g.key);
                        onHiddenGroups(next);
                      }}
                    >
                      {groupBy === "assignee" && g.key !== "unassigned" ? <Avatar name={g.label} size={20} /> : null}
                      <span className="grow ellipsis">{g.label}</span>
                      {hidden ? <EyeOff size={15} className="muted" /> : <Eye size={15} className="muted" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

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
  showProject = true,
  showSprint = true,
  propsVisible,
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
  /** Show Project property column (default on). */
  showProject?: boolean;
  /** Show Sprint property column (default on). */
  showSprint?: boolean;
  /** Explicit property visibility from View settings (overrides showProject/showSprint when set). */
  propsVisible?: Partial<Record<TablePropKey, boolean>>;
}) {
  const { t } = useT();
  const { session } = useSession();
  const { error } = useToast();
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [creating, setCreating] = useState(false);
  const roster = useMemo(() => {
    if (assignees.length) return assignees;
    return (session?.members ?? []).map((m) => ({ id: m.id, display_name: m.display_name, role: m.role }));
  }, [assignees, session?.members]);
  // Prefer explicit View-settings flags; otherwise keep Project/Sprint visible by default.
  const col = {
    assignee: propsVisible?.assignee ?? true,
    collaborators: propsVisible?.collaborators ?? true,
    assigned_by: propsVisible?.assigned_by ?? false,
    due: propsVisible?.due ?? true,
    estimate: propsVisible?.estimate ?? true,
    urgency: propsVisible?.urgency ?? true,
    project: propsVisible?.project ?? showProject,
    sprint: propsVisible?.sprint ?? showSprint,
    subtasks: propsVisible?.subtasks ?? true,
    status: propsVisible?.status ?? true,
  };
  const colCount = 1 + Object.values(col).filter(Boolean).length;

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
                {col.assignee && (
                  <th className="task-db-col-assignee">
                    <span className="task-db-th">
                      <Users size={13} aria-hidden />
                      {t("task.assignee")}
                    </span>
                  </th>
                )}
                {col.collaborators && (
                  <th className="task-db-col-collab">
                    <span className="task-db-th">
                      <UserPlus size={13} aria-hidden />
                      {t("task.collaborators")}
                    </span>
                  </th>
                )}
                {col.assigned_by && (
                  <th className="task-db-col-assigned-by">
                    <span className="task-db-th">
                      <Users size={13} aria-hidden />
                      {t("task.assigned_by")}
                    </span>
                  </th>
                )}
                {col.due && (
                  <th className="task-db-col-due">
                    <span className="task-db-th">
                      <CalendarDays size={13} aria-hidden />
                      {t("task.due")}
                    </span>
                  </th>
                )}
                {col.estimate && (
                  <th className="task-db-col-estimate">
                    <span className="task-db-th">
                      <Hourglass size={13} aria-hidden />
                      {t("sprint_board.estimate")}
                    </span>
                  </th>
                )}
                {col.urgency && (
                  <th className="task-db-col-urgency">
                    <span className="task-db-th">
                      <Crosshair size={13} aria-hidden />
                      {t("task.urgency")}
                    </span>
                  </th>
                )}
                {col.project && (
                  <th className="task-db-col-project">
                    <span className="task-db-th">
                      <Target size={13} aria-hidden />
                      {t("task.project")}
                    </span>
                  </th>
                )}
                {col.sprint && (
                  <th className="task-db-col-sprint">
                    <span className="task-db-th">
                      <Timer size={13} aria-hidden />
                      {t("task.sprint")}
                    </span>
                  </th>
                )}
                {col.subtasks && (
                  <th className="task-db-col-subs">
                    <span className="task-db-th">
                      <ListTodo size={13} aria-hidden />
                      {t("task.subtasks")}
                    </span>
                  </th>
                )}
                {col.status && (
                  <th className="task-db-col-status">
                    <span className="task-db-th">
                      <Sparkles size={13} aria-hidden />
                      {t("task.stage")}
                    </span>
                  </th>
                )}
              </tr>
            </thead>
          )}
          <tbody>
            {items.map((task) => {
              const overdue = task.overdue || isOverdueDate(task.due_date, task.stage, session?.workspace.timezone ?? "Africa/Cairo");
              const priorityN = Number(task.priority) || 3;
              return (
                <tr key={task.id} className="task-db-row">
                  <td className="task-db-col-name">
                    <div className="task-db-name-cell">
                      <button type="button" className="task-db-name" title={task.title} onClick={() => openTask(router, task.key)}>
                        <span className="task-db-doc" aria-hidden />
                        <span className="task-db-title">{task.title}</span>
                      </button>
                      <button
                        type="button"
                        className="task-hover-open"
                        onClick={() => openTask(router, task.key)}
                        aria-label={t("task.open")}
                      >
                        {t("sprint_board.open")}
                      </button>
                    </div>
                  </td>
                  {col.assignee && (
                    <td className="task-db-col-assignee" onClick={(e) => e.stopPropagation()}>
                      <label className="task-db-cell-control">
                        {task.assignee_name ? <Avatar name={task.assignee_name} size={20} /> : null}
                        <select
                          className="task-db-select"
                          value={task.assignee_id ?? ""}
                          aria-label={t("task.assignee")}
                          onChange={(e) => {
                            const next = e.target.value || null;
                            const collab = (task.collaborators ?? []).map((c) => c.id).filter((id) => id !== next);
                            void patchField(task, {
                              assignee_id: next,
                              ...(next ? { collaborator_ids: collab } : {}),
                            });
                          }}
                        >
                          <option value="">{t("task.unassigned")}</option>
                          {roster.map((m) => (
                            <option key={m.id} value={m.id} title={m.role ? roleLabel(t, m.role) : undefined}>
                              {m.display_name}
                            </option>
                          ))}
                          {task.assignee_id && task.assignee_name && !roster.some((m) => m.id === task.assignee_id) && (
                            <option value={task.assignee_id}>{task.assignee_name}</option>
                          )}
                        </select>
                      </label>
                    </td>
                  )}
                  {col.collaborators && (
                    <td className="task-db-col-collab" onClick={(e) => e.stopPropagation()}>
                      <TableCollaboratorsCell
                        task={task}
                        roster={roster}
                        onSave={(ids) => void patchField(task, { collaborator_ids: ids })}
                      />
                    </td>
                  )}
                  {col.assigned_by && (
                    <td className="task-db-col-assigned-by">
                      <div className="task-db-assigned-by-cell">
                        {task.assigned_by_name ? (
                          <div className="task-db-person-stack">
                            <span className="task-db-person">
                              <Avatar name={task.assigned_by_name} size={20} />
                              <span>{task.assigned_by_name}</span>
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
                  )}
                  {col.due && (
                    <td className="task-db-col-due" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="date"
                        className={`task-db-date${overdue ? " is-overdue" : ""}`}
                        value={task.due_date ? String(task.due_date).slice(0, 10) : ""}
                        aria-label={t("task.due")}
                        onChange={(e) => patchField(task, { due_date: e.target.value || null })}
                      />
                    </td>
                  )}
                  {col.estimate && (
                    <td className="task-db-col-estimate" onClick={(e) => e.stopPropagation()}>
                      <TableEstimateCell
                        minutes={task.estimate_minutes}
                        onSave={(mins) => void patchField(task, { estimate_minutes: mins })}
                      />
                    </td>
                  )}
                  {col.urgency && (
                    <td className="task-db-col-urgency" onClick={(e) => e.stopPropagation()}>
                      <TableUrgencyCell value={priorityN} onChange={(p) => void patchField(task, { priority: p })} />
                    </td>
                  )}
                  {col.project && (
                    <td className="task-db-col-project" title={task.project_name ?? undefined}>
                      {task.project_name ? (
                        task.project_id ? (
                          <Link
                            href={`/projects/${task.project_id}`}
                            className="task-db-prop-link"
                            title={task.project_name}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {task.project_name}
                          </Link>
                        ) : (
                          <span className="task-db-prop-text">{task.project_name}</span>
                        )
                      ) : (
                        <span className="muted tiny">{t("view.no_project")}</span>
                      )}
                    </td>
                  )}
                  {col.sprint && (
                    <td className="task-db-col-sprint" title={task.sprint_name ?? undefined}>
                      {task.sprint_name ? (
                        <span className="task-db-prop-text">{task.sprint_name}</span>
                      ) : (
                        <span className="muted tiny">{t("view.no_sprint")}</span>
                      )}
                    </td>
                  )}
                  {col.subtasks && (
                    <td className="task-db-col-subs">
                      {task.sub_total > 0 ? (
                        <span className="mono tiny" title={`${task.sub_done}/${task.sub_total}`}>
                          {task.sub_total}
                        </span>
                      ) : (
                        <span className="muted tiny">—</span>
                      )}
                    </td>
                  )}
                  {col.status && (
                    <td className="task-db-col-status" onClick={(e) => e.stopPropagation()}>
                      <StageMenu stage={task.stage} role={session?.me.role ?? "employee"} onSelect={(to) => onStage(task, to)} />
                    </td>
                  )}
                </tr>
              );
            })}
            {!items.length && (
              <tr className="task-db-empty-row">
                <td colSpan={colCount}>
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

export type ListGroupBy = "stage" | "assignee" | "project" | "sprint" | "none";
export type GroupMode = "none" | "stage" | "assignee" | "project" | "sprint";

function groupTasksByKey(
  items: Task[],
  keyOf: (task: Task) => string,
  labelOf: (task: Task, key: string) => string,
  emptyKey: string,
) {
  const map = new Map<string, { key: string; label: string; items: Task[] }>();
  for (const task of items) {
    const key = keyOf(task);
    const label = labelOf(task, key);
    const g = map.get(key);
    if (g) g.items.push(task);
    else map.set(key, { key, label, items: [task] });
  }
  return [...map.values()].sort((a, b) => {
    if (a.key === emptyKey) return 1;
    if (b.key === emptyKey) return -1;
    return a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
  });
}

function groupTasksByAssignee(items: Task[], unassignedLabel: string) {
  return groupTasksByKey(
    items,
    (task) => task.assignee_id ?? "unassigned",
    (task, key) => (key === "unassigned" ? unassignedLabel : task.assignee_name?.trim() || unassignedLabel),
    "unassigned",
  );
}

function groupTasksByProject(items: Task[], noProjectLabel: string) {
  return groupTasksByKey(
    items,
    (task) => task.project_id ?? "none",
    (task, key) => (key === "none" ? noProjectLabel : task.project_name?.trim() || noProjectLabel),
    "none",
  );
}

function groupTasksBySprint(items: Task[], noSprintLabel: string) {
  return groupTasksByKey(
    items,
    (task) => {
      const name = task.sprint_name?.trim();
      return name ? `sprint:${name}` : "none";
    },
    (task, key) => (key === "none" ? noSprintLabel : task.sprint_name?.trim() || noSprintLabel),
    "none",
  );
}

function groupTasksByBoardStatus(items: Task[], labelFor: (b: BoardBucket) => string, includeEmpty = false) {
  const groups = BOARD_BUCKET_ORDER.map((key) => ({
    key,
    label: labelFor(key),
    items: items.filter((i) => boardBucketFor(i.stage) === key),
  }));
  return includeEmpty ? groups : groups.filter((g) => g.items.length);
}

export function ListView({
  items,
  onStage,
  groupBy = "stage",
  simpleStatusGroups = false,
  emptyAction,
  emptyTitle,
  emptyHint,
  onPatched,
  assignees,
  onQuickCreate,
  canQuickCreate,
  propsVisible,
  hideEmptyGroups = false,
  hiddenGroups,
}: {
  items: Task[];
  onStage: (task: Task, to: Stage) => void;
  groupBy?: ListGroupBy;
  /** Collapse workflow stages into Todo / In progress / Completed. */
  simpleStatusGroups?: boolean;
  emptyAction?: ReactNode;
  emptyTitle?: string;
  emptyHint?: string;
  onPatched?: () => void;
  assignees?: AssigneeOpt[];
  onQuickCreate?: (title: string) => Promise<void>;
  canQuickCreate?: boolean;
  propsVisible?: Partial<Record<TablePropKey, boolean>>;
  hideEmptyGroups?: boolean;
  hiddenGroups?: Set<string>;
}) {
  const { t } = useT();
  // Always show Project/Sprint unless View settings explicitly hides them.
  // (Previously they only appeared when grouping by project/sprint.)
  const showProject = propsVisible?.project ?? true;
  const showSprint = propsVisible?.sprint ?? true;
  const groups = useMemo(() => {
    if (groupBy === "none") return [];
    // Status buckets always stay visible (Todo / In progress / Completed), even at 0 —
    // so filters that clear a bucket still leave the empty group in place.
    const keepEmptyStatusBuckets = groupBy === "stage" && simpleStatusGroups;
    let list =
      groupBy === "assignee"
        ? groupTasksByAssignee(items, t("task.unassigned"))
        : groupBy === "project"
          ? groupTasksByProject(items, t("view.no_project"))
          : groupBy === "sprint"
            ? groupTasksBySprint(items, t("view.no_sprint"))
            : simpleStatusGroups
              ? groupTasksByBoardStatus(
                  items,
                  (b) =>
                    t(
                      b === "todo"
                        ? "sprint_board.stage.todo"
                        : b === "in_progress"
                          ? "sprint_board.stage.in_progress"
                          : "sprint_board.stage.completed",
                    ),
                  true,
                )
              : STAGES.map((s) => ({ key: s, label: t(`stage.${s}`), items: items.filter((i) => i.stage === s) })).filter(
                  (g) => !hideEmptyGroups || g.items.length,
                );
    if (hideEmptyGroups && !keepEmptyStatusBuckets) list = list.filter((g) => g.items.length > 0);
    if (hiddenGroups?.size) list = list.filter((g) => !hiddenGroups.has(g.key));
    return list;
  }, [groupBy, items, simpleStatusGroups, t, hideEmptyGroups, hiddenGroups]);

  const [open, setOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setOpen((prev) => {
      const next = { ...prev };
      for (const g of groups) {
        if (next[g.key] === undefined) next[g.key] = true;
      }
      return next;
    });
  }, [groups]);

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
        showProject={showProject}
        showSprint={showSprint}
        propsVisible={propsVisible}
      />
    );
  }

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
        showProject={showProject}
        showSprint={showSprint}
        propsVisible={propsVisible}
      />
    );
  }

  return (
    <div
      className="task-db-groups"
      onScrollCapture={(e) => {
        const sc = e.target as HTMLElement;
        if (!sc.classList?.contains("task-db-scroll")) return;
        const root = e.currentTarget;
        const x = sc.scrollLeft;
        root.querySelectorAll<HTMLElement>(".task-db-scroll").forEach((el) => {
          if (el !== sc && el.scrollLeft !== x) el.scrollLeft = x;
        });
      }}
    >
      {groups.map((g) => {
        const expanded = open[g.key] !== false;
        const statusTone =
          groupBy === "stage"
            ? g.key === "todo"
              ? "todo"
              : g.key === "in_progress"
                ? "in_progress"
                : g.key === "complete" || g.key === "completed" || g.key === "approved"
                  ? "complete"
                  : null
            : null;
        return (
          <section key={g.key} className={`task-db-group${expanded ? " is-open" : ""}`}>
            <button
              type="button"
              className={`task-db-group-toggle${statusTone ? ` is-status is-${statusTone}` : ""}`}
              aria-expanded={expanded}
              onClick={() => setOpen((s) => ({ ...s, [g.key]: !expanded }))}
            >
              <ChevronRight size={14} className={`task-db-group-chevron${expanded ? " open" : ""}`} aria-hidden />
              {groupBy === "assignee" && g.key !== "unassigned" ? <Avatar name={g.label} size={22} /> : null}
              <span className="task-db-group-title ellipsis">{g.label}</span>
              <span className="task-db-group-count">{g.items.length}</span>
            </button>
            {expanded && (
              <TaskTable
                items={g.items}
                onStage={onStage}
                onPatched={onPatched}
                assignees={assignees}
                showProject={showProject}
                showSprint={showSprint}
                propsVisible={propsVisible}
                canQuickCreate={canQuickCreate}
                onQuickCreate={onQuickCreate}
              />
            )}
          </section>
        );
      })}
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
            <div key={task.id} className="task-row task-row-with-open">
              <button type="button" className="task-row-main" onClick={() => openTask(router, task.key)}>
              <span className="grow ellipsis">{task.title}</span>
              <StageChip stage={task.stage} />
            </button>
              <button type="button" className="task-hover-open" onClick={() => openTask(router, task.key)}>
                {t("sprint_board.open")}
              </button>
            </div>
          ))}
        </div>
      ))}
      {!!undated.length && (
        <div className="panel">
          <div className="table-head">{t("view.no_due")}</div>
          {undated.map((task) => (
            <div key={task.id} className="task-row task-row-with-open">
              <button type="button" className="task-row-main" onClick={() => openTask(router, task.key)}>
              <span className="grow ellipsis">{task.title}</span>
              <StageChip stage={task.stage} />
            </button>
              <button type="button" className="task-hover-open" onClick={() => openTask(router, task.key)}>
                {t("sprint_board.open")}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const ALL_FILTER_FIELDS: PropFilterField[] = ["status", "assignee", "relationship", "sprint", "project"];
const ALL_TABLE_PROP_KEYS: TablePropKey[] = [
  "assignee",
  "collaborators",
  "assigned_by",
  "due",
  "estimate",
  "urgency",
  "project",
  "sprint",
  "subtasks",
  "status",
];

export type InvolvementFilter = "all" | "assigned" | "assigned_by" | "collaborating";

export function TaskViews({
  query,
  apiPath = "/tasks",
  showSelector = true,
  defaultView,
  listGroupBy = "stage",
  groupModes,
  notionToolbar = false,
  showInvolvementFilter = false,
  defaultPropsVisible,
  filterFields = ALL_FILTER_FIELDS,
  propertyKeys = ALL_TABLE_PROP_KEYS,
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
  /** List endpoint path (default `/tasks`). Use `/my-space/tasks` for My Space feeds. */
  apiPath?: string;
  showSelector?: boolean;
  defaultView?: TaskView;
  listGroupBy?: ListGroupBy;
  /** Notion-style group tabs (By status / assignee / project / sprint). */
  groupModes?: GroupMode[];
  /** Notion-style right actions: Filter / Sort / Search / Layout (Table·Board·List·Gallery). */
  notionToolbar?: boolean;
  /**
   * When true with `notionToolbar`, relationship is a composable filter (Assigned to me /
   * Assigned by me / Collaborating) ANDed with Status/Assignee. Without notionToolbar,
   * shows the legacy involvement scope pills.
   */
  showInvolvementFilter?: boolean;
  /** Override default column visibility (e.g. hide Project inside a project). */
  defaultPropsVisible?: Partial<Record<TablePropKey, boolean>>;
  /** Properties offered in the Filters panel. */
  filterFields?: PropFilterField[];
  /** Properties listed in Property visibility. */
  propertyKeys?: TablePropKey[];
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
  const { session, isAdmin, refresh: refreshSession } = useSession();
  const { toast, error } = useToast();
  const router = useRouter();
  const pref = (session?.me.preferences?.preferred_view as TaskView | undefined) || "kanban";
  const allowed = views?.length ? views : (TASK_VIEWS as readonly TaskView[]);
  const initial = defaultView && allowed.includes(defaultView) ? defaultView : allowed.includes(pref) ? pref : allowed[0];
  const [view, setView] = useState<TaskView>(initial);
  const [layout, setLayout] = useState<NotionLayout>(defaultView === "list" ? "table" : defaultView === "kanban" ? "board" : defaultView === "board" ? "gallery" : "table");
  const initialGroup: ListGroupBy =
    listGroupBy === "none"
      ? "none"
      : groupModes?.includes(listGroupBy as GroupMode)
        ? listGroupBy
        : groupModes?.[0] ?? listGroupBy;
  const [groupBy, setGroupBy] = useState<ListGroupBy>(initialGroup);
  const [sortField, setSortField] = useState<SortField>("status");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [stageFilter, setStageFilter] = useState<BoardBucket | "all">("all");
  const [involvement, setInvolvement] = useState<InvolvementFilter>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [propsVisible, setPropsVisible] = useState<Record<TablePropKey, boolean>>(() => ({
    ...DEFAULT_TABLE_PROPS,
    ...defaultPropsVisible,
    // Always surface Project/Sprint unless the caller hid them (e.g. inside a project).
    project: defaultPropsVisible?.project ?? true,
    sprint: defaultPropsVisible?.sprint ?? true,
  }));
  const [propFilters, setPropFilters] = useState<PropFilter[]>([]);
  const [hideEmptyGroups, setHideEmptyGroups] = useState(true);
  const [hiddenGroups, setHiddenGroups] = useState<Set<string>>(() => new Set());
  const [openFiltersRequest, setOpenFiltersRequest] = useState(false);
  const composableInvolvement = showInvolvementFilter && notionToolbar;
  const path = useMemo(() => {
    const params = new URLSearchParams(query);
    if (composableInvolvement) {
      // Broad fetch so Status / Assignee / Relationship can AND client-side.
      if (isAdmin) params.delete("scope");
      else params.set("scope", "mine");
    } else if (showInvolvementFilter) {
      if (involvement === "all") {
        if (isAdmin) params.delete("scope");
        else params.set("scope", "mine");
      } else if (involvement === "assigned") params.set("scope", "assigned");
      else if (involvement === "assigned_by") params.set("scope", "assigned_by");
      else if (involvement === "collaborating") params.set("scope", "collaborating");
    }
    const qs = params.toString();
    return qs ? `${apiPath}?${qs}` : apiPath;
  }, [apiPath, query, showInvolvementFilter, composableInvolvement, involvement, isAdmin]);
  const { data, error: err, loading, refresh } = useApi<ListResp>(path);
  const allowedKey = allowed.join(",");
  const modes = groupModes ?? (["stage", "assignee", "project", "sprint"] as GroupMode[]);
  const filterFieldsKey = (filterFields.length ? filterFields : ALL_FILTER_FIELDS).join(",");
  const propertyKeysKey = (propertyKeys.length ? propertyKeys : ALL_TABLE_PROP_KEYS).join(",");
  const activeFilterFields = useMemo((): PropFilterField[] => {
    const base = filterFieldsKey ? (filterFieldsKey.split(",") as PropFilterField[]) : [...ALL_FILTER_FIELDS];
    if (composableInvolvement && !base.includes("relationship")) return [...base, "relationship"];
    if (!composableInvolvement) return base.filter((f) => f !== "relationship");
    return base;
  }, [filterFieldsKey, composableInvolvement]);
  const activePropertyKeys = useMemo(
    () => (propertyKeysKey ? (propertyKeysKey.split(",") as TablePropKey[]) : ALL_TABLE_PROP_KEYS),
    [propertyKeysKey],
  );

  useEffect(() => {
    if (!allowed.includes(view)) setView(allowed[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedKey, view]);

  // Keep Project/Sprint columns on when grouping by them (only if those props are allowed).
  useEffect(() => {
    if (groupBy === "project" || groupBy === "sprint") {
      setPropsVisible((prev) => ({
        ...prev,
        ...(activePropertyKeys.includes("project") ? { project: true } : null),
        ...(activePropertyKeys.includes("sprint") ? { sprint: true } : null),
      }));
    }
  }, [groupBy, activePropertyKeys]);

  useEffect(() => {
    setHiddenGroups(new Set());
  }, [groupBy]);

  const effectivePropsVisible = useMemo(() => {
    const next = { ...propsVisible };
    for (const key of ALL_TABLE_PROP_KEYS) {
      if (!activePropertyKeys.includes(key)) next[key] = false;
    }
    return next;
  }, [propsVisible, activePropertyKeys]);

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
  const showGroupModes = !!groupModes?.length;
  const useNotionChrome = notionToolbar || showGroupModes;

  const meId = session?.me?.id;

  const filterOptions = useMemo(() => {
    const items = data?.items ?? [];
    const uniqNamed = (rows: { id: string; label: string }[]) => {
      const seen = new Set<string>();
      const out: { id: string; label: string }[] = [];
      for (const r of rows) {
        if (!r.id || seen.has(r.id)) continue;
        seen.add(r.id);
        out.push(r);
      }
      return out.sort((a, b) => a.label.localeCompare(b.label));
    };
    const assigneeFromItems = uniqNamed(
      items
        .filter((i) => i.assignee_id && i.assignee_name)
        .map((i) => ({ id: i.assignee_id as string, label: i.assignee_name as string })),
    );
    const assigneeFromProp = (assignees ?? []).map((a) => ({ id: a.id, label: a.display_name }));
    const assigneeValues = assigneeFromProp.length
      ? uniqNamed([...assigneeFromProp, ...assigneeFromItems])
      : assigneeFromItems;
    const all = [
      {
        field: "sprint" as const,
        values: uniqNamed(
          items.filter((i) => i.sprint_name).map((i) => ({ id: i.sprint_name as string, label: i.sprint_name as string })),
        ),
      },
      {
        field: "project" as const,
        values: uniqNamed(
          items.filter((i) => i.project_name).map((i) => ({ id: i.project_name as string, label: i.project_name as string })),
        ),
      },
      { field: "assignee" as const, values: assigneeValues },
      {
        field: "status" as const,
        values: [
          { id: STATUS_FILTER_ALL, label: t("view.filter_all_statuses") },
          ...STATUS_BUCKET_VALUES.map((k) => ({
            id: k,
            label: t(
              k === "todo"
                ? "sprint_board.stage.todo"
                : k === "in_progress"
                  ? "sprint_board.stage.in_progress"
                  : "sprint_board.stage.completed",
            ),
          })),
        ],
      },
      {
        field: "relationship" as const,
        values: RELATIONSHIP_VALUES.map((k) => ({
          id: k,
          label: t(
            k === "assigned"
              ? "view.involvement_assigned"
              : k === "assigned_by"
                ? "view.involvement_assigned_by"
                : "view.involvement_collaborating",
          ),
        })),
      },
    ];
    return all.filter((o) => activeFilterFields.includes(o.field));
  }, [data?.items, t, activeFilterFields, assignees]);

  const activePropFilters = useMemo(
    () =>
      propFilters.filter((f) =>
        f.field === "status" ? statusFilterIsActive(f.values) : f.values.length > 0,
      ),
    [propFilters],
  );

  const visibleItems = useMemo(() => {
    let items = data?.items ?? [];
    if (stageFilter !== "all") items = items.filter((i) => boardBucketFor(i.stage) === stageFilter);

    // Different conditions AND; multiple values within one condition OR.
    for (const f of activePropFilters) {
      items = items.filter((i) => {
        if (f.field === "sprint") return f.values.some((v) => (i.sprint_name ?? "") === v);
        if (f.field === "project") return f.values.some((v) => (i.project_name ?? "") === v);
        if (f.field === "assignee") {
          return f.values.some((v) => i.assignee_id === v || (i.assignee_name ?? "") === v);
        }
        if (f.field === "status") {
          const buckets = f.values.filter((v) => v !== STATUS_FILTER_ALL);
          if (!buckets.length) return true;
          return buckets.some((v) => boardBucketFor(i.stage) === v);
        }
        if (f.field === "relationship") {
          if (!meId) return false;
          return f.values.some((v) => {
            if (v === "assigned") return i.assignee_id === meId;
            if (v === "assigned_by") return i.assigned_by === meId;
            if (v === "collaborating") return (i.collaborators ?? []).some((c) => c.id === meId);
            return false;
          });
        }
        return true;
      });
    }

    const q = searchQ.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (i) => i.title.toLowerCase().includes(q) || i.key.toLowerCase().includes(q) || (i.assignee_name ?? "").toLowerCase().includes(q),
      );
    }
    if (useNotionChrome) items = sortTasks(items, sortField, sortDir);
    return items;
  }, [data?.items, stageFilter, activePropFilters, searchQ, sortField, sortDir, useNotionChrome, meId]);

  const settingsGroupKeys = useMemo(() => {
    const labelStatus = (b: BoardBucket) =>
      t(b === "todo" ? "sprint_board.stage.todo" : b === "in_progress" ? "sprint_board.stage.in_progress" : "sprint_board.stage.completed");
    if (groupBy === "none") return [];
    if (groupBy === "assignee") {
      const groups = groupTasksByAssignee(visibleItems, t("task.unassigned"));
      if (!groups.some((g) => g.key === "unassigned")) {
        groups.push({ key: "unassigned", label: t("task.unassigned"), items: [] });
      }
      return groups.map((g) => ({ key: g.key, label: g.label }));
    }
    if (groupBy === "project") {
      const groups = groupTasksByProject(visibleItems, t("view.no_project"));
      if (!groups.some((g) => g.key === "none")) {
        groups.push({ key: "none", label: t("view.no_project"), items: [] });
      }
      return groups.map((g) => ({ key: g.key, label: g.label }));
    }
    if (groupBy === "sprint") {
      const groups = groupTasksBySprint(visibleItems, t("view.no_sprint"));
      if (!groups.some((g) => g.key === "none")) {
        groups.push({ key: "none", label: t("view.no_sprint"), items: [] });
      }
      return groups.map((g) => ({ key: g.key, label: g.label }));
    }
    return BOARD_BUCKET_ORDER.map((key) => ({ key, label: labelStatus(key) }));
  }, [groupBy, visibleItems, t]);

  const pickLayout = (next: NotionLayout) => {
    setLayout(next);
    if (next === "table") setView("list");
    else if (next === "board") setView("kanban");
    else if (next === "gallery") setView("board");
    else setView("list");
  };

  const involvementOptions: { id: InvolvementFilter; labelKey: string }[] = [
    { id: "all", labelKey: "view.involvement_all" },
    { id: "assigned", labelKey: "view.involvement_assigned" },
    { id: "assigned_by", labelKey: "view.involvement_assigned_by" },
    { id: "collaborating", labelKey: "view.involvement_collaborating" },
  ];

  return (
    <div className="task-views">
      {(showSelector || showGroupModes || notionToolbar || showInvolvementFilter) && (
        <div className={`view-toolbar${useNotionChrome ? " notion-toolbar" : ""}`}>
          {showInvolvementFilter && !composableInvolvement && (
            <div className="notion-group-sel involvement-sel" role="tablist" aria-label={t("view.involvement")}>
              {involvementOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  className={`notion-group-btn${involvement === opt.id ? " active" : ""}`}
                  aria-selected={involvement === opt.id}
                  onClick={() => setInvolvement(opt.id)}
                >
                  <span>{t(opt.labelKey)}</span>
                </button>
              ))}
            </div>
          )}
          {showGroupModes && (
            <div className="notion-group-sel" role="tablist" aria-label={t("view.group_by")}>
              {groupModes!.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  className={`notion-group-btn${groupBy === mode ? " active" : ""}`}
                  aria-selected={groupBy === mode}
                  onClick={() => {
                    setGroupBy(mode);
                    if (layout !== "board") pickLayout("table");
                  }}
                >
                  {mode !== "none" ? <Table2 size={14} aria-hidden /> : null}
                  <span>{t(mode === "none" ? "view.group_all" : `view.group_${mode}`)}</span>
                </button>
              ))}
            </div>
          )}
          {showSelector && !notionToolbar && (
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
          )}
          <span className="view-toolbar-spacer" />
          {data && <span className="muted small view-count">{t("view.count", { n: visibleItems.length })}</span>}
          {notionToolbar && (
            <div className="notion-actions" role="toolbar" aria-label={t("view.actions")}>
              {searchOpen && (
                <input
                  className="notion-search-input"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder={t("view.search_ph")}
                  aria-label={t("view.search")}
                  autoFocus
                />
              )}
              <button
                type="button"
                className={`notion-action-btn${stageFilter !== "all" || activePropFilters.length ? " active" : ""}`}
                aria-label={t("view.filter")}
                title={t("view.filter")}
                onClick={() => setOpenFiltersRequest(true)}
              >
                <ListFilter size={15} />
              </button>
              <NotionSortPicker
                field={sortField}
                dir={sortDir}
                onChange={(nextField, nextDir) => {
                  setSortField(nextField);
                  setSortDir(nextDir);
                }}
              />
              <button
                type="button"
                className={`notion-action-btn${searchOpen || searchQ ? " active" : ""}`}
                aria-label={t("view.search")}
                title={t("view.search")}
                onClick={() => setSearchOpen((v) => !v)}
              >
                <Search size={15} />
              </button>
              <ViewSettings
                layout={layout}
                onLayout={pickLayout}
                propsVisible={effectivePropsVisible}
                onPropsVisible={setPropsVisible}
                propertyKeys={activePropertyKeys}
                filters={propFilters}
                onFilters={setPropFilters}
                filterFields={activeFilterFields}
                filterOptions={filterOptions}
                groupBy={groupBy}
                onGroupBy={(g) => {
                  setGroupBy(g);
                  if (layout !== "board") pickLayout("table");
                }}
                groupModes={modes}
                hideEmptyGroups={hideEmptyGroups}
                onHideEmptyGroups={setHideEmptyGroups}
                groupKeys={settingsGroupKeys}
                hiddenGroups={hiddenGroups}
                onHiddenGroups={setHiddenGroups}
                openToFilters={openFiltersRequest}
                onOpenToFiltersConsumed={() => setOpenFiltersRequest(false)}
              />
            </div>
          )}
        </div>
      )}
      {notionToolbar && (activePropFilters.length > 0 || stageFilter !== "all") ? (
        <div className="notion-filter-bar" aria-label={t("view.filters")}>
          {stageFilter !== "all" ? (
            <button type="button" className="notion-filter-chip" onClick={() => setStageFilter("all")}>
              <CircleDashed size={13} aria-hidden />
              <span>
                {t("view.filter_field_status")}:{" "}
                {t(
                  stageFilter === "todo"
                    ? "sprint_board.stage.todo"
                    : stageFilter === "in_progress"
                      ? "sprint_board.stage.in_progress"
                      : "sprint_board.stage.completed",
                )}
              </span>
              <X size={12} aria-hidden />
            </button>
          ) : null}
          {activePropFilters.map((f) => {
            const Icon = filterFieldIcon(f.field);
            const labels = f.values.map((v) => {
              const opt = filterOptions.find((o) => o.field === f.field)?.values.find((x) => x.id === v);
              return opt?.label ?? v;
            });
            const text =
              labels.length <= 2 ? labels.join(", ") : `${labels[0]} +${labels.length - 1}`;
            return (
              <button
                key={f.id}
                type="button"
                className="notion-filter-chip is-active"
                onClick={() => setOpenFiltersRequest(true)}
                title={`${t(`view.filter_field_${f.field}`)}: ${labels.join(", ")}`}
              >
                <Icon size={13} aria-hidden />
                <span>
                  {t(`view.filter_field_${f.field}`)}: {text}
                </span>
                <span
                  className="notion-filter-chip-x"
                  role="button"
                  tabIndex={-1}
                  aria-label={t("common.delete")}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPropFilters((prev) => prev.filter((x) => x.id !== f.id));
                  }}
                >
                  <X size={12} />
                </span>
              </button>
            );
          })}
          <button type="button" className="notion-filter-clear" onClick={() => { setPropFilters([]); setStageFilter("all"); }}>
            <RotateCcw size={13} aria-hidden />
            {t("view.reset_filters")}
          </button>
        </div>
      ) : null}
      {loading && !data && (
        <div className="center-fill">
          <Spinner size={20} />
        </div>
      )}
      {err && <ErrorState message={err.message} onRetry={refresh} />}
      {data && notionToolbar && layout === "board" && (
        <KanbanBoard
          items={visibleItems}
          onStage={onStage}
          emptyAction={emptyAction}
          compactBuckets
          groupBy={groupBy === "none" ? "stage" : groupBy}
        />
      )}
      {data && notionToolbar && layout === "gallery" && <BoardGrid items={visibleItems} onStage={onStage} emptyAction={emptyAction} />}
      {data && notionToolbar && layout === "list" && (
        <SimpleListView
          items={visibleItems}
          onStage={onStage}
          emptyAction={activePropFilters.length ? undefined : emptyAction}
          emptyTitle={activePropFilters.length ? t("view.filters_empty") : emptyTitle}
          emptyHint={activePropFilters.length ? t("view.filters_empty") : emptyHint}
        />
      )}
      {data && notionToolbar && layout === "table" && (
        <ListView
          items={visibleItems}
          onStage={onStage}
          groupBy={groupBy}
          simpleStatusGroups
          emptyAction={activePropFilters.length ? undefined : emptyAction}
          emptyTitle={activePropFilters.length ? t("view.filters_empty") : emptyTitle}
          emptyHint={activePropFilters.length ? undefined : emptyHint}
          assignees={assignees}
          propsVisible={effectivePropsVisible}
          hideEmptyGroups={hideEmptyGroups}
          hiddenGroups={hiddenGroups}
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
      {data && !notionToolbar && view === "kanban" && <KanbanBoard items={data.items} onStage={onStage} emptyAction={emptyAction} />}
      {data && !notionToolbar && view === "board" && <BoardGrid items={data.items} onStage={onStage} emptyAction={emptyAction} />}
      {data && !notionToolbar && view === "list" && (
        <ListView
          items={data.items}
          onStage={onStage}
          groupBy={groupBy}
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
      {data && !notionToolbar && view === "calendar" && <CalendarView items={data.items} />}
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
                      done={counts ? (counts.completed ?? m.task_approved) : m.task_approved}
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

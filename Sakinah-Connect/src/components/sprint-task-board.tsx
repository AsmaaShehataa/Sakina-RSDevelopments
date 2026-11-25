"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Crosshair,
  EyeOff,
  Hourglass,
  ListTodo,
  PlayCircle,
  Plus,
  Timer,
  Type,
  UserPlus,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { ApiError, invalidateAll, newKey, patch, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { BOARD_STAGES, PRIORITIES, type Priority, type Stage } from "@/lib/shared/constants";
import { fmtDate, isOverdueDate, taskNumber } from "@/lib/shared/format";
import { useSession, useToast } from "./providers";
import {
  applyBoardFilters,
  SprintBoardFilters,
  type BoardFilter,
} from "./sprint-board-filters";
import { openTask } from "./task-panel";
import { Avatar, Empty, ErrorState, Field, Modal, Spinner, StageMenu } from "./ui";

type BoardTask = {
  id: string;
  key: string;
  title: string;
  stage: Stage;
  priority: number;
  due_date: string | null;
  estimate_minutes: number | null;
  parent_task_id: string | null;
  parent_task_title?: string | null;
  parent_task_key?: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  collaborators?: { id: string; display_name: string }[];
  project_id: string | null;
  project_name: string | null;
  project_accessible?: boolean;
  sprint_id?: string | null;
  sprint_name?: string | null;
  effective_sprint_id?: string | null;
  sub_done: number;
  sub_total: number;
  subtasks?: { id: string; title: string; status: string }[];
  version: number;
  overdue?: boolean;
};

type BucketId = "todo" | "in_progress" | "complete";

type DraftRow = {
  title: string;
  projectId: string;
  assigneeId: string;
  priority: Priority;
  due: string;
  estimateHours: string;
  parentTaskId: string;
};

const emptyDraft = (): DraftRow => ({
  title: "",
  projectId: "",
  assigneeId: "",
  priority: 3,
  due: "",
  estimateHours: "",
  parentTaskId: "",
});

const BUCKET_STAGES: Record<BucketId, Stage[]> = {
  todo: ["todo"],
  in_progress: ["in_progress", "ready_for_review", "in_review", "needs_changes"],
  complete: ["successfully_done"],
};

function bucketFor(stage: Stage): BucketId {
  if (BUCKET_STAGES.complete.includes(stage)) return "complete";
  if (BUCKET_STAGES.in_progress.includes(stage)) return "in_progress";
  return "todo";
}

/** Notion-style estimate capsule: 01:00 Hour / 04:00 Hours / 00:15 Mins */
function formatEstimateCapsule(minutes: number | null | undefined, t: (k: string, v?: Record<string, string | number>) => string) {
  if (minutes == null || minutes <= 0) return null;
  if (minutes < 60) {
    const m = Math.round(minutes);
    return {
      label: t("sprint_board.estimate_mins", { mm: String(m).padStart(2, "0") }),
      tone: "mins" as const,
    };
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hh = String(h).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  const label =
    h === 1 && m === 0
      ? t("sprint_board.estimate_hour", { hh, mm })
      : t("sprint_board.estimate_hours", { hh, mm });
  return { label, tone: (h >= 3 ? "long" : "short") as "long" | "short" };
}

function parseEstimateHours(raw: string): number | null {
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

/** Urgency: Low 1 green · Medium 2 orange · High 3 red */
function UrgencyDots({
  value,
  locked,
  label,
  onChange,
}: {
  value: number;
  locked?: boolean;
  label: string;
  onChange?: (p: Priority) => void;
}) {
  const level: Priority = value >= 5 ? 5 : value <= 1 ? 1 : 3;
  const dots = level === 5 ? 3 : level === 3 ? 2 : 1;
  const tone = level === 5 ? "high" : level === 3 ? "medium" : "low";
  if (locked || !onChange) {
    return (
      <span className={`sprint-urgency tone-${tone}`} title={label} aria-label={label}>
        {Array.from({ length: dots }, (_, i) => (
          <span key={i} className="sprint-urgency-dot" />
        ))}
      </span>
    );
  }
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
            {p === 5 ? "High" : p === 1 ? "Low" : "Medium"}
          </option>
        ))}
      </select>
    </label>
  );
}

function CollaboratorsCell({
  task,
  roster,
  locked,
  t,
  onSave,
}: {
  task: BoardTask;
  roster: { id: string; display_name: string }[];
  locked?: boolean;
  t: (k: string, v?: Record<string, string | number>) => string;
  onSave: (ids: string[]) => void;
}) {
  const selected = (task.collaborators ?? []).map((c) => c.id);
  const options = roster.filter((m) => m.id !== task.assignee_id);
  if (locked) {
    return selected.length ? (
      <div className="sprint-collab-avatars" title={(task.collaborators ?? []).map((c) => c.display_name).join(", ")}>
        {(task.collaborators ?? []).slice(0, 3).map((c) => (
          <Avatar key={c.id} name={c.display_name} size={20} />
        ))}
        {selected.length > 3 ? <span className="muted tiny">+{selected.length - 3}</span> : null}
      </div>
    ) : (
      <span className="muted tiny">—</span>
    );
  }
  const collaborators = task.collaborators ?? [];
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

function minutesToClock(minutes: number | null | undefined): string {
  if (minutes == null || minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function EstimateCell({
  minutes,
  locked,
  onSave,
  t,
}: {
  minutes: number | null | undefined;
  locked?: boolean;
  onSave: (mins: number | null) => void;
  t: (k: string, v?: Record<string, string | number>) => string;
}) {
  const estimate = formatEstimateCapsule(minutes, t);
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
    const next = parseEstimateHours(draft);
    setEditing(false);
    if (next === (minutes ?? null)) return;
    onSave(next);
  };

  if (locked) {
    return (
      <span className={`sprint-estimate-cap${estimate ? ` is-${estimate.tone}` : " is-empty"}`}>
        <span className="sprint-estimate-cap-text">
          {estimate?.label ?? "—"}
        </span>
      </span>
    );
  }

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
        <span className="sprint-estimate-edit-suffix" aria-hidden>
          {t("sprint_board.estimate_unit")}
        </span>
      </span>
    );
  }

  return (
    <button
      type="button"
      className={`sprint-estimate-cap${estimate ? ` is-${estimate.tone}` : " is-empty"}`}
      title={t("sprint_board.estimate_hint")}
      aria-label={t("sprint_board.estimate")}
      onClick={() => setEditing(true)}
    >
      <span className="sprint-estimate-cap-text">
        {estimate?.label ?? t("sprint_board.estimate_empty")}
      </span>
    </button>
  );
}

export function SprintTaskBoard({
  sprintId,
  sprintName,
  projects,
  canCreate,
}: {
  sprintId: string;
  sprintName: string;
  projects: { id: string; name: string; key_prefix?: string }[];
  canCreate: boolean;
}) {
  const { t } = useT();
  const { session } = useSession();
  const { toast, error } = useToast();
  const router = useRouter();
  const tz = session?.workspace.timezone ?? "Africa/Cairo";
  const { data: sprintMeta } = useApi<{ members?: { id: string; display_name: string }[] }>(
    `/sprints/${encodeURIComponent(sprintId)}`,
  );
  const roster = useMemo(() => {
    const byId = new Map<string, { id: string; display_name: string }>();
    for (const m of session?.members ?? []) byId.set(m.id, { id: m.id, display_name: m.display_name });
    for (const m of sprintMeta?.members ?? []) byId.set(m.id, { id: m.id, display_name: m.display_name });
    return [...byId.values()].sort((a, b) => a.display_name.localeCompare(b.display_name));
  }, [session?.members, sprintMeta?.members]);

  const { data, error: err, loading, refresh } = useApi<{ items: BoardTask[]; total: number }>(
    `/tasks?sprint_id=${encodeURIComponent(sprintId)}&limit=500&sort=updated`,
  );

  const [openBuckets, setOpenBuckets] = useState<Record<BucketId, boolean>>({
    todo: true,
    in_progress: true,
    complete: true,
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [createBucket, setCreateBucket] = useState<BucketId>("todo");
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<BucketId, DraftRow>>({
    todo: emptyDraft(),
    in_progress: emptyDraft(),
    complete: emptyDraft(),
  });
  const [draftBusy, setDraftBusy] = useState<BucketId | null>(null);

  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [priority, setPriority] = useState<Priority>(3);
  const [due, setDue] = useState("");
  const [estimateHours, setEstimateHours] = useState("");
  const [parentTaskId, setParentTaskId] = useState("");
  const [filters, setFilters] = useState<BoardFilter[]>([]);
  const [stageBusyId, setStageBusyId] = useState<string | null>(null);

  const patchDraft = (bucket: BucketId, patch: Partial<DraftRow>) => {
    setDrafts((prev) => ({ ...prev, [bucket]: { ...prev[bucket], ...patch } }));
  };

  const items = data?.items ?? [];
  const childrenByParent = useMemo(() => {
    const m = new Map<string, BoardTask[]>();
    for (const task of items) {
      if (!task.parent_task_id) continue;
      const list = m.get(task.parent_task_id) ?? [];
      list.push(task);
      m.set(task.parent_task_id, list);
    }
    return m;
  }, [items]);
  const childCountByParent = useMemo(() => {
    const m = new Map<string, number>();
    for (const [id, kids] of childrenByParent) m.set(id, kids.length);
    return m;
  }, [childrenByParent]);
  const matchedIds = useMemo(() => {
    if (!filters.length) return null;
    const matched = applyBoardFilters(items, filters, childCountByParent);
    return new Set(matched.map((t) => t.id));
  }, [items, filters, childCountByParent]);
  const grouped = useMemo(() => {
    const g: Record<BucketId, BoardTask[]> = { todo: [], in_progress: [], complete: [] };
    // Notion-style: only root tasks sit in status groups; children nest under parents.
    for (const task of items) {
      if (task.parent_task_id) continue;
      if (matchedIds) {
        const kids = childrenByParent.get(task.id) ?? [];
        const visible = matchedIds.has(task.id) || kids.some((k) => matchedIds.has(k.id));
        if (!visible) continue;
      }
      g[bucketFor(task.stage)].push(task);
    }
    return g;
  }, [items, matchedIds, childrenByParent]);
  const visibleTaskCount = useMemo(() => {
    if (!matchedIds) return data?.total ?? items.length;
    let n = 0;
    for (const task of items) {
      if (matchedIds.has(task.id)) n += 1;
    }
    return n;
  }, [matchedIds, items, data?.total]);
  const parentOptions = useMemo(
    () =>
      items
        .filter((t) => !t.parent_task_id)
        .map((t) => ({ id: t.id, label: `${t.key} · ${t.title}` })),
    [items],
  );
  const visibleKids = (parentId: string) => {
    const kids = childrenByParent.get(parentId) ?? [];
    if (!matchedIds) return kids;
    if (matchedIds.has(parentId)) return kids;
    return kids.filter((k) => matchedIds.has(k.id));
  };
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const toggleParent = (id: string) =>
    setExpandedParents((prev) => ({ ...prev, [id]: !prev[id] }));

  // Auto-expand parents that gain sub-tasks so new overview items are visible.
  useEffect(() => {
    setExpandedParents((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [id, kids] of childrenByParent) {
        if (kids.length > 0 && next[id] === undefined) {
          next[id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [childrenByParent]);

  // When filters match nested children, expand those parents.
  useEffect(() => {
    if (!matchedIds) return;
    setExpandedParents((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [id, kids] of childrenByParent) {
        if (kids.some((k) => matchedIds.has(k.id)) && !next[id]) {
          next[id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [matchedIds, childrenByParent]);

  const resetForm = () => {
    setTitle("");
    setProjectId("");
    setAssigneeId("");
    setPriority(3);
    setDue("");
    setEstimateHours("");
    setParentTaskId("");
  };

  const openCreate = (bucket: BucketId = "todo", presetTitle = "") => {
    resetForm();
    if (presetTitle.trim()) setTitle(presetTitle.trim());
    setCreateBucket(bucket);
    setCreateOpen(true);
  };

  const createTask = async (body: Record<string, unknown>) => {
    const task = (await post("/tasks", body, newKey())) as BoardTask;
    if (createBucket === "in_progress" && task?.id) {
      try {
        await post(
          `/tasks/${task.id}/stage`,
          { to: "in_progress", expected_version: task.version },
          newKey(),
        );
      } catch {
        /* Keep in To-do if the stage move is blocked */
      }
    }
    toast(t("task.created", { key: task.key }), "success");
    invalidateAll();
    refresh();
    setCreateOpen(false);
    resetForm();
    return task;
  };

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    if (!projectId) {
      error(new ApiError(400, "validation", t("sprint_board.project_required")));
      return;
    }
    if (!assigneeId) {
      error(new ApiError(400, "validation", t("sprint_board.assignee_required")));
      return;
    }
    setBusy(true);
    try {
      await createTask({
        title: trimmed,
        project_id: projectId,
        sprint_id: sprintId,
        priority,
        assignee_id: assigneeId,
        due_date: due || null,
        estimate_minutes: parseEstimateHours(estimateHours),
        parent_task_id: parentTaskId || null,
      });
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const patchField = async (task: BoardTask, fields: Record<string, unknown>) => {
    try {
      await patch(`/tasks/${task.id}`, { expected_version: task.version, ...fields });
      invalidateAll();
      refresh();
    } catch (e) {
      error(e);
    }
  };

  const boardStageLabels: Partial<Record<Stage, string>> = {
    todo: t("sprint_board.stage.todo"),
    in_progress: t("sprint_board.stage.in_progress"),
    successfully_done: t("sprint_board.stage.completed"),
  };

  const meId = session?.me.id;
  const canChangeStatus = (task: BoardTask) => {
    if (!meId) return false;
    if (task.assignee_id) return task.assignee_id === meId;
    // Unassigned: allow managers / super admin to move until someone is assigned.
    return session?.me.role === "super_admin" || session?.me.role === "manager";
  };

  const changeStage = async (task: BoardTask, to: Stage) => {
    const fromBoard =
      task.stage === "todo"
        ? "todo"
        : task.stage === "successfully_done"
          ? "successfully_done"
          : "in_progress";
    if (to === fromBoard || to === task.stage || stageBusyId) return;
    if (!canChangeStatus(task)) {
      toast(t("sprint_board.status_assignee_only"), "error");
      return;
    }
    setStageBusyId(task.id);
    try {
      const body: Record<string, unknown> = { to, expected_version: task.version };
      // Leaving Completed requires a reopen note on the API.
      if (task.stage === "successfully_done") {
        body.note = t("sprint_board.stage.reopen_note");
      }
      await post(`/tasks/${task.id}/stage`, body, newKey());
      invalidateAll();
      refresh();
    } catch (e) {
      const err = e as ApiError;
      if (
        err.code === "owner_only_stage" ||
        err.code === "owner_only" ||
        err.code === "self_approval" ||
        err.code === "assignee_only_status" ||
        err.code === "assignee_required_for_status"
      ) {
        toast(err.message || t("sprint_board.status_assignee_only"), "error");
      } else if (err.code === "not_ready_for_review") {
        toast(t("task.ready_checklist_toast"), "info");
        openTask(router, task.key);
      } else {
        error(e);
      }
    } finally {
      setStageBusyId(null);
    }
  };

  const toggle = (id: BucketId) => setOpenBuckets((prev) => ({ ...prev, [id]: !prev[id] }));

  const submitDraft = async (bucket: BucketId) => {
    const draft = drafts[bucket];
    const trimmed = draft.title.trim();
    if (!trimmed || draftBusy) return;
    if (!draft.projectId) {
      error(new ApiError(400, "validation", t("sprint_board.project_required")));
      return;
    }
    if (!draft.assigneeId) {
      error(new ApiError(400, "validation", t("sprint_board.assignee_required")));
      return;
    }
    setDraftBusy(bucket);
    try {
      const task = (await post(
        "/tasks",
        {
          title: trimmed,
          project_id: draft.projectId,
          sprint_id: sprintId,
          priority: draft.priority,
          assignee_id: draft.assigneeId,
          due_date: draft.due || null,
          estimate_minutes: parseEstimateHours(draft.estimateHours),
          parent_task_id: draft.parentTaskId || null,
        },
        newKey(),
      )) as BoardTask;
      if (bucket === "in_progress" && task?.id) {
        try {
          await post(
            `/tasks/${task.id}/stage`,
            { to: "in_progress", expected_version: task.version },
            newKey(),
          );
        } catch {
          /* Keep in To-do if stage move is blocked */
        }
      }
      toast(t("task.created", { key: task.key }), "success");
      setDrafts((prev) => ({ ...prev, [bucket]: emptyDraft() }));
      setOpenBuckets((prev) => ({ ...prev, [bucket]: true }));
      invalidateAll();
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setDraftBusy(null);
    }
  };

  const attachProject = async (task: BoardTask, nextProjectId: string) => {
    if (!nextProjectId || task.project_id) return;
    try {
      await post(
        `/tasks/${task.id}/attach-project`,
        { expected_version: task.version, project_id: nextProjectId },
        newKey(),
      );
      invalidateAll();
      refresh();
    } catch (e) {
      error(e);
    }
  };

  const buckets: { id: BucketId; label: string }[] = [
    { id: "todo", label: t("sprint_board.bucket.todo") },
    { id: "in_progress", label: t("sprint_board.bucket.in_progress") },
    { id: "complete", label: t("sprint_board.bucket.complete") },
  ];

  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (err) return <ErrorState message={err.message} onRetry={refresh} />;

  return (
    <div className="sprint-board stack" style={{ gap: 8 }}>
      <div className="row gap8" style={{ alignItems: "center", flexWrap: "wrap" }}>
        <span className="muted small grow">{t("sprint_board.count", { n: visibleTaskCount })}</span>
        {canCreate && (
          <button type="button" className="btn" onClick={() => openCreate("todo")}>
            <Plus size={14} /> {t("sprint_board.new_task")}
          </button>
        )}
      </div>

      <SprintBoardFilters
        filters={filters}
        onChange={setFilters}
        assignees={roster}
        projects={projects}
        parentOptions={parentOptions}
        stages={[...BOARD_STAGES]}
      />

      {!items.length && !canCreate ? (
        <Empty title={t("sprint_board.empty")} hint={t("sprint_board.empty_hint")} />
      ) : !visibleTaskCount && filters.length ? (
        <Empty title={t("sprint_filter.no_results")} hint={t("sprint_filter.no_results_hint")} />
      ) : (
        buckets.map((b) => {
          const list = grouped[b.id];
          const open = openBuckets[b.id];
          const tone = b.id === "todo" ? "gray" : b.id === "in_progress" ? "amber" : "green";
          const StatusIcon = b.id === "todo" ? Circle : b.id === "in_progress" ? PlayCircle : CheckCircle2;
          return (
            <section key={b.id} className={`sprint-board-group tone-${tone}`}>
              <button
                type="button"
                className={`sprint-board-group-head tone-${tone}`}
                onClick={() => toggle(b.id)}
                aria-expanded={open}
              >
                <span className="sprint-board-group-chevron" aria-hidden>
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </span>
                <span className={`sprint-board-group-icon tone-${tone}`} aria-hidden>
                  <StatusIcon size={15} strokeWidth={2.25} />
                </span>
                <span className="sprint-board-group-bar">
                  <span className="sprint-board-group-title">{b.label}</span>
                  <span className="sprint-board-group-count">{list.length}</span>
                </span>
              </button>
              {open && (
                <>
                <div className="sprint-board-table-wrap">
                  <table className="sprint-board-table">
                    <colgroup>
                      <col className="sb-col-name" />
                      <col className="sb-col-assignee" />
                      <col className="sb-col-collab" />
                      <col className="sb-col-due" />
                      <col className="sb-col-estimate" />
                      <col className="sb-col-urgency" />
                      <col className="sb-col-project" />
                      <col className="sb-col-sprint" />
                      <col className="sb-col-subs" />
                      <col className="sb-col-status" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th className="sprint-board-th-name">
                          <span className="sprint-board-th">
                            <Type size={12} aria-hidden />
                            <span className="sprint-board-th-label">{t("task.title")}</span>
                          </span>
                        </th>
                        <th className="sprint-board-th-assignee">
                          <span className="sprint-board-th">
                            <Users size={12} aria-hidden />
                            <span className="sprint-board-th-label">{t("task.assignee")}</span>
                          </span>
                        </th>
                        <th className="sprint-board-th-collab">
                          <span className="sprint-board-th">
                            <UserPlus size={12} aria-hidden />
                            <span className="sprint-board-th-label">{t("task.collaborators")}</span>
                          </span>
                        </th>
                        <th className="sprint-board-th-due">
                          <span className="sprint-board-th">
                            <CalendarDays size={12} aria-hidden />
                            <span className="sprint-board-th-label">{t("task.due")}</span>
                          </span>
                        </th>
                        <th className="sprint-board-th-estimate">
                          <span className="sprint-board-th">
                            <Hourglass size={12} aria-hidden />
                            <span className="sprint-board-th-label">{t("sprint_board.estimate")}</span>
                          </span>
                        </th>
                        <th className="sprint-board-th-urgency">
                          <span className="sprint-board-th">
                            <Crosshair size={12} aria-hidden />
                            <span className="sprint-board-th-label">{t("task.urgency")}</span>
                          </span>
                        </th>
                        <th className="sprint-board-th-project">
                          <span className="sprint-board-th">
                            <span className="sprint-board-th-label">{t("task.project")}</span>
                          </span>
                        </th>
                        <th className="sprint-board-th-sprint">
                          <span className="sprint-board-th">
                            <Timer size={12} aria-hidden />
                            <span className="sprint-board-th-label">{t("task.sprint")}</span>
                          </span>
                        </th>
                        <th className="sprint-board-th-subs">
                          <span className="sprint-board-th">
                            <ListTodo size={12} aria-hidden />
                            <span className="sprint-board-th-label">{t("task.subtasks")}</span>
                          </span>
                        </th>
                        <th>
                          <span className="sprint-board-th">
                            <span className="sprint-board-th-label">{t("task.stage")}</span>
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.flatMap((task) => {
                          const kids = visibleKids(task.id);
                          const showKids = kids.length > 0 && !!expandedParents[task.id];
                          const rows: BoardTask[] = [task, ...(showKids ? kids : [])];
                          return rows.map((row) => {
                          const isChild = !!row.parent_task_id;
                          const overdue =
                            row.overdue || isOverdueDate(row.due_date, row.stage, tz);
                          const dueVal = row.due_date ? String(row.due_date).slice(0, 10) : "";
                          const locked = !!row.project_id && row.project_accessible === false;
                          const childCount = isChild
                            ? 0
                            : (matchedIds ? visibleKids(row.id).length : childrenByParent.get(row.id)?.length ?? 0);
                          const childDone = (childrenByParent.get(row.id) ?? []).filter(
                            (c) => c.stage === "successfully_done",
                          ).length;
                          return (
                            <tr
                              key={row.id}
                              className={`sprint-board-row${locked ? " is-locked" : ""}${isChild ? " is-child" : ""}`}
                            >
                              <td className="sprint-board-col-name">
                                <div
                                  className="sprint-board-name-cell"
                                  style={isChild ? { paddingInlineStart: 22 } : undefined}
                                >
                                  {!isChild && childCount > 0 ? (
                                    <button
                                      type="button"
                                      className="sprint-board-expand"
                                      aria-expanded={!!expandedParents[row.id]}
                                      aria-label={t("task.subtasks")}
                                      onClick={() => toggleParent(row.id)}
                                    >
                                      {expandedParents[row.id] ? (
                                        <ChevronDown size={14} />
                                      ) : (
                                        <ChevronRight size={14} />
                                      )}
                                    </button>
                                  ) : null}
                                  <span className="sprint-board-title" title={row.title}>
                                    {row.title}
                                  </span>
                                  {!locked && (
                                    <button
                                      type="button"
                                      className="task-hover-open sprint-board-open"
                                      onClick={() => openTask(router, row.key)}
                                    >
                                      {t("sprint_board.open")}
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="sprint-board-col-assignee" onClick={(e) => e.stopPropagation()}>
                                {locked ? (
                                  <span className="sprint-board-cell-control">
                                    {row.assignee_name ? <Avatar name={row.assignee_name} size={20} /> : null}
                                    <span className="ellipsis small">{row.assignee_name || t("task.unassigned")}</span>
                                  </span>
                                ) : (
                                  <label className="sprint-board-cell-control">
                                    {row.assignee_name ? <Avatar name={row.assignee_name} size={20} /> : null}
                                    <select
                                      className="sprint-board-select"
                                      value={row.assignee_id ?? ""}
                                      aria-label={t("task.assignee")}
                                      onChange={(e) => {
                                        const next = e.target.value || null;
                                        const collab = (row.collaborators ?? [])
                                          .map((c) => c.id)
                                          .filter((id) => id !== next);
                                        void patchField(row, {
                                          assignee_id: next,
                                          ...(next ? { collaborator_ids: collab } : {}),
                                        });
                                      }}
                                    >
                                      <option value="">{t("task.unassigned")}</option>
                                      {roster.map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {m.display_name}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                )}
                              </td>
                              <td className="sprint-board-col-collab" onClick={(e) => e.stopPropagation()}>
                                <CollaboratorsCell
                                  task={row}
                                  roster={roster}
                                  locked={locked}
                                  t={t}
                                  onSave={(ids) => void patchField(row, { collaborator_ids: ids })}
                                />
                              </td>
                              <td className="sprint-board-col-due" onClick={(e) => e.stopPropagation()}>
                                {locked ? (
                                  <span className={`sprint-due${overdue ? " is-overdue" : ""}${dueVal ? "" : " is-empty"}`}>
                                    <span className="sprint-due-label">{dueVal ? fmtDate(dueVal) : "—"}</span>
                                  </span>
                                ) : (
                                  <label className={`sprint-due${overdue ? " is-overdue" : ""}${dueVal ? "" : " is-empty"}`}>
                                    <span className="sprint-due-label">
                                      {dueVal ? fmtDate(dueVal) : "—"}
                                    </span>
                                    <input
                                      type="date"
                                      className="sprint-due-input"
                                      value={dueVal}
                                      aria-label={t("task.due")}
                                      onChange={(e) => patchField(row, { due_date: e.target.value || null })}
                                    />
                                  </label>
                                )}
                              </td>
                              <td className="sprint-board-col-estimate" onClick={(e) => e.stopPropagation()}>
                                <EstimateCell
                                  minutes={row.estimate_minutes}
                                  locked={locked}
                                  t={t}
                                  onSave={(mins) => void patchField(row, { estimate_minutes: mins })}
                                />
                              </td>
                              <td className="sprint-board-col-urgency" onClick={(e) => e.stopPropagation()}>
                                <UrgencyDots
                                  value={Number(row.priority)}
                                  locked={locked}
                                  label={t(`urgency.${row.priority === 5 ? 5 : row.priority <= 1 ? 1 : 3}`)}
                                  onChange={(p) => void patchField(row, { priority: p })}
                                />
                              </td>
                              <td className="sprint-board-col-project" onClick={(e) => e.stopPropagation()}>
                                {locked ? (
                                  <span className="sprint-project-no-access" title={t("sprint_board.no_access_hint")}>
                                    <EyeOff size={14} aria-hidden />
                                    {t("sprint_board.no_access")}
                                  </span>
                                ) : row.project_name ? (
                                  <span className="ellipsis small" title={row.project_name}>
                                    {row.project_name}
                                  </span>
                                ) : (
                                  <select
                                    className="sprint-board-select"
                                    value=""
                                    aria-label={t("task.project")}
                                    onChange={(e) => {
                                      const v = e.target.value;
                                      if (v) void attachProject(row, v);
                                    }}
                                  >
                                    <option value="">{t("sprint_board.pick_project")}</option>
                                    {projects.map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.name}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </td>
                              <td className="sprint-board-col-sprint">
                                <span className="ellipsis small" title={row.sprint_name ?? sprintName}>
                                  {row.sprint_name || sprintName || "—"}
                                </span>
                              </td>
                              <td className="sprint-board-col-subs">
                                {!isChild && childCount > 0 ? (
                                  <span className="mono tiny" title={`${childDone}/${childCount}`}>
                                    {childCount}
                                  </span>
                                ) : (
                                  <span className="muted tiny">—</span>
                                )}
                              </td>
                              <td
                                className="sprint-board-col-status"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {locked || !canChangeStatus(row) ? (
                                  <span
                                    className={`stage-btn ${
                                      row.stage === "successfully_done"
                                        ? "green"
                                        : row.stage === "todo"
                                          ? "gray"
                                          : "amber"
                                    } compact`}
                                    title={
                                      locked
                                        ? t(`stage.${row.stage}`)
                                        : t("sprint_board.status_assignee_only")
                                    }
                                  >
                                    {boardStageLabels[
                                      row.stage === "successfully_done"
                                        ? "successfully_done"
                                        : row.stage === "todo"
                                          ? "todo"
                                          : "in_progress"
                                    ] ?? t(`stage.${row.stage}`)}
                                  </span>
                                ) : (
                                  <StageMenu
                                    stage={row.stage}
                                    role={session?.me.role ?? "employee"}
                                    pending={stageBusyId === row.id}
                                    compact
                                    fixed
                                    freeMove
                                    stages={BOARD_STAGES}
                                    labels={boardStageLabels}
                                    onSelect={(to) => void changeStage(row, to)}
                                  />
                                )}
                              </td>
                            </tr>
                          );
                          });
                        })}
                      {canCreate && (() => {
                        const draft = drafts[b.id];
                        const creating = draftBusy === b.id;
                        const canSubmit =
                          !!draft.title.trim() && !!draft.projectId && !!draft.assigneeId && !creating;
                        return (
                          <tr className="sprint-board-row sprint-board-draft-row">
                            <td className="sprint-board-col-name">
                              <div className="sprint-board-name-cell">
                                <Plus size={14} className="sprint-board-draft-plus" aria-hidden />
                                <input
                                  className="sprint-board-draft-title"
                                  value={draft.title}
                                  onChange={(e) => patchDraft(b.id, { title: e.target.value })}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      void submitDraft(b.id);
                                    }
                                  }}
                                  placeholder={t("sprint_board.new_task")}
                                  disabled={creating}
                                  aria-label={t("task.title")}
                                  maxLength={160}
                                  autoComplete="off"
                                />
                                <button
                                  type="button"
                                  className="sprint-board-draft-submit"
                                  disabled={!canSubmit}
                                  onClick={() => void submitDraft(b.id)}
                                >
                                  {creating ? <Spinner size={12} /> : t("sprint_board.create")}
                                </button>
                              </div>
                            </td>
                            <td className="sprint-board-col-assignee" onClick={(e) => e.stopPropagation()}>
                              <label className="sprint-board-cell-control">
                                <select
                                  className="sprint-board-select"
                                  value={draft.assigneeId}
                                  aria-label={t("task.assignee")}
                                  disabled={creating}
                                  onChange={(e) => patchDraft(b.id, { assigneeId: e.target.value })}
                                >
                                  <option value="">{t("task.unassigned")}</option>
                                  {roster.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.display_name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </td>
                            <td className="sprint-board-col-collab">
                              <span className="muted tiny">—</span>
                            </td>
                            <td className="sprint-board-col-due" onClick={(e) => e.stopPropagation()}>
                              <label className={`sprint-due${draft.due ? "" : " is-empty"}`}>
                                <span className="sprint-due-label">
                                  {draft.due ? fmtDate(draft.due) : "—"}
                                </span>
                                <input
                                  type="date"
                                  className="sprint-due-input"
                                  value={draft.due}
                                  disabled={creating}
                                  aria-label={t("task.due")}
                                  onChange={(e) => patchDraft(b.id, { due: e.target.value })}
                                />
                              </label>
                            </td>
                            <td className="sprint-board-col-estimate" onClick={(e) => e.stopPropagation()}>
                              <input
                                className="sprint-board-select"
                                type="text"
                                inputMode="decimal"
                                value={draft.estimateHours}
                                disabled={creating}
                                placeholder={t("sprint_board.estimate_empty")}
                                aria-label={t("sprint_board.estimate")}
                                onChange={(e) => patchDraft(b.id, { estimateHours: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void submitDraft(b.id);
                                  }
                                }}
                              />
                            </td>
                            <td className="sprint-board-col-urgency" onClick={(e) => e.stopPropagation()}>
                              <UrgencyDots
                                value={draft.priority}
                                label={t(`urgency.${draft.priority}`)}
                                onChange={(p) => patchDraft(b.id, { priority: p })}
                              />
                            </td>
                            <td className="sprint-board-col-project" onClick={(e) => e.stopPropagation()}>
                              <select
                                className="sprint-board-select"
                                value={draft.projectId}
                                disabled={creating}
                                aria-label={t("task.project")}
                                onChange={(e) => patchDraft(b.id, { projectId: e.target.value })}
                              >
                                <option value="">{t("sprint_board.pick_project")}</option>
                                {projects.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="sprint-board-col-sprint">
                              <span className="ellipsis small">{sprintName}</span>
                            </td>
                            <td className="sprint-board-col-subs">
                              <span className="muted tiny">—</span>
                            </td>
                            <td className="sprint-board-col-status">
                              <span
                                className={`stage-btn ${
                                  b.id === "complete" ? "green" : b.id === "in_progress" ? "amber" : "gray"
                                } compact`}
                              >
                                {b.id === "complete"
                                  ? t("sprint_board.stage.completed")
                                  : b.id === "in_progress"
                                    ? t("sprint_board.stage.in_progress")
                                    : t("sprint_board.stage.todo")}
                              </span>
                            </td>
                          </tr>
                        );
                      })()}
                      {!list.length && !canCreate ? (
                        <tr className="sprint-board-empty-row">
                          <td colSpan={10}>
                            <span className="muted small">{t("sprint_board.group_empty")}</span>
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </section>
          );
        })
      )}

      <Modal open={createOpen} onClose={() => !busy && setCreateOpen(false)} title={t("sprint_board.new_task")} wide>
        <form onSubmit={submitCreate}>
          <Field label={t("task.title")} required>
            <input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus maxLength={160} />
          </Field>
          <Field label={t("task.project")} required hint={t("sprint_board.from_project_hint")}>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} required>
              <option value="">{t("sprint_board.pick_project")}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="meta-grid">
            <Field label={t("task.assignee")} required>
              <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} required>
                <option value="">{t("task.unassigned")}</option>
                {roster.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("task.urgency")} required>
              <select value={priority} onChange={(e) => setPriority(Number(e.target.value) as Priority)}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t(`urgency.${p}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("task.due")}>
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </Field>
            <Field label={t("sprint_board.estimate")} hint={t("sprint_board.estimate_hint")}>
              <input
                type="text"
                inputMode="decimal"
                value={estimateHours}
                onChange={(e) => setEstimateHours(e.target.value)}
                placeholder="01:00"
              />
            </Field>
          </div>
          <Field label={t("sprint_board.parent")} hint={t("sprint_board.parent_hint")}>
            <select value={parentTaskId} onChange={(e) => setParentTaskId(e.target.value)}>
              <option value="">{t("sprint_board.no_parent")}</option>
              {items.map((task) => (
                <option key={task.id} value={task.id}>
                  {taskNumber(task.key)} · {task.title}
                </option>
              ))}
            </select>
          </Field>
          <div className="row end gap8" style={{ marginTop: 12 }}>
            <button type="button" className="btn" disabled={busy} onClick={() => setCreateOpen(false)}>
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="btn primary"
              disabled={busy || !title.trim() || !projectId || !assigneeId}
            >
              {t("sprint_board.create")}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

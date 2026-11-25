"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  CircleDot,
  FolderKanban,
  Hourglass,
  ListTodo,
  Plus,
  Search,
  Target,
  Type,
  User,
  X,
} from "lucide-react";
import { useT } from "@/lib/client/i18n";
import { PRIORITIES, type Priority, type Stage } from "@/lib/shared/constants";

export type FilterField =
  | "title"
  | "assignee"
  | "due"
  | "estimate"
  | "parent"
  | "priority"
  | "project"
  | "status"
  | "subtasks";

export type BoardFilter = {
  id: string;
  field: FilterField;
  op: string;
  value: string;
};

export type FilterableTask = {
  id: string;
  title: string;
  stage: Stage;
  priority: number;
  due_date: string | null;
  estimate_minutes: number | null;
  parent_task_id: string | null;
  parent_task_key?: string | null;
  parent_task_title?: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  project_id: string | null;
  project_name: string | null;
};

const FIELD_META: {
  field: FilterField;
  icon: typeof Type;
  labelKey: string;
}[] = [
  { field: "title", icon: Type, labelKey: "sprint_filter.field.title" },
  { field: "assignee", icon: User, labelKey: "sprint_filter.field.assignee" },
  { field: "due", icon: CalendarDays, labelKey: "sprint_filter.field.due" },
  { field: "estimate", icon: Hourglass, labelKey: "sprint_filter.field.estimate" },
  { field: "parent", icon: ArrowUpRight, labelKey: "sprint_filter.field.parent" },
  { field: "priority", icon: Target, labelKey: "sprint_filter.field.urgency" },
  { field: "project", icon: FolderKanban, labelKey: "sprint_filter.field.project" },
  { field: "status", icon: CircleDot, labelKey: "sprint_filter.field.status" },
  { field: "subtasks", icon: ListTodo, labelKey: "sprint_filter.field.subtasks" },
];

const OPS: Record<FilterField, { op: string; labelKey: string }[]> = {
  title: [
    { op: "contains", labelKey: "sprint_filter.op.contains" },
    { op: "does_not_contain", labelKey: "sprint_filter.op.does_not_contain" },
    { op: "is", labelKey: "sprint_filter.op.is" },
    { op: "is_empty", labelKey: "sprint_filter.op.is_empty" },
    { op: "is_not_empty", labelKey: "sprint_filter.op.is_not_empty" },
  ],
  assignee: [
    { op: "is", labelKey: "sprint_filter.op.is" },
    { op: "is_not", labelKey: "sprint_filter.op.is_not" },
    { op: "is_empty", labelKey: "sprint_filter.op.is_empty" },
    { op: "is_not_empty", labelKey: "sprint_filter.op.is_not_empty" },
  ],
  due: [
    { op: "is", labelKey: "sprint_filter.op.on" },
    { op: "before", labelKey: "sprint_filter.op.before" },
    { op: "after", labelKey: "sprint_filter.op.after" },
    { op: "is_empty", labelKey: "sprint_filter.op.is_empty" },
    { op: "is_not_empty", labelKey: "sprint_filter.op.is_not_empty" },
  ],
  estimate: [
    { op: "eq", labelKey: "sprint_filter.op.equals" },
    { op: "gt", labelKey: "sprint_filter.op.greater" },
    { op: "lt", labelKey: "sprint_filter.op.less" },
    { op: "is_empty", labelKey: "sprint_filter.op.is_empty" },
    { op: "is_not_empty", labelKey: "sprint_filter.op.is_not_empty" },
  ],
  parent: [
    { op: "is", labelKey: "sprint_filter.op.is" },
    { op: "is_not", labelKey: "sprint_filter.op.is_not" },
    { op: "is_empty", labelKey: "sprint_filter.op.is_empty" },
    { op: "is_not_empty", labelKey: "sprint_filter.op.is_not_empty" },
  ],
  priority: [
    { op: "is", labelKey: "sprint_filter.op.is" },
    { op: "is_not", labelKey: "sprint_filter.op.is_not" },
  ],
  project: [
    { op: "is", labelKey: "sprint_filter.op.is" },
    { op: "is_not", labelKey: "sprint_filter.op.is_not" },
    { op: "is_empty", labelKey: "sprint_filter.op.is_empty" },
    { op: "is_not_empty", labelKey: "sprint_filter.op.is_not_empty" },
  ],
  status: [
    { op: "is", labelKey: "sprint_filter.op.is" },
    { op: "is_not", labelKey: "sprint_filter.op.is_not" },
  ],
  subtasks: [
    { op: "has", labelKey: "sprint_filter.op.has_subtasks" },
    { op: "none", labelKey: "sprint_filter.op.no_subtasks" },
    { op: "eq", labelKey: "sprint_filter.op.equals" },
    { op: "gt", labelKey: "sprint_filter.op.greater" },
    { op: "lt", labelKey: "sprint_filter.op.less" },
  ],
};

function defaultOp(field: FilterField) {
  return OPS[field][0].op;
}

function needsValue(op: string) {
  return !["is_empty", "is_not_empty", "has", "none"].includes(op);
}

function hoursToMinutes(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 60);
}

export function applyBoardFilters(
  tasks: FilterableTask[],
  filters: BoardFilter[],
  childCountByParent: Map<string, number>,
): FilterableTask[] {
  if (!filters.length) return tasks;
  return tasks.filter((task) =>
    filters.every((f) => {
      const op = f.op;
      const val = f.value;
      switch (f.field) {
        case "title": {
          const title = task.title.toLowerCase();
          const q = val.trim().toLowerCase();
          if (op === "is_empty") return !task.title.trim();
          if (op === "is_not_empty") return !!task.title.trim();
          if (op === "is") return title === q;
          if (op === "contains") return !q || title.includes(q);
          if (op === "does_not_contain") return !q || !title.includes(q);
          return true;
        }
        case "assignee": {
          if (op === "is_empty") return !task.assignee_id;
          if (op === "is_not_empty") return !!task.assignee_id;
          if (op === "is") return task.assignee_id === val;
          if (op === "is_not") return task.assignee_id !== val;
          return true;
        }
        case "due": {
          const due = task.due_date ? String(task.due_date).slice(0, 10) : "";
          if (op === "is_empty") return !due;
          if (op === "is_not_empty") return !!due;
          if (!val) return true;
          if (op === "is") return due === val;
          if (op === "before") return !!due && due < val;
          if (op === "after") return !!due && due > val;
          return true;
        }
        case "estimate": {
          const mins = task.estimate_minutes;
          if (op === "is_empty") return mins == null || mins <= 0;
          if (op === "is_not_empty") return mins != null && mins > 0;
          const target = hoursToMinutes(val);
          if (target == null) return true;
          const cur = mins ?? 0;
          if (op === "eq") return cur === target;
          if (op === "gt") return cur > target;
          if (op === "lt") return cur < target;
          return true;
        }
        case "parent": {
          if (op === "is_empty") return !task.parent_task_id;
          if (op === "is_not_empty") return !!task.parent_task_id;
          if (op === "is") return task.parent_task_id === val;
          if (op === "is_not") return task.parent_task_id !== val;
          return true;
        }
        case "priority": {
          const p = Number(val);
          if (op === "is") return task.priority === p;
          if (op === "is_not") return task.priority !== p;
          return true;
        }
        case "project": {
          if (op === "is_empty") return !task.project_id;
          if (op === "is_not_empty") return !!task.project_id;
          if (op === "is") return task.project_id === val;
          if (op === "is_not") return task.project_id !== val;
          return true;
        }
        case "status": {
          if (op === "is") return task.stage === val;
          if (op === "is_not") return task.stage !== val;
          return true;
        }
        case "subtasks": {
          const n = childCountByParent.get(task.id) ?? 0;
          if (op === "has") return n > 0;
          if (op === "none") return n === 0;
          const target = Number(val);
          if (!Number.isFinite(target)) return true;
          if (op === "eq") return n === target;
          if (op === "gt") return n > target;
          if (op === "lt") return n < target;
          return true;
        }
        default:
          return true;
      }
    }),
  );
}

type Props = {
  filters: BoardFilter[];
  onChange: (next: BoardFilter[]) => void;
  assignees: { id: string; display_name: string }[];
  projects: { id: string; name: string }[];
  parentOptions: { id: string; label: string }[];
  stages: Stage[];
};

export function SprintBoardFilters({
  filters,
  onChange,
  assignees,
  projects,
  parentOptions,
  stages,
}: Props) {
  const { t } = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuOpen]);

  useEffect(() => {
    if (menuOpen) {
      setQuery("");
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [menuOpen]);

  const fieldOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FIELD_META.filter((f) => !q || t(f.labelKey).toLowerCase().includes(q));
  }, [query, t]);

  const addFilter = (field: FilterField) => {
    const id = `${field}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onChange([...filters, { id, field, op: defaultOp(field), value: "" }]);
    setMenuOpen(false);
  };

  const patchFilter = (id: string, patch: Partial<BoardFilter>) => {
    onChange(filters.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const removeFilter = (id: string) => onChange(filters.filter((f) => f.id !== id));

  const fieldLabel = (field: FilterField) => t(FIELD_META.find((f) => f.field === field)!.labelKey);

  return (
    <div className="sprint-filters" ref={rootRef}>
      <div className="sprint-filters-row">
        {filters.map((f) => {
          const ops = OPS[f.field];
          const showValue = needsValue(f.op);
          return (
            <div key={f.id} className="sprint-filter-chip">
              <span className="sprint-filter-chip-field">{fieldLabel(f.field)}</span>
              <select
                className="sprint-filter-chip-op"
                value={f.op}
                aria-label={t("sprint_filter.operator")}
                onChange={(e) => {
                  const op = e.target.value;
                  patchFilter(f.id, { op, value: needsValue(op) ? f.value : "" });
                }}
              >
                {ops.map((o) => (
                  <option key={o.op} value={o.op}>
                    {t(o.labelKey)}
                  </option>
                ))}
              </select>
              {showValue ? (
                <FilterValueInput
                  filter={f}
                  assignees={assignees}
                  projects={projects}
                  parentOptions={parentOptions}
                  stages={stages}
                  t={t}
                  onChange={(value) => patchFilter(f.id, { value })}
                />
              ) : null}
              <button
                type="button"
                className="sprint-filter-chip-remove"
                aria-label={t("common.delete")}
                onClick={() => removeFilter(f.id)}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}

        <div className="sprint-filter-add-wrap">
          <button
            type="button"
            className={`sprint-filter-add${menuOpen ? " is-open" : ""}`}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <Plus size={14} aria-hidden />
            {t("sprint_filter.add")}
          </button>
          {menuOpen && (
            <div className="sprint-filter-menu" role="listbox" aria-label={t("sprint_filter.add")}>
              <div className="sprint-filter-menu-search">
                <Search size={14} aria-hidden />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("sprint_filter.search")}
                  aria-label={t("sprint_filter.search")}
                />
              </div>
              <div className="sprint-filter-menu-list">
                {fieldOptions.map((opt) => (
                  <button
                    key={opt.field}
                    type="button"
                    className="sprint-filter-menu-item"
                    role="option"
                    onClick={() => addFilter(opt.field)}
                  >
                    <opt.icon size={14} aria-hidden />
                    <span>{t(opt.labelKey)}</span>
                  </button>
                ))}
                {!fieldOptions.length && (
                  <div className="sprint-filter-menu-empty muted small">{t("sprint_filter.no_matches")}</div>
                )}
              </div>
            </div>
          )}
        </div>

        {filters.length > 0 && (
          <button type="button" className="sprint-filter-clear" onClick={() => onChange([])}>
            {t("sprint_filter.clear")}
          </button>
        )}
      </div>
    </div>
  );
}

function FilterValueInput({
  filter,
  assignees,
  projects,
  parentOptions,
  stages,
  t,
  onChange,
}: {
  filter: BoardFilter;
  assignees: { id: string; display_name: string }[];
  projects: { id: string; name: string }[];
  parentOptions: { id: string; label: string }[];
  stages: Stage[];
  t: (k: string, v?: Record<string, string | number>) => string;
  onChange: (value: string) => void;
}) {
  switch (filter.field) {
    case "title":
      return (
        <input
          className="sprint-filter-chip-value"
          value={filter.value}
          placeholder={t("sprint_filter.value_ph")}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "assignee":
      return (
        <select className="sprint-filter-chip-value" value={filter.value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t("sprint_filter.pick")}</option>
          {assignees.map((a) => (
            <option key={a.id} value={a.id}>
              {a.display_name}
            </option>
          ))}
        </select>
      );
    case "due":
      return (
        <input
          type="date"
          className="sprint-filter-chip-value"
          value={filter.value}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "estimate":
    case "subtasks":
      return (
        <input
          type="number"
          min={0}
          step={filter.field === "estimate" ? 0.25 : 1}
          className="sprint-filter-chip-value is-num"
          value={filter.value}
          placeholder={filter.field === "estimate" ? t("sprint_filter.hours_ph") : t("sprint_filter.count_ph")}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "parent":
      return (
        <select className="sprint-filter-chip-value" value={filter.value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t("sprint_filter.pick")}</option>
          {parentOptions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      );
    case "priority":
      return (
        <select className="sprint-filter-chip-value" value={filter.value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t("sprint_filter.pick")}</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {t(`urgency.${p as Priority}`)}
            </option>
          ))}
        </select>
      );
    case "project":
      return (
        <select className="sprint-filter-chip-value" value={filter.value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t("sprint_filter.pick")}</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      );
    case "status":
      return (
        <select className="sprint-filter-chip-value" value={filter.value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t("sprint_filter.pick")}</option>
          {stages.map((s) => (
            <option key={s} value={s}>
              {t(`stage.${s}`)}
            </option>
          ))}
        </select>
      );
    default:
      return null;
  }
}

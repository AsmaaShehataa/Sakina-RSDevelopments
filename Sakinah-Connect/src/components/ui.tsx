"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Lock, X } from "lucide-react";
import { initials } from "@/lib/shared/format";
import { BOARD_STAGES, STAGES, TRANSITIONS, type Stage } from "@/lib/shared/constants";
import { useT } from "@/lib/client/i18n";

// ------------------------------------------------------------------ small pieces
const AVATAR_TONES = ["#D6EFE0", "#E4F0C9", "#FBEBC8", "#E6E3F6", "#F8DDDA", "#DCE9F5"];
export function Avatar({ name, size = 24, owner = false }: { name?: string | null; size?: number; owner?: boolean }) {
  const label = name ?? "";
  const tone = owner ? "#1F7A4F" : AVATAR_TONES[[...label].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length];
  return (
    <span className="avatar" title={label} style={{ width: size, height: size, background: tone, color: owner ? "#fff" : "#2C3A2F", fontSize: Math.max(9, size * 0.4) }} aria-label={label}>
      {label ? initials(label) : "–"}
    </span>
  );
}

export function Chip({ tone = "gray", children, title }: { tone?: "gray" | "green" | "amber" | "red" | "purple" | "blue" | "lime"; children: ReactNode; title?: string }) {
  return (
    <span className={`chip ${tone}`} title={title}>
      {children}
    </span>
  );
}

/** Board status colors: To-do grey · In progress light yellow · Complete green. */
export const STAGE_TONE: Record<Stage, "gray" | "amber" | "green" | "purple" | "red" | "lime"> = {
  todo: "gray",
  in_progress: "amber",
  ready_for_review: "amber",
  in_review: "amber",
  needs_changes: "red",
  successfully_done: "green",
};
export function StageChip({ stage }: { stage: Stage }) {
  const { t } = useT();
  return (
    <span className={`chip ${STAGE_TONE[stage]} stage-chip stage-${stage}`}>
      {t(`stage.${stage}`)}
    </span>
  );
}
/** Three-dot priority indicator (5 High / 3 Medium / 1 Low). */
export function PriorityChip({ priority, compact = false }: { priority: string | number; compact?: boolean }) {
  const { t } = useT();
  const n = typeof priority === "number" ? priority : priority === "high" || priority === "urgent" ? 5 : priority === "low" ? 1 : Number(priority) || 3;
  const tone = n === 5 ? "red" : n === 1 ? "green" : "amber";
  const label = t(`priority.${n}`);
  return (
    <Chip tone={tone as any} title={label}>
      <span aria-label={label} className="priority-dots" style={{ letterSpacing: 1 }}>
        <span style={{ fontWeight: 800, color: n === 5 ? "#b42318" : n === 1 ? "#027a48" : "#b54708" }} aria-hidden>
          •••
        </span>
        {!compact && <span style={{ marginInlineStart: 6 }}>{label}</span>}
      </span>
    </Chip>
  );
}

export function Spinner({ size = 14 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} role="status" aria-label="Loading" />;
}

export function Empty({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <div className="empty-title">{title}</div>
      {hint && <div className="muted small">{hint}</div>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useT();
  return (
    <div className="empty" role="alert">
      <div className="empty-title">{message}</div>
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}

/** Thin segmented progress. Up to 12 children: one segment each. Above 12: 12 normalised segments. */
export function SegmentedProgress({ done, total }: { done: number; total: number }) {
  const { t } = useT();
  if (total === 0) return <span className="muted small">{t("progress.no_subtasks")}</span>;
  const segs = Math.min(total, 12);
  const per = total / segs;
  return (
    <div className="seg-progress" role="img" aria-label={t("progress.subtasks_done", { done, total })}>
      {Array.from({ length: segs }, (_, i) => {
        const fill = Math.max(0, Math.min(1, (done - i * per) / per));
        return (
          <span key={i} className="seg">
            <span style={{ width: `${fill * 100}%` }} />
          </span>
        );
      })}
    </div>
  );
}

export function ProgressLine({ done, total, thick = false }: { done: number; total: number; thick?: boolean }) {
  if (!total) return null;
  const pct = Math.round((done / total) * 100);
  return (
    <div
      className={`pline${thick ? " thick" : ""}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={`${pct}%`}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export type StageCounts = Partial<Record<Stage, number>> & { total?: number };

export function normalizeStageCounts(input?: StageCounts | null, fallbackTotal = 0, fallbackDone = 0): Record<Stage, number> {
  const out = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
  if (input) {
    for (const s of STAGES) out[s] = Math.max(0, Number(input[s] ?? 0) || 0);
  }
  const sum = STAGES.reduce((a, s) => a + out[s], 0);
  if (sum === 0 && fallbackTotal > 0) {
    out.successfully_done = Math.max(0, Math.min(fallbackDone, fallbackTotal));
    out.todo = Math.max(0, fallbackTotal - out.successfully_done);
  }
  return out;
}

export function taskProgressParts(done: number, total: number) {
  const safeTotal = Math.max(0, total);
  const finished = Math.max(0, Math.min(done, safeTotal));
  const left = Math.max(0, safeTotal - finished);
  const pct = safeTotal ? Math.round((finished / safeTotal) * 100) : 0;
  return { finished, left, pct, total: safeTotal };
}

/** Plain-language summary: Finished X · Uncompleted Y · Z% */
export function taskProgressLabel(
  t: (k: string, vars?: Record<string, string | number>) => string,
  done: number,
  total: number,
) {
  if (!total) return t("progress.no_tasks_yet");
  const { finished, left, pct } = taskProgressParts(done, total);
  return t("progress.summary", { done: finished, left, pct });
}

/** Colored pipeline bar mirroring To Do → Successfully Done. */
export function StageProgressLine({
  counts,
  thick = false,
  total,
  done,
}: {
  counts?: StageCounts | null;
  thick?: boolean;
  total?: number;
  done?: number;
}) {
  const { t } = useT();
  const by = normalizeStageCounts(counts, total ?? 0, done ?? 0);
  const sum = STAGES.reduce((a, s) => a + by[s], 0);
  if (!sum) return null;
  const title = STAGES.filter((s) => by[s] > 0)
    .map((s) => `${t(`stage.${s}`)} ${by[s]}`)
    .join(" · ");
  const finished = by.successfully_done;
  const pct = Math.round((finished / sum) * 100);
  return (
    <div
      className={`stage-pline${thick ? " thick" : ""}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={title}
      title={title}
    >
      {STAGES.map((s) =>
        by[s] > 0 ? (
          <span key={s} className={`stage-pline-seg stage-${s}`} style={{ flex: `${by[s]} 1 0` }} />
        ) : null,
      )}
    </div>
  );
}

/** Finished / Uncompleted / % plus stage-colored progress bar. */
export function TaskProgress({
  done,
  total,
  counts,
  thick = false,
  compact = false,
}: {
  done?: number;
  total?: number;
  counts?: StageCounts | null;
  thick?: boolean;
  compact?: boolean;
}) {
  const { t } = useT();
  const by = normalizeStageCounts(counts, total ?? 0, done ?? 0);
  const sum = STAGES.reduce((a, s) => a + by[s], 0) || total || 0;
  if (!sum) {
    return <div className={`task-progress${compact ? " is-compact" : ""}`}>{t("progress.no_tasks_yet")}</div>;
  }
  const finished = done ?? by.successfully_done;
  const { left, pct } = taskProgressParts(finished, sum);
  return (
    <div className={`task-progress${compact ? " is-compact" : ""}`}>
      <div className="task-progress-stats" title={t("progress.summary", { done: finished, left, pct })}>
        <span className="task-progress-stat is-done">
          <span className="task-progress-k">{t("progress.finished")}</span>
          <span className="task-progress-v">{finished}</span>
        </span>
        <span className="task-progress-sep" aria-hidden>
          ·
        </span>
        <span className="task-progress-stat is-left">
          <span className="task-progress-k">{t("progress.uncompleted")}</span>
          <span className="task-progress-v">{left}</span>
        </span>
        <span className="task-progress-sep" aria-hidden>
          ·
        </span>
        <span className="task-progress-pct">{t("progress.pct", { pct })}</span>
      </div>
      <StageProgressLine counts={by} thick={thick} />
    </div>
  );
}

export function Field({ label, children, error, hint, required }: { label: string; children: ReactNode; error?: string; hint?: string; required?: boolean }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && <span className="req"> *</span>}
      </label>
      <div data-fieldid={id}>{children}</div>
      {hint && !error && <div className="hint">{hint}</div>}
      {error && (
        <div className="field-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ focus management helpers
function useFocusTrap(active: boolean, ref: React.RefObject<HTMLElement | null>, onEscape: () => void) {
  useEffect(() => {
    if (!active) return;
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusables = () => Array.from(node?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])') ?? []);
    if (node && !node.contains(document.activeElement)) (node.querySelector<HTMLElement>("[autofocus],input,textarea,select") ?? focusables()[0] ?? node)?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onEscape();
      } else if (e.key === "Tab" && node) {
        const f = focusables();
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}

export function Modal({ open, onClose, title, subtitle, children, small, wide }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode; small?: boolean; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useT();
  const tid = useId();
  useFocusTrap(open, ref, onClose);
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`modal${small ? " small" : ""}${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={tid}>
        <div className="modal-head">
          <div>
            <h2 id={tid}>{title}</h2>
            {subtitle && <div className="muted small">{subtitle}</div>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t("common.close")}>
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ popover menu
export type MenuItem = {
  key: string;
  label?: ReactNode;
  onSelect?: () => void;
  disabled?: boolean;
  hint?: string;
  danger?: boolean;
  checked?: boolean;
  icon?: ReactNode;
  lock?: boolean;
  separator?: boolean;
};

export function Menu({
  trigger,
  items,
  align = "end",
  label,
  className,
  fixed = false,
}: {
  trigger: ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  label: string;
  className?: string;
  /** Escape overflow:hidden parents (e.g. sprint board table cells). */
  fixed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [fixedPos, setFixedPos] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const enabled = items.map((i, n) => (i.disabled || i.separator ? -1 : n)).filter((n) => n >= 0);

  useLayoutEffect(() => {
    if (!open || !fixed || !btn.current) {
      setFixedPos(null);
      return;
    }
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      const popH = popRef.current?.offsetHeight ?? 240;
      const spaceBelow = window.innerHeight - r.bottom;
      const openUp = spaceBelow < popH + 8 && r.top > spaceBelow;
      const top = openUp ? Math.max(8, r.top - popH - 4) : r.bottom + 4;
      if (align === "end") {
        setFixedPos({ top, right: Math.max(8, window.innerWidth - r.right) });
      } else {
        setFixedPos({ top, left: Math.max(8, r.left) });
      }
    };
    place();
    requestAnimationFrame(place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, fixed, align]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const choose = (i: MenuItem) => {
    if (i.disabled) return;
    setOpen(false);
    btn.current?.focus();
    i.onSelect?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        setIdx(Math.max(0, items.findIndex((i) => i.checked)));
        setOpen(true);
      }
      return;
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const pos = enabled.indexOf(idx);
      const next = enabled[(pos + (e.key === "ArrowDown" ? 1 : -1) + enabled.length) % enabled.length];
      setIdx(next);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      choose(items[idx]);
    } else if (e.key === "Tab") setOpen(false);
  };

  const menuPop = open ? (
    <div
      ref={popRef}
      className={`menu-pop ${align}${fixed ? " is-fixed" : ""}`}
      role="menu"
      style={
        fixed
          ? {
              position: "fixed",
              top: fixedPos?.top ?? -9999,
              left: fixedPos?.left,
              right: fixedPos?.right,
              bottom: "auto",
              visibility: fixedPos ? "visible" : "hidden",
            }
          : undefined
      }
    >
      {items.map((i, n) =>
        i.separator ? (
          <div key={i.key} className="menu-sep" role="separator" />
        ) : (
          <button
            key={i.key}
            role="menuitem"
            type="button"
            className={`menu-item${n === idx ? " active" : ""}${i.danger ? " danger" : ""}`}
            aria-disabled={i.disabled || undefined}
            onMouseEnter={() => !i.disabled && setIdx(n)}
            onClick={() => choose(i)}
          >
            <span className="menu-check">{i.checked ? <Check size={13} /> : i.lock ? <Lock size={12} /> : i.icon}</span>
            <span className="menu-label">
              {i.label}
              {i.hint && <span className="menu-hint">{i.hint}</span>}
            </span>
          </button>
        ),
      )}
    </div>
  ) : null;

  const toggle = () => {
    setIdx(Math.max(0, items.findIndex((i) => i.checked)));
    setOpen((v) => !v);
  };

  return (
    <div className={`menu ${className ?? ""}`} ref={ref} onKeyDown={onKey} onClick={(e) => e.stopPropagation()}>
      <button
        ref={btn}
        type="button"
        className="menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={toggle}
      >
        {trigger}
      </button>
      {fixed && typeof document !== "undefined" ? createPortal(menuPop, document.body) : menuPop}
    </div>
  );
}

/** The one Stage control: used by the side page, the List dropdown and Kanban's keyboard Move. */
export function StageMenu({
  stage,
  role,
  onSelect,
  pending,
  compact = true,
  label,
  fixed = true,
  stages,
  labels,
  freeMove = true,
}: {
  stage: Stage;
  role: "super_admin" | "manager" | "employee" | "owner" | "engineer";
  onSelect: (to: Stage) => void;
  pending?: boolean;
  compact?: boolean;
  label?: string;
  /** Use fixed menu positioning so table overflow does not clip the list. */
  fixed?: boolean;
  /** Limit options (default: Todo / In progress / Completed). */
  stages?: readonly Stage[];
  /** Optional display labels keyed by stage. */
  labels?: Partial<Record<Stage, string>>;
  /** Allow any listed stage without transition / role gating (board mode). Default true. */
  freeMove?: boolean;
}) {
  const { t } = useT();
  const canAdmin = role === "super_admin" || role === "owner" || role === "manager";
  const options = stages ?? BOARD_STAGES;
  const boardLabel = (s: Stage) => {
    if (s === "todo") return t("sprint_board.stage.todo");
    if (s === "in_progress") return t("sprint_board.stage.in_progress");
    if (s === "successfully_done") return t("sprint_board.stage.completed");
    return t(`stage.${s}`);
  };
  const display = (s: Stage) => labels?.[s] ?? boardLabel(s);
  // Map review pipeline stages onto the simplified board option for highlight.
  const current =
    freeMove && !options.includes(stage)
      ? stage === "successfully_done"
        ? "successfully_done"
        : stage === "todo"
          ? "todo"
          : "in_progress"
      : stage;
  const items: MenuItem[] = options.map((s) => {
    if (freeMove) {
      return {
        key: s,
        label: display(s),
        checked: s === current,
        disabled: s === current,
        icon: <span className={`stage-dot stage-${s}`} aria-hidden />,
        onSelect: () => onSelect(s),
      };
    }
    const rule = TRANSITIONS[stage]?.[s];
    const adminOnly = !!rule?.adminOnly;
    let disabled = false;
    let hint: string | undefined;
    if (s === stage) disabled = false;
    else if (!rule) {
      disabled = true;
      hint = t("stage.not_next", { from: t(`stage.${stage}`) });
    } else if (adminOnly && !canAdmin) {
      disabled = true;
      hint = t("stage.owner_only");
    }
    return {
      key: s,
      label: display(s),
      checked: s === stage,
      disabled: disabled || s === stage,
      hint,
      lock: adminOnly && !canAdmin,
      icon: <span className={`stage-dot stage-${s}`} aria-hidden />,
      onSelect: () => onSelect(s),
    };
  });
  const triggerStage = freeMove ? current : stage;
  return (
    <Menu
      label={label ?? t("stage.change")}
      align="end"
      className="stage-menu"
      fixed={fixed}
      items={items}
      trigger={
        <span className={`stage-btn ${STAGE_TONE[triggerStage]}${compact ? " compact" : ""}`}>
          {pending ? <Spinner size={11} /> : null}
          {display(triggerStage)}
          <ChevronDown size={13} />
        </span>
      }
    />
  );
}

export function Tabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: ReactNode }[]; label: string }) {
  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((x) => x.id === value);
    const rtl = document.documentElement.dir === "rtl";
    const next = e.key === (rtl ? "ArrowLeft" : "ArrowRight") ? i + 1 : e.key === (rtl ? "ArrowRight" : "ArrowLeft") ? i - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const n = tabs[(next + tabs.length) % tabs.length];
    onChange(n.id);
    setTimeout(() => (document.getElementById(`tab-${n.id}`) as HTMLElement | null)?.focus(), 0);
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
      {tabs.map((tb) => (
        <button key={tb.id} id={`tab-${tb.id}`} role="tab" aria-selected={tb.id === value} tabIndex={tb.id === value ? 0 : -1} className={`tab${tb.id === value ? " active" : ""}`} onClick={() => onChange(tb.id)}>
          {tb.label}
        </button>
      ))}
    </div>
  );
}

export function useLocalStorage<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setV(JSON.parse(raw));
    } catch {}
  }, [key]);
  const set = useCallback(
    (n: T) => {
      setV(n);
      try {
        localStorage.setItem(key, JSON.stringify(n));
      } catch {}
    },
    [key],
  );
  return [v, set];
}

export function useIsomorphicLayoutEffect(fn: () => void | (() => void), deps: unknown[]) {
  const e = typeof window === "undefined" ? useEffect : useLayoutEffect;
  e(fn, deps);
}

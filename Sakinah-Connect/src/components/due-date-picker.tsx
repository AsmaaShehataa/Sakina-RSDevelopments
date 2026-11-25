"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronDown, ChevronUp, RotateCcw, X } from "lucide-react";
import { useT } from "@/lib/client/i18n";

type Props = {
  due: string;
  start?: string;
  onDueChange: (iso: string) => void;
  onStartChange?: (iso: string) => void;
  label?: string;
};

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toIso(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseIso(iso: string) {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function nextWeekday(from: Date, weekday: number) {
  const x = startOfDay(from);
  const delta = (weekday - x.getDay() + 7) % 7 || 7;
  return addDays(x, delta);
}

function formatPresetHint(d: Date, lang: "en" | "ar") {
  return d.toLocaleDateString(lang === "ar" ? "ar" : "en-US", { weekday: "short", month: "short", day: "numeric" });
}

function formatChip(iso: string, lang: "en" | "ar") {
  const d = parseIso(iso);
  if (!d) return "";
  return d.toLocaleDateString(lang === "ar" ? "ar" : "en-US", { month: "short", day: "numeric" });
}

type FocusField = "start" | "due";

export function DueDatePicker({ due, start = "", onDueChange, onStartChange, label }: Props) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<FocusField>("due");
  const [cursor, setCursor] = useState(() => parseIso(due) ?? new Date());
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setCursor(parseIso(focus === "due" ? due : start) ?? new Date());
  }, [open, focus, due, start]);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) {
      setPos(null);
      return;
    }
    const place = () => {
      const r = btnRef.current!.getBoundingClientRect();
      const popW = Math.min(560, window.innerWidth - 16);
      const popH = popRef.current?.offsetHeight ?? 420;
      let left = r.left;
      if (left + popW > window.innerWidth - 8) left = Math.max(8, window.innerWidth - popW - 8);
      if (left < 8) left = 8;
      const spaceBelow = window.innerHeight - r.bottom;
      const openUp = spaceBelow < popH + 12 && r.top > spaceBelow;
      const top = openUp ? Math.max(8, r.top - popH - 8) : Math.min(window.innerHeight - popH - 8, r.bottom + 8);
      setPos({ top, left });
    };
    place();
    requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      const node = e.target as Node;
      if (rootRef.current?.contains(node) || popRef.current?.contains(node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const today = useMemo(() => startOfDay(new Date()), []);
  const presets = useMemo(() => {
    const later = new Date();
    later.setHours(later.getHours() + 3, 0, 0, 0);
    const tomorrow = addDays(today, 1);
    const thisWeekend = nextWeekday(today, 6);
    const nextWeek = nextWeekday(today, 1);
    const nextWeekend = addDays(nextWeekday(today, 6), 7);
    const twoWeeks = addDays(today, 14);
    const fourWeeks = addDays(today, 28);
    return [
      { id: "today", labelKey: "ddp.today", hint: formatPresetHint(today, lang), date: today },
      {
        id: "later",
        labelKey: "ddp.later",
        hint: later.toLocaleTimeString(lang === "ar" ? "ar" : "en-US", { hour: "numeric", minute: "2-digit" }),
        date: today,
      },
      { id: "tomorrow", labelKey: "ddp.tomorrow", hint: formatPresetHint(tomorrow, lang), date: tomorrow },
      { id: "weekend", labelKey: "ddp.this_weekend", hint: formatPresetHint(thisWeekend, lang), date: thisWeekend },
      { id: "next_week", labelKey: "ddp.next_week", hint: formatPresetHint(nextWeek, lang), date: nextWeek },
      { id: "next_weekend", labelKey: "ddp.next_weekend", hint: formatPresetHint(nextWeekend, lang), date: nextWeekend },
      { id: "two_weeks", labelKey: "ddp.two_weeks", hint: formatPresetHint(twoWeeks, lang), date: twoWeeks },
      { id: "four_weeks", labelKey: "ddp.four_weeks", hint: formatPresetHint(fourWeeks, lang), date: fourWeeks },
    ] as const;
  }, [today, lang]);

  const weeks = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const startPad = addDays(first, -first.getDay());
    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) cells.push(addDays(startPad, i));
    const rows: Date[][] = [];
    for (let r = 0; r < 6; r++) rows.push(cells.slice(r * 7, r * 7 + 7));
    return rows;
  }, [cursor]);

  const apply = (d: Date) => {
    const iso = toIso(d);
    if (focus === "start") onStartChange?.(iso);
    else onDueChange(iso);
  };

  const clearActive = () => {
    if (focus === "start") onStartChange?.("");
    else onDueChange("");
  };

  const chip = due ? formatChip(due, lang) : label ?? t("ptc.due");
  const monthLabel = cursor.toLocaleDateString(lang === "ar" ? "ar" : "en-US", { month: "long", year: "numeric" });
  const weekdays =
    lang === "ar"
      ? ["أحد", "إثن", "ثلث", "أرب", "خمي", "جمع", "سبت"]
      : ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  const popover = open ? (
    <div
      ref={popRef}
      className="ddp-pop is-fixed"
      role="dialog"
      aria-label={t("ptc.due")}
      style={
        pos
          ? { position: "fixed", top: pos.top, left: pos.left, visibility: "visible" }
          : { position: "fixed", top: -9999, left: 0, visibility: "hidden" }
      }
    >
      <div className="ddp-fields">
        <button
          type="button"
          className={`ddp-field${focus === "start" ? " active" : ""}`}
          onClick={() => setFocus("start")}
        >
          <CalendarDays size={15} aria-hidden />
          <span className="ddp-field-text">{start ? formatChip(start, lang) : t("ddp.start_date")}</span>
          {start ? (
            <span
              className="ddp-field-x"
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onStartChange?.("");
              }}
            >
              <X size={12} />
            </span>
          ) : null}
        </button>
        <button
          type="button"
          className={`ddp-field${focus === "due" ? " active" : ""}`}
          onClick={() => setFocus("due")}
        >
          <CalendarDays size={15} aria-hidden />
          <span className="ddp-field-text">{due ? formatChip(due, lang) : t("ddp.due_date")}</span>
          {due ? (
            <span
              className="ddp-field-x"
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onDueChange("");
              }}
            >
              <X size={12} />
            </span>
          ) : null}
        </button>
      </div>

      <div className="ddp-body">
        <aside className="ddp-presets">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className="ddp-preset"
              onClick={() => {
                apply(p.date);
                if (focus === "due") setOpen(false);
              }}
            >
              <span>{t(p.labelKey)}</span>
              <span className="ddp-preset-hint">{p.hint}</span>
            </button>
          ))}
          <button type="button" className="ddp-preset ddp-recurring" disabled title={t("ddp.recurring_soon")}>
            <span className="ddp-recurring-label">
              <RotateCcw size={13} aria-hidden />
              {t("ddp.set_recurring")}
            </span>
            <ChevronDown size={13} className="ddp-recurring-chevron" aria-hidden />
          </button>
        </aside>

        <div className="ddp-cal">
          <div className="ddp-cal-head">
            <span className="ddp-cal-month">{monthLabel}</span>
            <div className="ddp-cal-nav">
              <button type="button" className="ddp-today-link" onClick={() => apply(today)}>
                {t("ddp.today")}
              </button>
              <button
                type="button"
                className="ddp-nav-btn"
                aria-label={t("ddp.prev_month")}
                onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
              >
                <ChevronUp size={16} />
              </button>
              <button
                type="button"
                className="ddp-nav-btn"
                aria-label={t("ddp.next_month")}
                onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
              >
                <ChevronDown size={16} />
              </button>
            </div>
          </div>

          <div className="ddp-weekdays">
            {weekdays.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>

          <div className="ddp-grid">
            {weeks.map((row, ri) => (
              <div key={ri} className="ddp-row">
                {row.map((day) => {
                  const iso = toIso(day);
                  const inMonth = day.getMonth() === cursor.getMonth();
                  const isToday = iso === toIso(today);
                  const isDue = due === iso;
                  const isStart = start === iso;
                  const selected = focus === "due" ? isDue : isStart;
                  return (
                    <button
                      key={iso}
                      type="button"
                      className={[
                        "ddp-day",
                        inMonth ? "" : " is-out",
                        isToday ? " is-today" : "",
                        selected ? " is-selected" : "",
                      ]
                        .join("")
                        .trim()}
                      onClick={() => {
                        apply(day);
                        if (focus === "due") setOpen(false);
                      }}
                    >
                      <span>{day.getDate()}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {(due || start) && (
            <button type="button" className="ddp-clear-all" onClick={clearActive}>
              {t("ddp.clear")}
            </button>
          )}
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className="ddp" ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        className={`ptc-attr${open ? " is-open" : ""}${due ? " has-value" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setFocus("due");
          setOpen((v) => !v);
        }}
      >
        <CalendarDays size={14} aria-hidden />
        <span>{chip}</span>
        {due ? (
          <span
            className="ddp-clear-chip"
            role="button"
            tabIndex={-1}
            aria-label={t("ddp.clear")}
            onClick={(e) => {
              e.stopPropagation();
              onDueChange("");
            }}
          >
            <X size={12} />
          </span>
        ) : null}
      </button>
      {typeof document !== "undefined" ? createPortal(popover, document.body) : null}
    </div>
  );
}

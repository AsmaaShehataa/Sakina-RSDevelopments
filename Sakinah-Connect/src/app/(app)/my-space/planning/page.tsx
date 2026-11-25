"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Trash2,
  Video,
} from "lucide-react";
import { del, patch, post, useApi, newKey } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { ErrorState, Field, Modal, Spinner } from "@/components/ui";
import { fmtTimeOnly } from "@/lib/shared/format";

const PLANNER_SHOWCASE_MS = 4200;
const AUTOMATE_FILLED = [
  [0, 5, 7, 10],
  [1, 4, 6, 11],
  [2, 3, 8, 9],
] as const;

type PlannerSetup = { provider: string | null; connected: boolean };
type PlannerEvent = {
  id: string;
  title: string;
  kind: "block" | "meeting" | "focus";
  starts_at: string;
  ends_at: string;
  description: string;
  location: string;
  meeting_url: string;
  color: string;
};

function startOfWeek(d: Date) {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7; // Monday = 0
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - day);
  return x;
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function toLocalInputValue(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIsoOffset(localValue: string) {
  const dt = new Date(localValue);
  return dt.toISOString();
}

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayKeyFromDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function PlanningPage() {
  const { t, lang } = useT();
  const { session, refresh: refreshSession } = useSession();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  useCrumbs([{ label: t("nav.my_space") }, { label: t("my_space.planning.title") }]);

  const { data: setup, loading: setupLoading, refresh: refreshSetup } = useApi<PlannerSetup>("/planner/setup");
  const connected = Boolean(setup?.connected || session?.me?.preferences?.planner_provider);

  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const weekEnd = useMemo(() => addDays(weekStart, 7), [weekStart]);
  const rangeQuery = useMemo(
    () => `from=${encodeURIComponent(weekStart.toISOString())}&to=${encodeURIComponent(weekEnd.toISOString())}`,
    [weekStart, weekEnd],
  );

  const {
    data: eventsData,
    error: eventsError,
    loading: eventsLoading,
    refresh: refreshEvents,
  } = useApi<{ items: PlannerEvent[] }>(connected ? `/planner/events?${rangeQuery}` : null);

  const [busy, setBusy] = useState(false);
  const [showcase, setShowcase] = useState(0);
  const [automatePattern, setAutomatePattern] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (connected) return;
    const id = window.setInterval(() => setShowcase((n) => (n + 1) % 2), PLANNER_SHOWCASE_MS);
    return () => window.clearInterval(id);
  }, [connected]);

  useEffect(() => {
    if (connected || showcase !== 1) return;
    const id = window.setInterval(() => setAutomatePattern((n) => (n + 1) % AUTOMATE_FILLED.length), 1400);
    return () => window.clearInterval(id);
  }, [connected, showcase]);
  const [editing, setEditing] = useState<PlannerEvent | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"block" | "meeting" | "focus">("meeting");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [location, setLocation] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [description, setDescription] = useState("");

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const events = eventsData?.items ?? [];
  const byDay = useMemo(() => {
    const map = new Map<string, PlannerEvent[]>();
    for (const day of days) map.set(dayKeyFromDate(day), []);
    for (const ev of events) {
      const key = dayKey(ev.starts_at);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(ev);
    }
    return map;
  }, [days, events]);

  const openCreate = (day?: Date) => {
    const base = day ? new Date(day) : new Date();
    base.setMinutes(0, 0, 0);
    if (!day) base.setHours(base.getHours() + 1);
    else base.setHours(10, 0, 0, 0);
    const end = new Date(base);
    end.setHours(base.getHours() + 1);
    setEditing(null);
    setTitle("");
    setKind("meeting");
    setStarts(toLocalInputValue(base));
    setEnds(toLocalInputValue(end));
    setLocation("");
    setMeetingUrl("");
    setDescription("");
    setModalOpen(true);
  };

  const openEdit = (ev: PlannerEvent) => {
    setEditing(ev);
    setTitle(ev.title);
    setKind(ev.kind);
    setStarts(toLocalInputValue(new Date(ev.starts_at)));
    setEnds(toLocalInputValue(new Date(ev.ends_at)));
    setLocation(ev.location || "");
    setMeetingUrl(ev.meeting_url || "");
    setDescription(ev.description || "");
    setModalOpen(true);
  };

  const connect = async (provider: "google" | "outlook" | "sakinah") => {
    setBusy(true);
    try {
      await post("/planner/connect", { provider }, newKey());
      toast(t("my_space.planning.connected"), "success");
      refreshSetup();
      refreshSession();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const saveEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !starts || !ends) return;
    setBusy(true);
    try {
      const body = {
        title: title.trim(),
        kind,
        starts_at: toIsoOffset(starts),
        ends_at: toIsoOffset(ends),
        location: location.trim(),
        meeting_url: meetingUrl.trim(),
        description: description.trim(),
        color: kind === "meeting" ? "#37b24d" : kind === "focus" ? "#7950f2" : "#228be6",
      };
      if (editing) {
        await patch(`/planner/events/${editing.id}`, body);
        toast(t("my_space.planning.updated"), "success");
      } else {
        await post("/planner/events", body, newKey());
        toast(t("my_space.planning.created"), "success");
      }
      setModalOpen(false);
      refreshEvents();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const removeEvent = async (ev: PlannerEvent) => {
    const ok = await confirm({
      title: t("my_space.planning.delete"),
      message: t("my_space.planning.delete_confirm", { title: ev.title }),
      confirmLabel: t("my_space.planning.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/planner/events/${ev.id}`);
      toast(t("my_space.planning.deleted"), "success");
      setModalOpen(false);
      refreshEvents();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void connected;
  }, [connected]);

  if (setupLoading && !setup) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }

  if (!connected) {
    return (
      <div className="planner-landing">
        <div className="planner-landing-copy">
          <div className="planner-kicker row gap8">
            <CalendarDays size={18} />
            <span>{t("my_space.planning.title")}</span>
          </div>
          <h1 className="planner-hero">{t("my_space.planning.hero")}</h1>
          <p className="planner-support muted">{t("my_space.planning.hero_support")}</p>
          <div className="planner-get-started muted tiny">{t("my_space.planning.get_started")}</div>
          <div className="planner-providers">
            <button type="button" className="btn planner-provider" disabled={busy} onClick={() => connect("google")}>
              <span className="planner-provider-glyph google" aria-hidden>
                G
              </span>
              {t("my_space.planning.google")}
            </button>
            <button type="button" className="btn planner-provider" disabled={busy} onClick={() => connect("outlook")}>
              <span className="planner-provider-glyph outlook" aria-hidden>
                O
              </span>
              {t("my_space.planning.outlook")}
            </button>
            <button type="button" className="btn primary planner-provider" disabled={busy} onClick={() => connect("sakinah")}>
              <CalendarDays size={16} />
              {t("my_space.planning.sakinah")}
            </button>
          </div>
          <p className="muted tiny">{t("my_space.planning.sakinah_hint")}</p>
        </div>

        <div className="planner-showcase" aria-hidden>
          <div className="planner-showcase-stage">
            <article
              className={`planner-preview-card planner-slide${showcase === 0 ? " is-active" : " is-back"}`}
            >
              <div className="planner-preview-label">{t("my_space.planning.preview_join")}</div>
              <div className="planner-preview-cal">
                <div className="planner-preview-hours">
                  <span>11</span>
                  <span>12</span>
                  <span>13</span>
                </div>
                <div className="planner-preview-event">
                  <strong>{t("my_space.planning.preview_event")}</strong>
                  <span className="muted tiny">12:00 → 13:00</span>
                  <button type="button" className="btn primary planner-join-demo" tabIndex={-1}>
                    {t("my_space.planning.preview_join_btn")}
                  </button>
                </div>
                <div className="planner-preview-ghost" />
                <div className={`planner-preview-popup${showcase === 0 ? " is-on" : ""}`}>
                  <div className="muted tiny">13 Nov</div>
                  <strong>{t("my_space.planning.preview_event")}</strong>
                  <div className="muted tiny">12:00 pm → 1:00 pm</div>
                  <button type="button" className="btn planner-popup-zoom" tabIndex={-1}>
                    <Video size={14} /> {t("my_space.planning.preview_zoom")}
                  </button>
                </div>
              </div>
            </article>

            <article
              className={`planner-preview-card planner-slide automate${showcase === 1 ? " is-active" : " is-back"}`}
            >
              <div className="planner-preview-label">{t("my_space.planning.preview_automate")}</div>
              <div className="planner-preview-grid">
                {Array.from({ length: 12 }).map((_, i) => {
                  const on = (AUTOMATE_FILLED[automatePattern] as readonly number[]).includes(i);
                  return <span key={i} className={`planner-grid-cell${on ? " filled" : ""}`} />;
                })}
              </div>
            </article>
          </div>
          <div className="planner-showcase-dots">
            <button
              type="button"
              className={`planner-dot${showcase === 0 ? " active" : ""}`}
              tabIndex={-1}
              aria-hidden
              onClick={() => setShowcase(0)}
            />
            <button
              type="button"
              className={`planner-dot${showcase === 1 ? " active" : ""}`}
              tabIndex={-1}
              aria-hidden
              onClick={() => setShowcase(1)}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page planner-board stack" style={{ gap: 14 }}>
      <div className="page-head row gap8">
        <div className="grow">
          <h1>{t("my_space.planning.title")}</h1>
          <div className="page-sub">{t("my_space.planning.week")}</div>
        </div>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await post("/planner/connect", { provider: null }, newKey());
              refreshSetup();
              refreshSession();
            } catch (err) {
              error(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("my_space.planning.change_calendar")}
        </button>
        <button type="button" className="btn" onClick={() => setWeekStart(startOfWeek(new Date()))}>
          {t("my_space.planning.today")}
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("my_space.planning.prev")}
          onClick={() => setWeekStart((w) => addDays(w, -7))}
        >
          <ChevronLeft size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("my_space.planning.next")}
          onClick={() => setWeekStart((w) => addDays(w, 7))}
        >
          <ChevronRight size={16} />
        </button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => openCreate()}>
          <Plus size={14} /> {t("my_space.planning.new_event")}
        </button>
      </div>

      {eventsError ? (
        <ErrorState message={eventsError.message} onRetry={refreshEvents} />
      ) : eventsLoading && !eventsData ? (
        <div className="center-fill" style={{ minHeight: 240 }}>
          <Spinner size={20} />
        </div>
      ) : (
        <div className="planner-week">
          {days.map((day) => {
            const key = dayKeyFromDate(day);
            const list = byDay.get(key) ?? [];
            const isToday = key === dayKeyFromDate(new Date());
            return (
              <section key={key} className={`planner-day${isToday ? " today" : ""}`}>
                <header className="planner-day-head">
                  <div>
                    <div className="planner-day-name">
                      {day.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", { weekday: "short" })}
                    </div>
                    <div className="planner-day-num">{day.getDate()}</div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t("my_space.planning.new_event")}
                    onClick={() => openCreate(day)}
                  >
                    <Plus size={14} />
                  </button>
                </header>
                <div className="planner-day-body">
                  {!list.length ? (
                    <button type="button" className="planner-empty-day" onClick={() => openCreate(day)}>
                      {t("my_space.planning.empty_day")}
                    </button>
                  ) : (
                    list.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        className="planner-event"
                        style={{ borderInlineStartColor: ev.color }}
                        onClick={() => openEdit(ev)}
                      >
                        <strong className="ellipsis">{ev.title}</strong>
                        <span className="muted tiny">
                          {fmtTimeOnly(ev.starts_at, lang)} – {fmtTimeOnly(ev.ends_at, lang)}
                        </span>
                        {ev.meeting_url ? (
                          <a
                            className="planner-join-link"
                            href={ev.meeting_url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ExternalLink size={12} /> {t("my_space.planning.join")}
                          </a>
                        ) : null}
                      </button>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? editing.title : t("my_space.planning.new_event")}
      >
        <form className="stack" style={{ gap: 12 }} onSubmit={saveEvent}>
          <Field label={t("events.title")} required>
            <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} autoFocus />
          </Field>
          <Field label={t("my_space.planning.kind")}>
            <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="meeting">{t("my_space.planning.kind.meeting")}</option>
              <option value="block">{t("my_space.planning.kind.block")}</option>
              <option value="focus">{t("my_space.planning.kind.focus")}</option>
            </select>
          </Field>
          <div className="sprint-date-row">
            <Field label={t("my_space.planning.starts")} required>
              <input type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} required />
            </Field>
            <Field label={t("my_space.planning.ends")} required>
              <input type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} required />
            </Field>
          </div>
          <Field label={t("my_space.planning.location")}>
            <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={200} />
          </Field>
          <Field label={t("my_space.planning.meeting_url")}>
            <input
              type="url"
              value={meetingUrl}
              onChange={(e) => setMeetingUrl(e.target.value)}
              placeholder="https://"
            />
          </Field>
          <Field label={t("my_space.planning.description")}>
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="row end gap8">
            {editing ? (
              <button type="button" className="btn danger grow" disabled={busy} onClick={() => void removeEvent(editing)}>
                <Trash2 size={14} /> {t("my_space.planning.delete")}
              </button>
            ) : null}
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !title.trim() || !starts || !ends || ends <= starts}>
              {t("common.save")}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

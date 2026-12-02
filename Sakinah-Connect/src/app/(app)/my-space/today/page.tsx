"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Layers,
  Plus,
  Search,
  Settings2,
} from "lucide-react";
import { newKey, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useSession, useToast } from "@/components/providers";
import { openTask } from "@/components/task-panel";
import { PersonalTaskComposer } from "@/components/personal-task-composer";
import { ErrorState, Spinner, StageChip } from "@/components/ui";
import { type Stage } from "@/lib/shared/constants";
import { fmtTimeOnly } from "@/lib/shared/format";

type WorkspaceTask = {
  id: string;
  key: string;
  title: string;
  stage: Stage;
  project_name?: string | null;
  due_date?: string | null;
};

type PersonalTask = {
  id: string;
  title: string;
  stage: Stage;
  due_date: string | null;
  personal_project_name: string | null;
};

type PlannerSetup = { provider: string | null; connected: boolean };
type PlannerEvent = {
  id: string;
  title: string;
  kind: "block" | "meeting" | "focus";
  starts_at: string;
  ends_at: string;
  meeting_url: string;
};

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayBounds() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function isOpenStage(stage: Stage) {
  return stage !== "successfully_done";
}

export default function MySpaceTodayPage() {
  const { t, lang } = useT();
  const router = useRouter();
  const { session, refresh: refreshSession } = useSession();
  const { toast, error } = useToast();
  useCrumbs([
    { label: t("nav.my_space_tasks"), href: "/my-space/tasks" },
    { label: t("my_space.today.title") },
  ]);

  const today = todayIso();
  const { start: dayStart, end: dayEnd } = useMemo(() => dayBounds(), []);
  const rangeQuery = useMemo(
    () => `from=${encodeURIComponent(dayStart.toISOString())}&to=${encodeURIComponent(dayEnd.toISOString())}`,
    [dayStart, dayEnd],
  );

  const assigned = useApi<{ items: WorkspaceTask[] }>("/tasks?scope=assigned&limit=100&sort=due");
  const personal = useApi<{ items: PersonalTask[] }>("/personal-tasks");
  const { data: setup, loading: setupLoading, refresh: refreshSetup } = useApi<PlannerSetup>("/planner/setup");
  const connected = Boolean(setup?.connected || session?.me?.preferences?.planner_provider);
  const {
    data: eventsData,
    loading: eventsLoading,
    refresh: refreshEvents,
  } = useApi<{ items: PlannerEvent[] }>(connected ? `/planner/events?${rangeQuery}` : null);

  const [newOpen, setNewOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const workItems = useMemo(() => {
    const ws = (assigned.data?.items ?? [])
      .filter((task) => task.due_date && isOpenStage(task.stage) && task.due_date <= today)
      .map((task) => ({
        id: task.id,
        key: task.key,
        title: task.title,
        stage: task.stage,
        due_date: task.due_date!,
        project_name: task.project_name ?? null,
        source: "workspace" as const,
      }));
    const pe = (personal.data?.items ?? [])
      .filter((task) => task.due_date && isOpenStage(task.stage) && task.due_date <= today)
      .map((task) => ({
        id: task.id,
        key: task.id,
        title: task.title,
        stage: task.stage,
        due_date: task.due_date!,
        project_name: task.personal_project_name,
        source: "personal" as const,
      }));
    return [...ws, ...pe].sort((a, b) => a.due_date.localeCompare(b.due_date) || a.title.localeCompare(b.title));
  }, [assigned.data?.items, personal.data?.items, today]);

  const todayEvents = eventsData?.items ?? [];

  const connect = async (provider: "google" | "outlook" | "sakinah") => {
    setBusy(true);
    try {
      await post("/planner/connect", { provider }, newKey());
      toast(t("my_space.planning.connected"), "success");
      refreshSetup();
      refreshSession();
      refreshEvents();
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const workLoading = (assigned.loading && !assigned.data) || (personal.loading && !personal.data);

  return (
    <div className="page stack ms-atelier ms-today" style={{ gap: 16 }}>
      <div className="page-head ms-today-head">
        <div>
          <h1>{t("my_space.today.title")}</h1>
          <p className="page-sub">{t("my_space.today.subtitle")}</p>
        </div>
      </div>

      <div className="ms-today-grid">
        {/* My Work */}
        <section className="ms-today-panel">
          <header className="ms-today-panel-head">
            <h2>{t("my_space.today.my_work")}</h2>
            <button type="button" className="icon-btn" aria-label={t("nav.settings")} disabled>
              <Settings2 size={15} />
            </button>
          </header>

          <div className="ms-today-panel-body">
            {assigned.error ? <ErrorState message={assigned.error.message} onRetry={assigned.refresh} /> : null}
            {personal.error ? <ErrorState message={personal.error.message} onRetry={personal.refresh} /> : null}
            {workLoading ? <Spinner /> : null}
            {!workLoading && workItems.length === 0 ? (
              <div className="ms-today-empty">
                <Layers size={40} strokeWidth={1.25} className="ms-today-empty-icon" aria-hidden />
                <p>{t("my_space.today.my_work_empty")}</p>
                <button type="button" className="btn primary ms-today-cta" onClick={() => setNewOpen(true)}>
                  <Plus size={15} /> {t("my_space.today.add_task")}
                </button>
              </div>
            ) : null}
            {!workLoading && workItems.length > 0 ? (
              <>
                <ul className="ms-dash-list">
                  {workItems.map((item) => (
                    <li key={`${item.source}-${item.id}`} className="ms-dash-row">
                      {item.source === "workspace" ? (
                        <button type="button" className="ms-dash-row-main" onClick={() => openTask(router, item.key)}>
                          <span className="ms-dash-row-title">{item.title}</span>
                          <span className="ms-dash-row-meta">
                            {item.due_date < today ? (
                              <span className="chip tiny red">{t("my_space.today.overdue")}</span>
                            ) : (
                              <span className="chip tiny">{t("my_space.today.due_today")}</span>
                            )}
                            {item.project_name ? <span className="muted tiny">{item.project_name}</span> : null}
                          </span>
                        </button>
                      ) : (
                        <div className="ms-dash-row-main">
                          <span className="ms-dash-row-title">{item.title}</span>
                          <span className="ms-dash-row-meta">
                            {item.due_date < today ? (
                              <span className="chip tiny red">{t("my_space.today.overdue")}</span>
                            ) : (
                              <span className="chip tiny">{t("my_space.today.due_today")}</span>
                            )}
                            {item.project_name ? <span className="muted tiny">{item.project_name}</span> : null}
                          </span>
                        </div>
                      )}
                      <StageChip stage={item.stage} />
                    </li>
                  ))}
                </ul>
                <button type="button" className="btn ms-dash-inline-add" onClick={() => setNewOpen(true)}>
                  <Plus size={14} /> {t("my_space.today.add_task")}
                </button>
              </>
            ) : null}
          </div>
        </section>

        {/* Agenda */}
        <section className="ms-today-panel">
          <header className="ms-today-panel-head">
            <h2>{t("my_space.today.agenda")}</h2>
          </header>

          <div className="ms-today-panel-body">
            {setupLoading && !setup ? <Spinner /> : null}
            {!setupLoading && !connected ? (
              <div className="ms-today-empty ms-today-agenda-empty">
                <span className="ms-today-agenda-icon" aria-hidden>
                  <CalendarDays size={28} strokeWidth={1.4} />
                  <Search size={14} className="ms-today-agenda-search" />
                </span>
                <p>{t("my_space.today.agenda_empty")}</p>
                <div className="ms-today-providers">
                  <button type="button" className="ms-today-provider" disabled={busy} onClick={() => void connect("google")}>
                    <span className="ms-today-provider-main">
                      <span className="planner-provider-glyph google" aria-hidden>
                        G
                      </span>
                      {t("my_space.planning.google")}
                    </span>
                    <span className="ms-today-provider-action">{t("my_space.today.connect")}</span>
                  </button>
                  <button type="button" className="ms-today-provider" disabled={busy} onClick={() => void connect("outlook")}>
                    <span className="ms-today-provider-main">
                      <span className="planner-provider-glyph outlook" aria-hidden>
                        O
                      </span>
                      {t("my_space.planning.outlook")}
                    </span>
                    <span className="ms-today-provider-action">{t("my_space.today.connect")}</span>
                  </button>
                </div>
              </div>
            ) : null}
            {connected ? (
              <>
                {eventsLoading && !eventsData ? <Spinner /> : null}
                {!eventsLoading && todayEvents.length === 0 ? (
                  <div className="ms-today-empty">
                    <CalendarDays size={36} strokeWidth={1.25} className="ms-today-empty-icon" aria-hidden />
                    <p>{t("my_space.today.agenda_no_events")}</p>
                    <button type="button" className="btn" onClick={() => router.push("/my-space/planning")}>
                      {t("my_space.today.open_planner")}
                    </button>
                  </div>
                ) : null}
                {todayEvents.length > 0 ? (
                  <ul className="ms-dash-list">
                    {todayEvents.map((ev) => (
                      <li key={ev.id} className="ms-dash-row">
                        <div className="ms-dash-row-main">
                          <span className="ms-dash-row-title">{ev.title}</span>
                          <span className="ms-dash-row-meta">
                            <span className="muted tiny">
                              {fmtTimeOnly(ev.starts_at, lang)} – {fmtTimeOnly(ev.ends_at, lang)}
                            </span>
                            <span className="muted tiny">{t(`my_space.planning.kind.${ev.kind}`)}</span>
                          </span>
                        </div>
                        {ev.meeting_url ? (
                          <a className="btn" href={ev.meeting_url} target="_blank" rel="noreferrer">
                            {t("my_space.planning.join")}
                          </a>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : null}
          </div>
        </section>
      </div>

      <PersonalTaskComposer
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={() => personal.refresh?.()}
        defaultDue={today}
      />
    </div>
  );
}

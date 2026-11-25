"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  CalendarDays,
  Filter,
  Info,
  Maximize2,
  Plus,
  Search,
  GripVertical,
} from "lucide-react";
import { del, invalidateAll, patch, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { openTask } from "@/components/task-panel";
import { PersonalTaskComposer } from "@/components/personal-task-composer";
import { ErrorState, Spinner, StageChip, StageMenu } from "@/components/ui";
import { type Stage } from "@/lib/shared/constants";

type WorkspaceTask = {
  id: string;
  key: string;
  title: string;
  stage: Stage;
  project_name?: string | null;
  sprint_name?: string | null;
  due_date?: string | null;
  updated_at: string;
};

type PersonalTask = {
  id: string;
  source: "personal";
  title: string;
  stage: Stage;
  priority: number;
  due_date: string | null;
  personal_project_id: string | null;
  personal_project_name: string | null;
  version: number;
  key: string;
  updated_at: string;
};

type InvolveTab = "assigned" | "assigned_by";

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isOpenStage(stage: Stage) {
  return stage !== "successfully_done";
}

function DashCard({
  title,
  titleHint,
  actions,
  children,
  className = "",
}: {
  title?: ReactNode;
  titleHint?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`ms-dash-card ${className}`.trim()}>
      <header className="ms-dash-card-head">
        <div className="ms-dash-card-title-wrap">
          {typeof title === "string" ? (
            <h2 className="ms-dash-card-title">{title}</h2>
          ) : title ? (
            <div className="ms-dash-card-title">{title}</div>
          ) : (
            <span />
          )}
          {titleHint ? (
            <span className="ms-dash-info" title={titleHint} aria-label={titleHint}>
              <Info size={14} />
            </span>
          ) : null}
        </div>
        <div className="ms-dash-card-tools">
          {actions}
          <span className="ms-dash-tool" aria-hidden>
            <GripVertical size={14} />
          </span>
          <span className="ms-dash-tool" aria-hidden>
            <Maximize2 size={14} />
          </span>
        </div>
      </header>
      <div className="ms-dash-card-body">{children}</div>
    </section>
  );
}

function CardEmpty({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="ms-dash-empty">
      <p>{message}</p>
      {actionLabel && onAction ? (
        <button type="button" className="btn primary ms-dash-cta" onClick={onAction}>
          <Plus size={15} /> {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export default function MySpaceTasksPage() {
  const { t } = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session } = useSession();
  const { error } = useToast();
  const confirm = useConfirm();
  useCrumbs([{ label: t("nav.my_space") }, { label: t("my_space.tasks.title") }]);
  const focusPersonal = searchParams.get("focus") === "personal";

  useEffect(() => {
    if (!focusPersonal) return;
    const el = document.getElementById("ms-personal-list");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focusPersonal]);

  const [newOpen, setNewOpen] = useState(false);
  const [involveTab, setInvolveTab] = useState<InvolveTab>("assigned");
  const [involveQ, setInvolveQ] = useState("");

  const assigned = useApi<{ items: WorkspaceTask[] }>("/tasks?scope=assigned&limit=40&sort=updated");
  const assignedBy = useApi<{ items: WorkspaceTask[] }>("/tasks?scope=assigned_by&limit=40&sort=updated");
  const personal = useApi<{ items: PersonalTask[] }>("/personal-tasks");

  const assignedItems = assigned.data?.items ?? [];
  const assignedByItems = assignedBy.data?.items ?? [];
  const personalItems = personal.data?.items ?? [];

  const today = todayIso();
  const todayOverdue = useMemo(
    () =>
      assignedItems.filter((task) => {
        if (!task.due_date || !isOpenStage(task.stage)) return false;
        return task.due_date <= today;
      }),
    [assignedItems, today],
  );

  const involveSource = involveTab === "assigned" ? assignedItems : assignedByItems;
  const involveFiltered = useMemo(() => {
    const q = involveQ.trim().toLowerCase();
    if (!q) return involveSource;
    return involveSource.filter(
      (task) =>
        task.title.toLowerCase().includes(q) ||
        task.key.toLowerCase().includes(q) ||
        (task.project_name ?? "").toLowerCase().includes(q),
    );
  }, [involveSource, involveQ]);

  const setStage = async (task: PersonalTask, to: Stage) => {
    try {
      await patch(`/personal-tasks/${task.id}`, { expected_version: task.version, stage: to });
      invalidateAll();
      personal.refresh();
    } catch (e) {
      error(e);
    }
  };

  const removePersonal = async (task: PersonalTask) => {
    const ok = await confirm({
      title: t("my_space.tasks.delete_personal"),
      message: t("my_space.tasks.delete_personal_confirm", { title: task.title }),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (!ok) return;
    try {
      await del(`/personal-tasks/${task.id}`);
      invalidateAll();
      personal.refresh();
    } catch (e) {
      error(e);
    }
  };

  const renderWorkspaceRows = (items: WorkspaceTask[]) => (
    <ul className="ms-dash-list">
      {items.map((task) => (
        <li key={task.id} className="ms-dash-row">
          <button type="button" className="ms-dash-row-main" onClick={() => openTask(router, task.key)}>
            <span className="ms-dash-row-title">{task.title}</span>
            <span className="ms-dash-row-meta">
              {task.project_name ? <span className="muted tiny">{task.project_name}</span> : null}
              {task.due_date ? <span className="muted tiny">{task.due_date}</span> : null}
            </span>
          </button>
          <StageChip stage={task.stage} />
        </li>
      ))}
    </ul>
  );

  const involveLoading =
    (involveTab === "assigned" && assigned.loading && !assigned.data) ||
    (involveTab === "assigned_by" && assignedBy.loading && !assignedBy.data);
  const involveError = involveTab === "assigned" ? assigned.error : assignedBy.error;
  const involveRetry = involveTab === "assigned" ? assigned.refresh : assignedBy.refresh;

  return (
    <div className="page stack ms-atelier ms-home" style={{ gap: 16 }}>
      <div className="page-head ms-home-head">
        <div>
          <h1>{t("my_space.tasks.title")}</h1>
          <p className="page-sub">{t("my_space.tasks.subtitle")}</p>
        </div>
      </div>

      <div className="ms-dash-grid">
        {/* 1 — My Tasks (assigned) */}
        <DashCard title={t("my_space.tasks.card_my_tasks")}>
          {assigned.error ? <ErrorState message={assigned.error.message} onRetry={assigned.refresh} /> : null}
          {assigned.loading && !assigned.data ? <Spinner /> : null}
          {!assigned.loading && assignedItems.length === 0 ? (
            <CardEmpty
              message={t("my_space.tasks.card_my_tasks_empty")}
              actionLabel={t("my_space.tasks.add_task")}
              onAction={() => setNewOpen(true)}
            />
          ) : null}
          {assignedItems.length > 0 ? renderWorkspaceRows(assignedItems) : null}
        </DashCard>

        {/* 2 — Today & Overdue */}
        <DashCard
          title={t("my_space.tasks.card_today")}
          actions={
            <Link href="/my-space/today" className="btn" style={{ padding: "4px 8px", fontSize: 12 }}>
              {t("my_space.tasks.open_today")}
            </Link>
          }
        >
          {assigned.error ? <ErrorState message={assigned.error.message} onRetry={assigned.refresh} /> : null}
          {assigned.loading && !assigned.data ? <Spinner /> : null}
          {!assigned.loading && todayOverdue.length === 0 ? (
            <CardEmpty
              message={t("my_space.tasks.card_today_empty")}
              actionLabel={t("my_space.tasks.open_today")}
              onAction={() => router.push("/my-space/today")}
            />
          ) : null}
          {todayOverdue.length > 0 ? (
            <>
              {renderWorkspaceRows(todayOverdue)}
              <Link href="/my-space/today" className="btn ms-dash-inline-add">
                {t("my_space.tasks.open_today")}
              </Link>
            </>
          ) : null}
        </DashCard>

        {/* 3 — Personal List */}
        <DashCard
          title={t("my_space.tasks.card_personal")}
          titleHint={t("my_space.tasks.card_personal_hint")}
          className={focusPersonal ? "is-focused" : ""}
        >
          <div id="ms-personal-list" />
          {personal.error ? <ErrorState message={personal.error.message} onRetry={personal.refresh} /> : null}
          {personal.loading && !personal.data ? <Spinner /> : null}
          {!personal.loading && personalItems.length === 0 ? (
            <CardEmpty
              message={t("my_space.tasks.card_personal_empty")}
              actionLabel={t("my_space.tasks.create_task")}
              onAction={() => setNewOpen(true)}
            />
          ) : null}
          {personalItems.length > 0 ? (
            <ul className="ms-dash-list">
              {personalItems.map((task) => (
                <li key={task.id} className="ms-dash-row">
                  <div className="ms-dash-row-main">
                    <span className="ms-dash-row-title">{task.title}</span>
                    {task.personal_project_name ? (
                      <span className="muted tiny">{task.personal_project_name}</span>
                    ) : null}
                  </div>
                  <StageMenu
                    stage={task.stage}
                    role={(session?.me.role as any) || "employee"}
                    onSelect={(to) => void setStage(task, to)}
                  />
                  <button type="button" className="btn" onClick={() => void removePersonal(task)}>
                    {t("common.delete")}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {personalItems.length > 0 ? (
            <button type="button" className="btn ms-dash-inline-add" onClick={() => setNewOpen(true)}>
              <Plus size={14} /> {t("my_space.tasks.create_task")}
            </button>
          ) : null}
        </DashCard>

        {/* 4 — Assigned / Delegated (ClickUp-style dual tab card) */}
        <DashCard
          className="ms-dash-card-involve"
          title={
            <div className="ms-dash-involve-tabs" role="tablist" aria-label={t("my_space.tasks.card_involve")}>
              <button
                type="button"
                role="tab"
                aria-selected={involveTab === "assigned"}
                className={`ms-dash-involve-tab${involveTab === "assigned" ? " active" : ""}`}
                onClick={() => setInvolveTab("assigned")}
              >
                {t("my_space.tasks.involve_assigned")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={involveTab === "assigned_by"}
                className={`ms-dash-involve-tab${involveTab === "assigned_by" ? " active" : ""}`}
                onClick={() => setInvolveTab("assigned_by")}
              >
                {t("my_space.tasks.involve_assigned_by")}
              </button>
            </div>
          }
        >
          <div className="ms-dash-filters">
            <button type="button" className="btn ms-dash-filter-btn" disabled>
              <Filter size={14} /> {t("my_space.tasks.filter")}
            </button>
            <label className="ms-dash-search">
              <Search size={14} />
              <input
                value={involveQ}
                onChange={(e) => setInvolveQ(e.target.value)}
                placeholder={t("my_space.tasks.search")}
                aria-label={t("my_space.tasks.search")}
              />
            </label>
            <span className="ms-dash-range muted tiny">
              <CalendarDays size={13} /> {t("my_space.tasks.range_90")}
            </span>
          </div>

          {involveError ? <ErrorState message={involveError.message} onRetry={involveRetry} /> : null}
          {involveLoading ? <Spinner /> : null}
          {!involveLoading && involveFiltered.length === 0 ? (
            <div className="ms-dash-empty ms-dash-empty-compact">
              <p>
                {involveQ.trim()
                  ? t("my_space.tasks.involve_no_match")
                  : involveTab === "assigned"
                    ? t("my_space.tasks.card_my_tasks_empty")
                    : t("my_space.tasks.involve_assigned_by_empty")}
              </p>
              {involveQ.trim() ? (
                <button type="button" className="btn" onClick={() => setInvolveQ("")}>
                  {t("my_space.tasks.clear_filters")}
                </button>
              ) : null}
            </div>
          ) : null}
          {!involveLoading && involveFiltered.length > 0 ? renderWorkspaceRows(involveFiltered) : null}
        </DashCard>
      </div>

      <PersonalTaskComposer
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={() => personal.refresh?.()}
      />
    </div>
  );
}

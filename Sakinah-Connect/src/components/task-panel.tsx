"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Calendar, Check, CornerUpLeft, Paperclip, Pencil, Plus, Send, Trash2, X } from "lucide-react";
import { ApiError, del, get, invalidateAll, newKey, patch, post, upload, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { fmtBytes, fmtDate, fmtTime, fmtTimeOnly, isOverdueDate, taskNumber } from "@/lib/shared/format";
import {
  BOARD_STAGES,
  EVENT_TYPES,
  PRIORITIES,
  type EventType,
  type Priority,
  type Stage,
} from "@/lib/shared/constants";
import { useConfirm, useSession, useToast } from "./providers";
import { useCrumbSetter } from "./shell";
import { Avatar, Chip, Empty, ErrorState, Field, Modal, Spinner, StageMenu, Tabs } from "./ui";
import { WhiteboardTab } from "./task-whiteboard";
import { NotesTab } from "./task-notes";

function urgencyLevel(p: number): Priority {
  return p >= 5 ? 5 : p <= 1 ? 1 : 3;
}

function UrgencyDotsView({ value, label }: { value: number; label: string }) {
  const level = urgencyLevel(value);
  const dots = level === 5 ? 3 : level === 3 ? 2 : 1;
  const tone = level === 5 ? "high" : level === 3 ? "medium" : "low";
  return (
    <span className={`sp-urgency tone-${tone}`} title={label} aria-label={label}>
      {Array.from({ length: dots }, (_, i) => (
        <span key={i} className="sp-urgency-dot" />
      ))}
    </span>
  );
}

function estimateClock(minutes: number | null | undefined) {
  if (minutes == null || minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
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
  const mins = /^(\d+)\s*(m|min|mins|minute|minutes)$/.exec(s.replace(/\s+/g, " "));
  if (mins) {
    const n = Number(mins[1]);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n);
  }
  return null;
}

/** Set ?task= (and optional ?comment=) on the current URL so TaskPanelHost opens. */
export function openTask(router: { push: (href: string, opts?: { scroll?: boolean }) => void }, key: string, comment?: string) {
  if (typeof window === "undefined") return;
  const p = new URLSearchParams(window.location.search);
  p.set("task", key);
  if (comment) p.set("comment", comment);
  else p.delete("comment");
  router.push(`${window.location.pathname}?${p.toString()}`, { scroll: false });
}

export function useOpenTask() {
  const router = useRouter();
  return useCallback((key: string, comment?: string) => openTask(router, key, comment), [router]);
}

type TabId = "overview" | "notes" | "comments" | "files" | "whiteboard" | "meetings" | "activity";

function friendlyReadyIssue(t: (k: string, vars?: Record<string, string | number>) => string, issue: { code: string; message: string }) {
  const key = `task.ready_issue.${issue.code}`;
  const mapped = t(key);
  if (mapped && mapped !== key) return mapped;
  return issue.message.replace(/^"|"$/g, "");
}

export function TaskPanelHost() {
  const sp = useSearchParams();
  const taskKey = sp.get("task");
  if (!taskKey) return null;
  return <TaskPanel taskKey={taskKey} focusComment={sp.get("comment")} initialTab={sp.get("tab")} />;
}

function TaskPanel({ taskKey, focusComment, initialTab }: { taskKey: string; focusComment: string | null; initialTab: string | null }) {
  const { t, lang } = useT();
  const { session } = useSession();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const setCrumbs = useCrumbSetter();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabFromUrl = (["overview", "notes", "comments", "files", "whiteboard", "meetings", "activity"] as const).includes(
    initialTab as TabId,
  )
    ? (initialTab as TabId)
    : null;
  const [tab, setTab] = useState<TabId>(focusComment ? "comments" : tabFromUrl ?? "overview");
  const [stageBusy, setStageBusy] = useState(false);
  const [readyGaps, setReadyGaps] = useState<{ code: string; message: string }[] | null>(null);
  const { data, error: loadErr, loading, refresh } = useApi<{
    task: any;
    checks: any[];
    links: any[];
    blockers: any[];
    readiness: { ready: boolean; issues: { code: string; message: string }[] };
    can_edit_planning?: boolean;
    can_edit_as_assignee?: boolean;
    can_edit_notes?: boolean;
    crumbs: {
      project_id: string | null;
      project_name: string | null;
      sprint_id?: string | null;
      sprint_name?: string | null;
      milestone_id: string | null;
      milestone_title: string | null;
    };
  }>(`/tasks/${encodeURIComponent(taskKey)}`);
  const [headerEditing, setHeaderEditing] = useState(false);
  const [headerBusy, setHeaderBusy] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftAssignee, setDraftAssignee] = useState("");
  const [draftCollabs, setDraftCollabs] = useState<string[]>([]);
  const [draftUrgency, setDraftUrgency] = useState<Priority>(3);
  const [draftDue, setDraftDue] = useState("");
  const [draftEstimate, setDraftEstimate] = useState("");
  const [partyOpts, setPartyOpts] = useState<{ id: string; display_name: string }[]>([]);

  const close = () => {
    const p = new URLSearchParams(searchParams.toString());
    p.delete("task");
    p.delete("comment");
    p.delete("tab");
    const q = p.toString();
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  // Keep the page behind still while the task panel scrolls on its own.
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPadding = body.style.paddingRight;
    const scrollbarGap = window.innerWidth - html.clientWidth;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (scrollbarGap > 0) body.style.paddingRight = `${scrollbarGap}px`;
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.paddingRight = prevBodyPadding;
    };
  }, []);

  useEffect(() => {
    if (!data?.task || !data.crumbs) return;
    const c = data.crumbs;
    const projectLabel = c.project_name || t("projects.title");
    const projectHref = c.project_id ? `/projects/${c.project_id}` : "/projects";
    setCrumbs([
      { label: t("sprints.title"), href: "/sprints" },
      ...(c.sprint_id ? [{ label: c.sprint_name || t("sprints.title"), href: `/sprints/${c.sprint_id}` }] : []),
      { label: t("projects.title"), href: "/projects" },
      { label: projectLabel, href: projectHref },
      { label: data.task.title || data.task.key },
    ]);
    return () => {
      setCrumbs([
        { label: t("sprints.title"), href: "/sprints" },
        ...(c.sprint_id ? [{ label: c.sprint_name || t("sprints.title"), href: `/sprints/${c.sprint_id}` }] : []),
        { label: t("projects.title"), href: "/projects" },
        { label: projectLabel, href: projectHref },
      ]);
    };
  }, [data?.task?.id, data?.task?.title, data?.crumbs, setCrumbs, t]);

  const withReopen = async <T,>(message: string, run: (confirm_reopen: boolean) => Promise<T>): Promise<T | null> => {
    try {
      return await run(false);
    } catch (e) {
      const err = e as ApiError;
      if (err?.code === "reopen_confirmation_required") {
        const ok = await confirm({ title: t("task.reopen_title"), message: err.message || message, confirmLabel: t("task.reopen_confirm") });
        if (!ok) return null;
        return await run(true);
      }
      throw e;
    }
  };

  const isAssignee = !!data?.task?.assignee_id && data.task.assignee_id === session?.me.id;
  const canEditHeader = !!data?.can_edit_as_assignee || isAssignee;

  useEffect(() => {
    setHeaderEditing(false);
    setHeaderBusy(false);
  }, [taskKey]);

  useEffect(() => {
    const task = data?.task;
    if (!task || headerEditing) return;
    setDraftTitle(task.title ?? "");
    setDraftAssignee(task.assignee_id ?? "");
    setDraftCollabs((task.collaborators ?? []).map((c: { id: string }) => c.id));
    setDraftUrgency(urgencyLevel(Number(task.priority ?? 3)));
    setDraftDue(task.due_date ? String(task.due_date).slice(0, 10) : "");
    setDraftEstimate(estimateClock(task.estimate_minutes));
  }, [data?.task, headerEditing]);

  useEffect(() => {
    const fromSession = (session?.members ?? [])
      .filter((m) => m.state !== "inactive")
      .map((m) => ({ id: m.id, display_name: m.display_name }));
    const projectId = data?.task?.project_id as string | null | undefined;
    if (!projectId) {
      setPartyOpts(fromSession.sort((a, b) => a.display_name.localeCompare(b.display_name)));
      return;
    }
    let cancelled = false;
    get<{
      project: {
        department_id?: string | null;
        collaborating_departments?: { id: string; name: string }[] | null;
      };
    }>(`/projects/${projectId}`)
      .then((r) => {
        // Owning + collaborating departments — same pool assertAssignable accepts.
        const deptIds = [
          r.project?.department_id,
          ...(r.project?.collaborating_departments ?? []).map((d) => d.id),
        ].filter(Boolean) as string[];
        if (!deptIds.length) return [] as { id: string; display_name: string }[];
        return get<{ items: { id: string; display_name: string; state?: string }[] }>(
          `/departments/members?ids=${encodeURIComponent(deptIds.join(","))}`,
        ).then((m) =>
          m.items.filter((x) => x.state !== "inactive").map((x) => ({ id: x.id, display_name: x.display_name })),
        );
      })
      .then((deptMembers) => {
        if (cancelled) return;
        // Prefer project-department roster only so the picker cannot offer invalid people.
        const list = (deptMembers ?? []).length ? deptMembers! : fromSession;
        const map = new Map<string, { id: string; display_name: string }>();
        for (const m of list) map.set(m.id, m);
        // Keep current assignee / collaborators visible even if membership drifted.
        const task = data?.task;
        if (task?.assignee_id && task.assignee_name) {
          map.set(task.assignee_id, { id: task.assignee_id, display_name: task.assignee_name });
        }
        for (const c of (task?.collaborators ?? []) as { id: string; display_name: string }[]) {
          map.set(c.id, { id: c.id, display_name: c.display_name });
        }
        setPartyOpts([...map.values()].sort((a, b) => a.display_name.localeCompare(b.display_name)));
      })
      .catch(() => {
        if (!cancelled) {
          setPartyOpts(fromSession.sort((a, b) => a.display_name.localeCompare(b.display_name)));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session?.members, data?.task?.project_id, data?.task?.assignee_id, data?.task?.assignee_name, data?.task?.collaborators]);

  const startHeaderEdit = (opts?: { toggleCollaboratorId?: string }) => {
    if (!canEditHeader || !data?.task) return;
    const task = data.task;
    setDraftTitle(task.title ?? "");
    setDraftAssignee(task.assignee_id ?? "");
    const currentCollabs: string[] = ((task.collaborators ?? []) as { id: string }[]).map((c) => c.id);
    const toggleId = opts?.toggleCollaboratorId;
    setDraftCollabs(
      toggleId && toggleId !== task.assignee_id
        ? currentCollabs.includes(toggleId)
          ? currentCollabs.filter((id: string) => id !== toggleId)
          : [...currentCollabs, toggleId]
        : currentCollabs,
    );
    setDraftUrgency(urgencyLevel(Number(task.priority ?? 3)));
    setDraftDue(task.due_date ? String(task.due_date).slice(0, 10) : "");
    setDraftEstimate(estimateClock(task.estimate_minutes));
    setHeaderEditing(true);
  };

  const saveHeader = async () => {
    if (!data?.task || !canEditHeader) return;
    const task = data.task;
    const title = draftTitle.trim();
    if (!title) {
      toast(t("task.title_required"), "error");
      return;
    }
    const estimateRaw = draftEstimate.trim();
    let estimate_minutes: number | null = null;
    if (estimateRaw) {
      const parsed = parseEstimateInput(estimateRaw);
      if (parsed == null) {
        toast(t("sprint_board.estimate_hint"), "error");
        return;
      }
      estimate_minutes = parsed;
    }
    setHeaderBusy(true);
    try {
      const body: Record<string, unknown> = {
        expected_version: task.version,
        title,
        assignee_id: draftAssignee || null,
        collaborator_ids: draftCollabs.filter((id) => id && id !== draftAssignee),
        priority: draftUrgency,
        due_date: draftDue || null,
        estimate_minutes,
      };
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        patch(`/tasks/${task.id}`, { ...body, confirm_reopen }),
      );
      toast(t("common.saved"), "success");
      setHeaderEditing(false);
      refresh();
      invalidateAll();
    } catch (e) {
      error(e);
    } finally {
      setHeaderBusy(false);
    }
  };

  const changeStage = async (to: Stage) => {
    if (!data?.task || to === data.task.stage) return;
    if (!canEditHeader) {
      toast(t("sprint_board.status_assignee_only"), "error");
      return;
    }
    setStageBusy(true);
    try {
      const body: Record<string, unknown> = { to, expected_version: data.task.version };
      if (data.task.stage === "successfully_done") {
        body.note = t("sprint_board.stage.reopen_note");
      }
      await post(`/tasks/${data.task.id}/stage`, body, newKey());
      toast(t("task.stage_updated"), "success");
      refresh();
      invalidateAll();
    } catch (e) {
      const err = e as ApiError;
      if (
        err.code === "owner_only_stage" ||
        err.code === "owner_only" ||
        err.code === "assignee_only_status" ||
        err.code === "assignee_required_for_status"
      )
        toast(err.message || t("sprint_board.status_assignee_only"), "error");
      else if (err.code === "not_ready_for_review") {
        const issues = (err.details?.issues as { code: string; message: string }[] | undefined) ?? data?.readiness?.issues ?? [];
        setReadyGaps(issues);
        setTab("overview");
      } else error(e);
    } finally {
      setStageBusy(false);
    }
  };

  const role = session?.me.role ?? "employee";
  const tz = session?.workspace.timezone ?? "Africa/Cairo";
  const task = data?.task;
  const roster = partyOpts.length
    ? partyOpts
    : (session?.members ?? [])
        .filter((m) => m.state !== "inactive")
        .map((m) => ({ id: m.id, display_name: m.display_name }))
        .sort((a, b) => a.display_name.localeCompare(b.display_name));
  const boardStageLabels: Partial<Record<Stage, string>> = {
    todo: t("sprint_board.stage.todo"),
    in_progress: t("sprint_board.stage.in_progress"),
    successfully_done: t("sprint_board.stage.completed"),
  };
  const overdue = task ? isOverdueDate(task.due_date, task.stage, tz) : false;

  return (
    <>
      <div className="scrim" onClick={close} />
      <Modal
        open={!!readyGaps}
        onClose={() => setReadyGaps(null)}
        title={t("task.ready_checklist_title")}
        subtitle={t("task.ready_checklist_hint")}
        small
      >
        <ul className="ready-gap-list">
          {(readyGaps ?? []).map((i, n) => (
            <li key={n} className="ready-gap-item">
              <span className="ready-gap-dot" aria-hidden />
              <span>{friendlyReadyIssue(t, i)}</span>
            </li>
          ))}
        </ul>
        <div className="row end gap8" style={{ marginTop: 14 }}>
          <button type="button" className="btn primary" onClick={() => setReadyGaps(null)}>
            {t("task.ready_checklist_ok")}
          </button>
        </div>
      </Modal>
      <aside className="side-panel" role="dialog" aria-modal="true" aria-label={task?.title ?? t("task.panel")}>
        <div className="sp-head">
          <div className="grow sp-head-main" style={{ minWidth: 0 }}>
            {task && (
              <>
                <div className="sp-head-top">
                  <div className="row gap8" style={{ minWidth: 0, flexWrap: "wrap" }}>
                    {(data?.crumbs?.project_name || task.project_name) && (
                      <span className="sp-task-ref" title={task.key}>
                        {t("task.ref", {
                          project: data?.crumbs?.project_name || task.project_name,
                        })}
                      </span>
                    )}
                    <UrgencyDotsView
                      value={headerEditing ? draftUrgency : Number(task.priority ?? 3)}
                      label={t(`urgency.${urgencyLevel(headerEditing ? draftUrgency : Number(task.priority ?? 3))}`)}
                    />
                    {overdue && <span className="chip red">{t("task.overdue")}</span>}
                  </div>
                  <div className="sp-head-actions">
                    {canEditHeader && !headerEditing && (
                      <button type="button" className="btn" onClick={() => startHeaderEdit()}>
                        <Pencil size={13} /> {t("common.edit")}
                      </button>
                    )}
                    {headerEditing && (
                      <>
                        <button
                          type="button"
                          className="btn"
                          disabled={headerBusy}
                          onClick={() => setHeaderEditing(false)}
                        >
                          {t("common.cancel")}
                        </button>
                        <button type="button" className="btn primary" disabled={headerBusy} onClick={() => void saveHeader()}>
                          {headerBusy ? <Spinner size={13} /> : t("common.save")}
                        </button>
                      </>
                    )}
                    {canEditHeader ? (
                      <StageMenu
                        stage={task.stage as Stage}
                        role={role}
                        onSelect={changeStage}
                        pending={stageBusy}
                        compact
                        fixed
                        freeMove
                        stages={BOARD_STAGES}
                        labels={boardStageLabels}
                      />
                    ) : (
                      <span
                        className={`stage-btn ${
                          task.stage === "successfully_done" ? "green" : task.stage === "todo" ? "gray" : "amber"
                        } compact`}
                        title={t("sprint_board.status_assignee_only")}
                      >
                        {boardStageLabels[
                          task.stage === "successfully_done"
                            ? "successfully_done"
                            : task.stage === "todo"
                              ? "todo"
                              : "in_progress"
                        ] ?? t(`stage.${task.stage}`)}
                      </span>
                    )}
                    <button className="icon-btn" onClick={close} aria-label={t("common.close")}>
                      <X size={16} />
                    </button>
                  </div>
                </div>

                {headerEditing ? (
                  <div className="sp-title-row">
                    <span className="sp-title-prefix">{t("task.name_label")}</span>
                    <input
                      className="sp-title-input"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      maxLength={160}
                      disabled={headerBusy}
                      aria-label={t("task.title")}
                    />
                  </div>
                ) : (
                  <h2 className="sp-title">
                    <span className="sp-title-prefix">{t("task.name_label")}</span>
                    {task.title}
                  </h2>
                )}

                <div className={`tp-props sp-props${headerEditing ? " tp-props-editable" : " tp-props-readonly"}`}>
                  <div className="tp-prop">
                    <span className="tp-prop-label">{t("task.assignee")}</span>
                    <div className="tp-prop-value">
                      {headerEditing ? (
                        <select
                          className="tp-prop-control"
                          value={draftAssignee}
                          disabled={headerBusy}
                          onChange={(e) => {
                            const next = e.target.value;
                            setDraftAssignee(next);
                            setDraftCollabs((prev) => prev.filter((id) => id !== next));
                          }}
                        >
                          <option value="">{t("task.unassigned")}</option>
                          {roster.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.display_name}
                            </option>
                          ))}
                        </select>
                      ) : task.assignee_name ? (
                        <>
                          <Avatar name={task.assignee_name} size={22} />
                          <span>
                            {task.assignee_name}
                            {task.assignee_role ? <span className="muted"> · {t(`role.${task.assignee_role}`)}</span> : null}
                          </span>
                        </>
                      ) : (
                        <span className="muted">{t("task.unassigned")}</span>
                      )}
                    </div>
                  </div>

                  <div className="tp-prop">
                    <span className="tp-prop-label">{t("task.assigned_by")}</span>
                    <div className="tp-prop-value">
                      {task.assigned_by_name ? (
                        <>
                          <Avatar name={task.assigned_by_name} size={22} />
                          <span>
                            {task.assigned_by_name}
                            {task.assigned_by_role ? (
                              <span className="muted"> · {t(`role.${task.assigned_by_role}`)}</span>
                            ) : null}
                          </span>
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </div>
                  </div>

                  <div className="tp-prop">
                    <span className="tp-prop-label">{t("task.collaborators")}</span>
                    <div className="tp-prop-value tp-prop-collab">
                      {headerEditing ? (
                        <>
                          {draftCollabs.length ? (
                            <div className="sp-collab-chips">
                              {draftCollabs.map((id) => {
                                const name = roster.find((m) => m.id === id)?.display_name ?? id;
                                return (
                                  <button
                                    key={id}
                                    type="button"
                                    className="sp-meta-chip is-removable"
                                    disabled={headerBusy}
                                    onClick={() => setDraftCollabs((prev) => prev.filter((x) => x !== id))}
                                    aria-label={t("common.delete")}
                                  >
                                    <Avatar name={name} size={18} />
                                    {name}
                                    <X size={12} />
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                          <select
                            className="tp-prop-control"
                            value=""
                            disabled={headerBusy}
                            aria-label={t("task.collaborators")}
                            onChange={(e) => {
                              const id = e.target.value;
                              if (!id || id === draftAssignee) return;
                              setDraftCollabs((prev) =>
                                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                              );
                            }}
                          >
                            <option value="">
                              {draftCollabs.length ? t("task.collaborators_edit") : t("task.add_collaborator")}
                            </option>
                            {roster
                              .filter((m) => m.id !== draftAssignee)
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {draftCollabs.includes(m.id) ? "✓ " : ""}
                                  {m.display_name}
                                </option>
                              ))}
                          </select>
                        </>
                      ) : canEditHeader ? (
                        <div className="sp-collab-edit">
                          {(task.collaborators ?? []).length ? (
                            <div className="sp-collab-chips">
                              {(task.collaborators as { id: string; display_name: string }[]).map((c) => (
                                <span key={c.id} className="sp-meta-chip">
                                  <Avatar name={c.display_name} size={18} />
                                  {c.display_name}
                                </span>
                              ))}
                            </div>
                          ) : null}
                          <select
                            className="tp-prop-control"
                            value=""
                            aria-label={t("task.collaborators")}
                            onChange={(e) => {
                              const id = e.target.value;
                              if (!id || id === task.assignee_id) return;
                              startHeaderEdit({ toggleCollaboratorId: id });
                            }}
                          >
                            <option value="">
                              {(task.collaborators ?? []).length
                                ? t("task.collaborators_edit")
                                : t("task.add_collaborator")}
                            </option>
                            {roster
                              .filter((m) => m.id !== task.assignee_id)
                              .map((m) => {
                                const selected = (task.collaborators ?? []).some(
                                  (c: { id: string }) => c.id === m.id,
                                );
                                return (
                                  <option key={m.id} value={m.id}>
                                    {selected ? "✓ " : ""}
                                    {m.display_name}
                                  </option>
                                );
                              })}
                          </select>
                        </div>
                      ) : (task.collaborators ?? []).length ? (
                        (task.collaborators as { id: string; display_name: string }[]).map((c) => (
                          <span key={c.id} className="sp-meta-chip">
                            <Avatar name={c.display_name} size={18} />
                            {c.display_name}
                          </span>
                        ))
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </div>
                  </div>

                  <div className="tp-prop">
                    <span className="tp-prop-label">{t("task.urgency")}</span>
                    <div className="tp-prop-value">
                      {headerEditing ? (
                        <select
                          className="tp-prop-control"
                          value={draftUrgency}
                          disabled={headerBusy}
                          onChange={(e) => setDraftUrgency(Number(e.target.value) as Priority)}
                        >
                          {PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {t(`urgency.${p}`)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <>
                          <UrgencyDotsView
                            value={Number(task.priority ?? 3)}
                            label={t(`urgency.${urgencyLevel(Number(task.priority ?? 3))}`)}
                          />
                          <span>{t(`urgency.${urgencyLevel(Number(task.priority ?? 3))}`)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="tp-prop">
                    <span className="tp-prop-label">{t("task.due")}</span>
                    <div className={`tp-prop-value${overdue && !headerEditing ? " is-overdue" : ""}`}>
                      {headerEditing ? (
                        <input
                          className="tp-prop-control"
                          type="date"
                          value={draftDue}
                          disabled={headerBusy}
                          onChange={(e) => setDraftDue(e.target.value)}
                        />
                      ) : task.due_date ? (
                        fmtDate(task.due_date)
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </div>
                  </div>

                  <div className="tp-prop">
                    <span className="tp-prop-label">{t("task.estimated_time")}</span>
                    <div className="tp-prop-value">
                      {headerEditing ? (
                        <input
                          className="tp-prop-control"
                          value={draftEstimate}
                          placeholder={t("sprint_board.estimate_hint")}
                          disabled={headerBusy}
                          onChange={(e) => setDraftEstimate(e.target.value)}
                          aria-label={t("task.estimated_time")}
                        />
                      ) : canEditHeader ? (
                        <button
                          type="button"
                          className="tp-prop-inline-edit"
                          onClick={() => startHeaderEdit()}
                          aria-label={t("task.estimated_time")}
                        >
                          {task.estimate_minutes ? estimateClock(task.estimate_minutes) : <span className="muted">—</span>}
                        </button>
                      ) : task.estimate_minutes ? (
                        estimateClock(task.estimate_minutes)
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </div>
                  </div>

                  <div className="tp-prop">
                    <span className="tp-prop-label">{t("task.project")}</span>
                    <div className="tp-prop-value ellipsis" title={data.crumbs?.project_name ?? undefined}>
                      {data.crumbs?.project_name || task.project_name || <span className="muted">—</span>}
                    </div>
                  </div>

                  <div className="tp-prop">
                    <span className="tp-prop-label">{t("task.sprint")}</span>
                    <div
                      className="tp-prop-value ellipsis"
                      title={data.crumbs?.sprint_name ?? task.sprint_name ?? undefined}
                    >
                      {data.crumbs?.sprint_name || task.sprint_name || <span className="muted">—</span>}
                    </div>
                  </div>
                </div>
              </>
            )}
            {!task && loading && <Spinner />}
          </div>
        </div>

        <div className="sp-tabs">
          <Tabs
            label={t("task.tabs")}
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "overview", label: t("task.overview") },
              { id: "notes", label: t("task.notes") },
              { id: "comments", label: t("task.comments") },
              { id: "files", label: t("task.files") },
              { id: "whiteboard", label: t("task.whiteboard") },
              { id: "meetings", label: t("task.meetings") },
              { id: "activity", label: t("task.activity") },
            ]}
          />
        </div>

        <div className={`sp-body${tab === "whiteboard" || tab === "notes" ? " sp-body-whiteboard" : ""}`}>
          {loadErr && <ErrorState message={loadErr.message} onRetry={refresh} />}
          {loading && !data && (
            <div className="center-fill">
              <Spinner size={20} />
            </div>
          )}
          {task && tab === "overview" && (
            <OverviewTab
              task={task}
              roster={roster}
              onRefresh={() => {
                refresh();
                invalidateAll();
              }}
              withReopen={withReopen}
            />
          )}
          {task && tab === "notes" && (
            <NotesTab
              taskId={task.id}
              version={task.version}
              notesDoc={task.notes_doc}
              canEdit={!!data.can_edit_notes}
              withReopen={withReopen}
              onSaved={() => {
                refresh();
                invalidateAll();
              }}
            />
          )}
          {task && tab === "comments" && <CommentsTab taskId={task.id} taskKey={task.key} focusId={focusComment} tz={tz} lang={lang} />}
          {task && tab === "files" && (
            <FilesTab
              taskId={task.id}
              tz={tz}
              lang={lang}
              withReopen={withReopen}
              onRefresh={() => {
                refresh();
                invalidateAll();
              }}
            />
          )}
          {task && tab === "whiteboard" && <WhiteboardTab taskId={task.id} />}
          {task && tab === "meetings" && (
            <MeetingsTab taskId={task.id} projectId={task.project_id} tz={tz} lang={lang} />
          )}
          {task && tab === "activity" && <ActivityTab taskId={task.id} tz={tz} lang={lang} />}
        </div>
      </aside>
    </>
  );
}

function OverviewTab({
  task,
  roster,
  withReopen,
  onRefresh,
}: {
  task: any;
  roster: { id: string; display_name: string }[];
  withReopen: <T>(msg: string, run: (c: boolean) => Promise<T>) => Promise<T | null>;
  onRefresh: () => void;
}) {
  const { t } = useT();
  const { error, toast } = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const [subTitle, setSubTitle] = useState("");
  const [descDraft, setDescDraft] = useState(task.description ?? "");
  const [descBusy, setDescBusy] = useState(false);
  const [editingChildId, setEditingChildId] = useState<string | null>(null);
  const [editingChildTitle, setEditingChildTitle] = useState("");
  const [childBusyId, setChildBusyId] = useState<string | null>(null);

  useEffect(() => {
    setDescDraft(task.description ?? "");
  }, [task.id, task.description, task.version]);

  const saveDescription = async () => {
    const next = descDraft.trim();
    if (next === (task.description ?? "").trim()) return;
    setDescBusy(true);
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        patch(`/tasks/${task.id}`, { expected_version: task.version, description: next, confirm_reopen }),
      );
      toast(t("common.saved"), "success");
      onRefresh();
    } catch (e) {
      error(e);
    } finally {
      setDescBusy(false);
    }
  };

  const childTasks: any[] = task.child_tasks ?? [];

  /**
   * Subtask assignees = project/sprint team (same roster used to invite collaborators).
   * Picking someone who is not already on the parent invites them as a collaborator.
   */
  const teamAssignees = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of roster) map.set(m.id, m.display_name);
    if (task.assignee_id && task.assignee_name) map.set(task.assignee_id, task.assignee_name);
    for (const c of (task.collaborators ?? []) as { id: string; display_name: string }[]) {
      if (c?.id && c.display_name) map.set(c.id, c.display_name);
    }
    return [...map.entries()]
      .map(([id, display_name]) => ({ id, display_name }))
      .sort((a, b) => a.display_name.localeCompare(b.display_name));
  }, [roster, task.assignee_id, task.assignee_name, task.collaborators]);

  const addSub = async (e: FormEvent) => {
    e.preventDefault();
    if (!subTitle.trim()) return;
    try {
      const body: Record<string, unknown> = {
        title: subTitle.trim(),
        parent_task_id: task.id,
        priority: task.priority ?? 3,
        assignee_id: task.assignee_id ?? null,
      };
      if (task.project_id) body.project_id = task.project_id;
      else {
        const sid = task.sprint_id || task.effective_sprint_id;
        if (!sid) throw new ApiError(400, "validation", t("sprint_board.from_project_hint"));
        body.sprint_id = sid;
      }
      await post("/tasks", body, newKey());
      setSubTitle("");
      onRefresh();
    } catch (err) {
      error(err);
    }
  };

  const startEditChild = (c: { id: string; title: string }) => {
    setEditingChildId(c.id);
    setEditingChildTitle(c.title);
  };

  const saveChildTitle = async (c: { id: string; version: number; title: string }) => {
    const next = editingChildTitle.trim();
    if (!next || next === c.title) {
      setEditingChildId(null);
      return;
    }
    setChildBusyId(c.id);
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        patch(`/tasks/${c.id}`, { expected_version: c.version, title: next, confirm_reopen }),
      );
      setEditingChildId(null);
      toast(t("common.saved"), "success");
      onRefresh();
    } catch (err) {
      error(err);
    } finally {
      setChildBusyId(null);
    }
  };

  const saveChildAssignee = async (c: { id: string; version: number; assignee_id: string | null }, nextId: string | null) => {
    if ((c.assignee_id ?? null) === nextId) return;
    setChildBusyId(c.id);
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        patch(`/tasks/${c.id}`, { expected_version: c.version, assignee_id: nextId, confirm_reopen }),
      );
      // Invite onto the parent as a collaborator when assigning subtask work to a teammate.
      if (nextId && nextId !== task.assignee_id) {
        const existing = ((task.collaborators ?? []) as { id: string }[]).map((x) => x.id);
        if (!existing.includes(nextId)) {
          try {
            await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
              patch(`/tasks/${task.id}`, {
                expected_version: task.version,
                collaborator_ids: [...existing, nextId],
                confirm_reopen,
              }),
            );
          } catch {
            /* child assignee already saved; collaborator invite is best-effort */
          }
        }
      }
      onRefresh();
    } catch (err) {
      error(err);
    } finally {
      setChildBusyId(null);
    }
  };

  const deleteChild = async (c: { id: string; title: string }) => {
    const ok = await confirm({
      title: t("common.delete"),
      message: t("task.delete_subtask_confirm", { name: c.title }),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (!ok) return;
    setChildBusyId(c.id);
    try {
      await del(`/tasks/${c.id}?confirm=1`);
      if (editingChildId === c.id) setEditingChildId(null);
      toast(t("task.subtask_deleted"), "success");
      onRefresh();
    } catch (err) {
      error(err);
    } finally {
      setChildBusyId(null);
    }
  };

  const toggleChildDone = async (c: { id: string; version: number; stage: string; title: string }) => {
    const done = c.stage === "successfully_done";
    const to = done ? "todo" : "successfully_done";
    setChildBusyId(c.id);
    try {
      const body: Record<string, unknown> = { to, expected_version: c.version };
      if (done) body.note = t("task.subtask_reopen_note");
      await post(`/tasks/${c.id}/stage`, body, newKey());
      onRefresh();
    } catch (err) {
      const e = err as ApiError;
      if (
        e.code === "owner_only_stage" ||
        e.code === "owner_only" ||
        e.code === "self_approval" ||
        e.code === "assignee_only_status" ||
        e.code === "assignee_required_for_status"
      ) {
        toast(e.message || t("sprint_board.status_assignee_only"), "error");
      } else {
        error(err);
      }
    } finally {
      setChildBusyId(null);
    }
  };

  return (
    <div className="tp-overview">
      <section className="tp-block">
        <div className="tp-block-head">
          <span className="tp-block-title">{t("task.description")}</span>
        </div>
        <textarea
          className="tp-expected-input"
          rows={2}
          value={descDraft}
          disabled={descBusy}
          onChange={(e) => setDescDraft(e.target.value)}
          onBlur={() => void saveDescription()}
          placeholder={t("task.description_ph")}
          maxLength={8000}
          aria-label={t("task.description")}
        />
      </section>

      <section className="tp-block">
        <div className="tp-block-head">
          <span className="tp-block-title">{t("task.subtasks")}</span>
          <span className="muted tiny">
            {childTasks.length
              ? `${childTasks.filter((c) => c.stage === "successfully_done").length}/${childTasks.length}`
              : t("progress.no_subtasks")}
          </span>
        </div>
        <div className="tp-list">
          {childTasks.map((c: any) => {
            const busy = childBusyId === c.id;
            const editing = editingChildId === c.id;
            const done = c.stage === "successfully_done";
            return (
              <div key={c.id} className={`tp-child-row${done ? " is-done" : ""}`}>
                <button
                  type="button"
                  className={`tp-sub-check${done ? " checked" : ""}`}
                  aria-pressed={done}
                  aria-label={done ? t("task.subtask_mark_open") : t("task.subtask_mark_done")}
                  title={done ? t("task.subtask_mark_open") : t("task.subtask_mark_done")}
                  disabled={busy}
                  onClick={() => void toggleChildDone(c)}
                >
                  {done ? <Check size={12} strokeWidth={3} aria-hidden /> : null}
                </button>
                {editing ? (
                  <input
                    className="grow tp-child-edit"
                    value={editingChildTitle}
                    disabled={busy}
                    autoFocus
                    maxLength={160}
                    aria-label={t("task.title")}
                    onChange={(e) => setEditingChildTitle(e.target.value)}
                    onBlur={() => void saveChildTitle(c)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void saveChildTitle(c);
                      }
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setEditingChildId(null);
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="tp-child-open ellipsis grow"
                    onClick={() => openTask(router, c.key)}
                    title={c.title}
                  >
                    {c.title}
                  </button>
                )}
                <label className="tp-child-assignee" title={t("task.assignee")}>
                  {c.assignee_name ? <Avatar name={c.assignee_name} size={18} /> : null}
                  <select
                    className="tp-child-assignee-select"
                    value={c.assignee_id ?? ""}
                    disabled={busy || (!teamAssignees.length && !c.assignee_id)}
                    aria-label={t("task.assignee")}
                    onChange={(e) => void saveChildAssignee(c, e.target.value || null)}
                  >
                    <option value="">{t("task.unassigned")}</option>
                    {teamAssignees.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.display_name}
                      </option>
                    ))}
                    {c.assignee_id && c.assignee_name && !teamAssignees.some((m) => m.id === c.assignee_id) ? (
                      <option value={c.assignee_id}>{c.assignee_name}</option>
                    ) : null}
                  </select>
                </label>
                <span className="mono tiny muted" title={c.key}>
                  {taskNumber(c.key)}
                </span>
                <Chip tone={done ? "green" : c.stage === "todo" ? "gray" : "amber"}>
                  {t(`stage.${c.stage}`)}
                </Chip>
                <button
                  type="button"
                  className="icon-btn"
                  title={t("common.edit")}
                  aria-label={t("common.edit")}
                  disabled={busy}
                  onClick={() => (editing ? void saveChildTitle(c) : startEditChild(c))}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={t("common.delete")}
                  aria-label={t("common.delete")}
                  disabled={busy}
                  onClick={() => void deleteChild(c)}
                >
                  {busy ? <Spinner size={14} /> : <Trash2 size={14} />}
                </button>
              </div>
            );
          })}
          <form className="tp-add-row" onSubmit={addSub}>
            <input className="grow" placeholder={t("task.add_subtask")} value={subTitle} onChange={(e) => setSubTitle(e.target.value)} />
            <button className="btn" type="submit" disabled={!subTitle.trim()}>
              {t("common.add")}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}

type MentionHit = { start: number; end: number; name: string; me: boolean };

function collectMentionHits(body: string, members: { id: string; display_name: string; email: string | null }[], meId?: string): MentionHit[] {
  const lower = body.toLowerCase();
  const raw: MentionHit[] = [];
  for (const m of members) {
    const tokens = [m.display_name, m.email].filter(Boolean) as string[];
    for (const token of tokens) {
      const needle = ("@" + token).toLowerCase();
      let from = 0;
      while (from < lower.length) {
        const i = lower.indexOf(needle, from);
        if (i < 0) break;
        raw.push({ start: i, end: i + needle.length, name: m.display_name, me: m.id === meId });
        from = i + needle.length;
      }
    }
  }
  raw.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: MentionHit[] = [];
  let cursor = 0;
  for (const h of raw) {
    if (h.start < cursor) continue;
    kept.push(h);
    cursor = h.end;
  }
  return kept;
}

function CommentBody({ body, members, meId }: { body: string; members: { id: string; display_name: string; email: string | null }[]; meId?: string }) {
  const hits = collectMentionHits(body, members, meId);
  if (!hits.length) {
    return <div className="comment-body">{body}</div>;
  }
  const nodes: ReactNode[] = [];
  let cursor = 0;
  hits.forEach((h, i) => {
    if (h.start > cursor) nodes.push(body.slice(cursor, h.start));
    nodes.push(
      <span key={`${h.start}-${i}`} className={`mention-chip${h.me ? " me" : ""}`} title={`@${h.name}`}>
        @{h.name}
      </span>,
    );
    cursor = h.end;
  });
  if (cursor < body.length) nodes.push(body.slice(cursor));
  return <div className="comment-body">{nodes}</div>;
}

function CommentsTab({ taskId, taskKey, focusId, tz, lang }: { taskId: string; taskKey: string; focusId: string | null; tz: string; lang: "en" | "ar" }) {
  const { t } = useT();
  const { session } = useSession();
  const { error, toast } = useToast();
  const { data, refresh } = useApi<{ items: any[] }>(`/tasks/${taskId}/comments`);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; author_name: string; body: string } | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const focusRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const members = session?.members.filter((m) => m.state !== "inactive") ?? [];
  const meId = session?.me.id;
  const byId = useCallback(() => {
    const map = new Map<string, any>();
    for (const c of data?.items ?? []) map.set(c.id, c);
    return map;
  }, [data?.items]);

  useEffect(() => {
    if (!focusId || !data) return;
    const el = document.getElementById(`cmt-${focusId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    const c = data.items.find((x) => x.id === focusId);
    if (c && !c.mine && c.revision && !c.receipt?.opened_at) {
      post(`/comments/${c.id}/open`, { revision: c.revision }).catch(() => null);
    }
  }, [focusId, data]);

  useEffect(() => {
    if (!listRef.current || focusId) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [data?.items?.length, focusId]);

  const mentionCandidates =
    mentionQuery === null
      ? []
      : members
          .filter((m) => m.id !== meId)
          .filter((m) => {
            const q = mentionQuery.toLowerCase();
            if (!q) return true;
            return m.display_name.toLowerCase().includes(q) || (m.email?.toLowerCase().includes(q) ?? false);
          })
          .slice(0, 6);

  const detectMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const m = before.match(/(^|[\s([{])@([^\s@]*)$/);
    if (!m) {
      setMentionQuery(null);
      return;
    }
    setMentionQuery(m[2]);
    setMentionIndex(0);
  };

  const insertMention = (m: { display_name: string }) => {
    const el = taRef.current;
    if (!el) return;
    const caret = el.selectionStart ?? body.length;
    const before = body.slice(0, caret);
    const after = body.slice(caret);
    const replaced = before.replace(/(^|[\s([{])@([^\s@]*)$/, `$1@${m.display_name} `);
    const next = replaced + after;
    setBody(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      const pos = replaced.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const startReply = (c: any) => {
    if (c.deleted || !c.body) return;
    setReplyTo({ id: c.id, author_name: c.author_name, body: c.body });
    requestAnimationFrame(() => taRef.current?.focus());
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await post(
        `/tasks/${taskId}/comments`,
        {
          body: body.trim(),
          parent_comment_id: replyTo?.id ?? null,
        },
        newKey(),
      );
      setBody("");
      setReplyTo(null);
      setMentionQuery(null);
      refresh();
      invalidateAll();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const markRead = async (c: any) => {
    try {
      await post(`/comments/${c.id}/read`, { revision: c.revision });
      toast(t("task.read"), "success");
      refresh();
    } catch (e) {
      error(e);
    }
  };

  const items = data?.items ?? [];
  const parents = byId();

  return (
    <div className="stack comments chat-thread">
      {!items.length && <Empty title={t("task.no_comments")} />}
      <div className="comment-list chat-list" ref={listRef}>
        {items.map((c) => {
          const parent = c.parent_comment_id ? parents.get(c.parent_comment_id) : null;
          return (
            <div
              key={c.id}
              id={`cmt-${c.id}`}
              ref={c.id === focusId ? focusRef : undefined}
              className={`chat-row${c.mine ? " is-mine" : ""}${c.id === focusId ? " focus" : ""}${c.deleted ? " deleted" : ""}`}
            >
              <Avatar name={c.author_name} size={34} owner={session?.members.find((m) => m.id === c.author_id)?.role === "super_admin"} />
              <div className="chat-bubble">
                <div className="chat-bubble-head">
                  <strong className="comment-author">{c.author_name}</strong>
                  {c.edited_at && <span className="muted tiny">({t("task.edited")})</span>}
                </div>
                {parent && !c.deleted ? (
                  <div className="chat-quote">
                    <strong className="chat-quote-author">{parent.author_name}</strong>
                    <div className="chat-quote-body">
                      {parent.deleted || !parent.body ? t("task.comment_deleted") : parent.body}
                    </div>
                  </div>
                ) : null}
                {c.deleted ? (
                  <div className="muted small">{t("task.comment_deleted")}</div>
                ) : (
                  <CommentBody body={c.body} members={members} meId={meId} />
                )}
                <div className="chat-bubble-foot">
                  <span className="comment-time muted tiny">{fmtTimeOnly(c.created_at, lang, tz)}</span>
                  {!c.deleted && (
                    <button type="button" className="comment-action chat-reply-btn" onClick={() => startReply(c)}>
                      <CornerUpLeft size={12} aria-hidden />
                      {t("task.reply")}
                    </button>
                  )}
                  {!c.mine && !c.deleted && !c.receipt?.read_at && (
                    <button type="button" className="comment-action" onClick={() => markRead(c)}>
                      {t("task.mark_read")}
                    </button>
                  )}
                </div>
                {c.mine && c.read_by?.length > 0 && (
                  <span className="muted tiny chat-read-by">
                    {t("task.read_by")}: {c.read_by.map((r: any) => r.name).join(", ")}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <form className="comment-compose chat-compose" onSubmit={send}>
        {replyTo ? (
          <div className="chat-replying">
            <div className="chat-replying-main">
              <span className="muted tiny">{t("task.replying_to", { name: replyTo.author_name })}</span>
              <div className="chat-replying-preview ellipsis">{replyTo.body}</div>
            </div>
            <button type="button" className="icon-btn" aria-label={t("common.cancel")} onClick={() => setReplyTo(null)}>
              <X size={14} />
            </button>
          </div>
        ) : null}
        <div className="comment-compose-box">
          <textarea
            ref={taRef}
            rows={2}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              detectMention(e.target.value, e.target.selectionStart ?? e.target.value.length);
            }}
            onKeyDown={(e) => {
              if (mentionQuery === null || !mentionCandidates.length) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setMentionIndex((i) => (i + 1) % mentionCandidates.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setMentionIndex((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
              } else if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                insertMention(mentionCandidates[mentionIndex]);
              } else if (e.key === "Escape") {
                e.preventDefault();
                setMentionQuery(null);
              }
            }}
            onClick={(e) => detectMention(body, (e.target as HTMLTextAreaElement).selectionStart)}
            onKeyUp={(e) => {
              if (["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) return;
              detectMention(body, (e.target as HTMLTextAreaElement).selectionStart);
            }}
            placeholder={t("task.comment_ph")}
          />
          {mentionQuery !== null && (
            <div className="mention-menu" role="listbox">
              {mentionCandidates.length === 0 ? (
                <div className="mention-empty muted tiny">{t("task.mention_none")}</div>
              ) : (
                mentionCandidates.map((m, i) => (
                  <button
                    key={m.id}
                    type="button"
                    role="option"
                    aria-selected={i === mentionIndex}
                    className={`mention-option${i === mentionIndex ? " active" : ""}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertMention(m);
                    }}
                  >
                    <Avatar name={m.display_name} size={22} />
                    <span className="mention-option-text">
                      <strong>{m.display_name}</strong>
                      {m.email && <span className="muted tiny">{m.email}</span>}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
        <div className="comment-compose-bar">
          <span className="muted tiny">{t("task.mention_hint")}</span>
          <button className="btn primary comment-post" type="submit" disabled={busy || !body.trim()}>
            {busy ? <Spinner /> : <Send size={14} />}
            {t("task.post_comment")}
          </button>
        </div>
      </form>
    </div>
  );
}

function FilesTab({
  taskId,
  tz,
  lang,
  withReopen,
  onRefresh,
}: {
  taskId: string;
  tz: string;
  lang: "en" | "ar";
  withReopen: <T>(msg: string, run: (c: boolean) => Promise<T>) => Promise<T | null>;
  onRefresh: () => void;
}) {
  const { t } = useT();
  const { error, toast } = useToast();
  const { data, refresh } = useApi<{ items: any[]; limit_bytes: number }>(`/tasks/${taskId}/attachments`);
  const [pct, setPct] = useState<number | null>(null);
  const [driveName, setDriveName] = useState("");
  const [driveUrl, setDriveUrl] = useState("");
  const [driveBusy, setDriveBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const onFile = async (file: File) => {
    try {
      setPct(0);
      await withReopen(t("task.reopen_hint"), async (confirm_reopen) => {
        const path = `/tasks/${taskId}/attachments${confirm_reopen ? "?confirm_reopen=1" : ""}`;
        return upload(path, file, setPct, newKey());
      });
      toast(t("task.uploaded"), "success");
      refresh();
      onRefresh();
    } catch (e) {
      error(e);
    } finally {
      setPct(null);
      if (input.current) input.current.value = "";
    }
  };

  const addDrive = async () => {
    if (!driveName.trim() || !driveUrl.trim()) return;
    setDriveBusy(true);
    try {
      await post(`/tasks/${taskId}/drive-links`, { name: driveName.trim(), drive_url: driveUrl.trim() }, newKey());
      toast(t("task.drive_added"), "success");
      setDriveName("");
      setDriveUrl("");
      refresh();
      onRefresh();
    } catch (e) {
      error(e);
    } finally {
      setDriveBusy(false);
    }
  };

  return (
    <div className="stack">
      <div className="row gap8">
        <button className="btn" type="button" onClick={() => input.current?.click()}>
          <Paperclip size={14} /> {t("task.upload")}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
          }}
        />
        {pct !== null && <span className="muted small">{pct}%</span>}
      </div>
      <div className="panel stack" style={{ padding: 12, gap: 8 }}>
        <div className="muted tiny">{t("task.drive_disclaimer")}</div>
        <input value={driveName} onChange={(e) => setDriveName(e.target.value)} placeholder={t("task.drive_name")} maxLength={160} />
        <input value={driveUrl} onChange={(e) => setDriveUrl(e.target.value)} placeholder={t("task.drive_url")} />
        <button type="button" className="btn" disabled={driveBusy || !driveName.trim() || !driveUrl.trim()} onClick={addDrive}>
          {t("task.drive_add")}
        </button>
      </div>
      {!data?.items.length && <Empty icon={<Paperclip size={20} />} title={t("task.no_files")} />}
      {data?.items.map((a) =>
        a.kind === "drive_link" && a.drive_url ? (
          <a key={a.id} className="task-row" href={a.drive_url} target="_blank" rel="noreferrer" style={{ textDecoration: "none", color: "inherit" }}>
            <Paperclip size={14} />
            <span className="grow ellipsis">{a.name}</span>
            <span className="muted tiny">{t("task.drive_link")}</span>
            <span className="muted tiny">{fmtTime(a.created_at, lang, tz)}</span>
          </a>
        ) : (
          <a key={a.id} className="task-row" href={`/api/attachments/${a.id}/content`} target="_blank" rel="noreferrer" style={{ textDecoration: "none", color: "inherit" }}>
            <Paperclip size={14} />
            <span className="grow ellipsis">{a.name}</span>
            <span className="muted tiny">{fmtBytes(a.size)}</span>
            <span className="muted tiny">{fmtTime(a.created_at, lang, tz)}</span>
          </a>
        ),
      )}
    </div>
  );
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

/** Build a datetime-local value rounded up ~1 hour from now (browser local). */
function defaultLocalStart(hoursAhead = 1) {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + hoursAhead);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function localToIso(local: string) {
  const d = new Date(local);
  if (isNaN(d.getTime())) throw new Error("Invalid date");
  return d.toISOString();
}

function MeetingsTab({ taskId, projectId, tz, lang }: { taskId: string; projectId: string; tz: string; lang: "en" | "ar" }) {
  const { t } = useT();
  const { session, memberName } = useSession();
  const { error, toast } = useToast();
  const confirm = useConfirm();
  const { data, loading, refresh } = useApi<{ items: any[]; project_id: string; can_manage: boolean }>(`/tasks/${taskId}/events`);
  const { data: projectData } = useApi<{ project: { member_ids?: string[] } }>(`/projects/${projectId}`);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState<EventType>("meeting");
  const [startsLocal, setStartsLocal] = useState(defaultLocalStart(1));
  const [endsLocal, setEndsLocal] = useState(defaultLocalStart(2));
  const [location, setLocation] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [participantIds, setParticipantIds] = useState<string[]>([]);

  const memberIds = (projectData?.project?.member_ids ?? []).map(String);
  const meId = session?.me.id;
  // Teammates only — organizer is implied; nothing pre-selected.
  const teammates = (session?.members ?? []).filter(
    (m) => m.id !== meId && memberIds.includes(m.id) && m.state !== "inactive",
  );
  const canManage = !!data?.can_manage;
  const selectedTeammates = teammates.filter((m) => participantIds.includes(m.id));

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setEventType("meeting");
    setStartsLocal(defaultLocalStart(1));
    setEndsLocal(defaultLocalStart(2));
    setLocation("");
    setMeetingUrl("");
    setParticipantIds([]);
  };

  const toggleParticipant = (id: string) => {
    setParticipantIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const starts_at = localToIso(startsLocal);
      const ends_at = localToIso(endsLocal);
      await post(
        `/projects/${projectId}/events`,
        {
          title: title.trim(),
          description: description.trim() || undefined,
          event_type: eventType,
          starts_at,
          ends_at,
          timezone: tz,
          location: location.trim() || undefined,
          meeting_url: meetingUrl.trim() || null,
          participant_ids: participantIds,
          task_id: taskId,
        },
        newKey(),
      );
      toast(t("events.created"), "success");
      resetForm();
      setOpen(false);
      refresh();
      invalidateAll();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const cancelEvent = async (ev: any) => {
    const ok = await confirm({
      title: t("events.cancel_title"),
      message: t("events.cancel_confirm", { title: ev.title }),
      confirmLabel: t("events.cancel"),
      danger: true,
    });
    if (!ok) return;
    try {
      await post(`/events/${ev.id}/cancel`, {});
      toast(t("events.cancelled"), "success");
      refresh();
      invalidateAll();
    } catch (err) {
      error(err);
    }
  };

  const statusChip = (status: string) => {
    if (status === "proposed") return <span className="chip amber">{t("events.status.proposed")}</span>;
    if (status === "cancelled") return <span className="chip gray">{t("events.status.cancelled")}</span>;
    return <span className="chip green">{t("events.status.scheduled")}</span>;
  };

  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="stack meetings-tab">
      <div className="row gap8" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div className="muted tiny">{t("task.meetings_hint")}</div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (!open) {
              resetForm();
              setOpen(true);
            } else setOpen(false);
          }}
        >
          {open ? <X size={14} /> : <Plus size={14} />}
          {open ? t("common.cancel") : t("events.new")}
        </button>
      </div>

      {open && (
        <form className="meeting-form panel stack" onSubmit={submit} style={{ padding: 12, gap: 10 }}>
          <Field label={t("events.title")} required>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required />
          </Field>
          <Field label={t("events.type")}>
            <select value={eventType} onChange={(e) => setEventType(e.target.value as EventType)}>
              {EVENT_TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {t(`events.type.${ty}`)}
                </option>
              ))}
            </select>
          </Field>
          <div className="row gap8" style={{ alignItems: "flex-start" }}>
            <Field label={t("events.starts")} required>
              <input type="datetime-local" value={startsLocal} onChange={(e) => setStartsLocal(e.target.value)} required />
            </Field>
            <Field label={t("events.ends")} required>
              <input type="datetime-local" value={endsLocal} onChange={(e) => setEndsLocal(e.target.value)} required />
            </Field>
          </div>
          <Field label={t("events.description")}>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label={t("events.location")}>
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder={t("events.location_ph")} />
          </Field>
          <Field label={t("events.meeting_url")}>
            <input value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} placeholder="https://" />
          </Field>
          <Field label={t("events.participants")} hint={t("events.participants_hint")}>
            {selectedTeammates.length > 0 && (
              <div className="meeting-selected">
                {selectedTeammates.map((m) => (
                  <button key={m.id} type="button" className="meeting-chip" onClick={() => toggleParticipant(m.id)} title={t("events.remove_participant")}>
                    <Avatar name={m.display_name} size={18} />
                    <span className="ellipsis">{m.display_name}</span>
                    <X size={12} />
                  </button>
                ))}
              </div>
            )}
            <div className="meeting-participants">
              {teammates.length === 0 && <span className="muted tiny">{t("events.no_participants")}</span>}
              {teammates.map((m) => {
                const on = participantIds.includes(m.id);
                return (
                  <label key={m.id} className={`meeting-participant${on ? " on" : ""}`}>
                    <input type="checkbox" checked={on} onChange={() => toggleParticipant(m.id)} />
                    <span className="meeting-check" aria-hidden />
                    <Avatar name={m.display_name} size={20} />
                    <span className="ellipsis">{m.display_name}</span>
                  </label>
                );
              })}
            </div>
          </Field>
          <div className="row gap8" style={{ justifyContent: "flex-end" }}>
            <span className="muted tiny grow">{t("events.schedule_hint")}</span>
            <button className="btn primary" type="submit" disabled={busy || !title.trim()}>
              {busy ? <Spinner /> : <Calendar size={14} />}
              {t("events.schedule")}
            </button>
          </div>
        </form>
      )}

      {!data?.items.length && !open && <Empty icon={<Calendar size={20} />} title={t("events.none")} />}

      <div className="meeting-list">
        {data?.items.map((ev) => (
          <div key={ev.id} className={`meeting-card${ev.status === "cancelled" ? " cancelled" : ""}`}>
            <div className="meeting-card-head">
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row gap8" style={{ flexWrap: "wrap" }}>
                  <strong className="small ellipsis">{ev.title}</strong>
                  <span className="chip gray">{t(`events.type.${ev.event_type}`)}</span>
                  {statusChip(ev.status)}
                </div>
                <div className="muted tiny" style={{ marginTop: 4 }}>
                  {fmtTime(ev.starts_at, lang, tz)} → {fmtTime(ev.ends_at, lang, tz)}
                </div>
              </div>
              {ev.status !== "cancelled" && (canManage || ev.organizer_id === meId) && (
                <button type="button" className="comment-action" onClick={() => cancelEvent(ev)}>
                  {t("events.cancel")}
                </button>
              )}
            </div>
            {ev.description && <div className="small" style={{ whiteSpace: "pre-wrap" }}>{ev.description}</div>}
            <div className="meeting-card-meta muted tiny">
              <span>
                {t("events.organizer")}: {ev.organizer_name}
              </span>
              {ev.location && <span>{ev.location}</span>}
              {ev.meeting_url && (
                <a href={ev.meeting_url} target="_blank" rel="noreferrer">
                  {t("events.join")}
                </a>
              )}
            </div>
            {ev.participant_ids?.length > 0 && (
              <div className="meeting-card-people">
                {ev.participant_ids.map((id: string) => (
                  <span key={id} className="mention-chip">
                    {memberName(id) || id}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ActivityTab({ taskId, tz, lang }: { taskId: string; tz: string; lang: "en" | "ar" }) {
  const { t } = useT();
  const { data, loading } = useApi<{ items: any[] }>(`/tasks/${taskId}/activity`);
  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner />
      </div>
    );
  }
  if (!data?.items.length) return <Empty title={t("task.no_activity")} />;
  return (
    <div className="stack">
      {data.items.map((a) => (
        <div key={a.id} className="task-row" style={{ alignItems: "flex-start" }}>
          <div className="grow">
            <div className="small">{a.action}</div>
            {a.note && <div className="muted tiny">{a.note}</div>}
            <div className="muted tiny">
              {a.actor_name} · {fmtTime(a.created_at, lang, tz)}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Calendar, Check, ExternalLink, Paperclip, Plus, Send, X } from "lucide-react";
import { ApiError, get, invalidateAll, newKey, patch, post, upload, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { fmtBytes, fmtDate, fmtTime, isOverdueDate } from "@/lib/shared/format";
import { EVENT_TYPES, PRIORITIES, SUBTASK_STATUSES, type EventType, type Priority, type Stage, type SubtaskStatus } from "@/lib/shared/constants";
import { useConfirm, useSession, useToast } from "./providers";
import { useCrumbSetter } from "./shell";
import { Avatar, Chip, Empty, ErrorState, Field, Modal, PriorityChip, Spinner, StageMenu, Tabs } from "./ui";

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

type TabId = "overview" | "comments" | "files" | "meetings" | "activity";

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
  const tabFromUrl = (["overview", "comments", "files", "meetings", "activity"] as const).includes(initialTab as TabId)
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
    crumbs: {
      project_id: string;
      project_name: string;
      sprint_id?: string | null;
      sprint_name?: string | null;
      milestone_id: string;
      milestone_title: string;
    };
  }>(`/tasks/${encodeURIComponent(taskKey)}`);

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

  useEffect(() => {
    if (!data?.task || !data.crumbs) return;
    const c = data.crumbs;
    setCrumbs([
      { label: t("sprints.title"), href: "/sprints" },
      ...(c.sprint_id ? [{ label: c.sprint_name || t("sprints.title"), href: `/sprints/${c.sprint_id}` }] : []),
      { label: t("projects.title"), href: "/projects" },
      { label: c.project_name, href: `/projects/${c.project_id}` },
      { label: data.task.title || data.task.key },
    ]);
    return () => {
      setCrumbs([
        { label: t("sprints.title"), href: "/sprints" },
        ...(c.sprint_id ? [{ label: c.sprint_name || t("sprints.title"), href: `/sprints/${c.sprint_id}` }] : []),
        { label: t("projects.title"), href: "/projects" },
        { label: c.project_name, href: `/projects/${c.project_id}` },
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

  const changeStage = async (to: Stage) => {
    if (!data?.task || to === data.task.stage) return;
    setStageBusy(true);
    try {
      await post(`/tasks/${data.task.id}/stage`, { to, expected_version: data.task.version }, newKey());
      toast(t("task.stage_updated"), "success");
      refresh();
      invalidateAll();
    } catch (e) {
      const err = e as ApiError;
      if (err.code === "owner_only_stage" || err.code === "owner_only") toast(err.message || t("stage.owner_only"), "error");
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
          <div className="grow" style={{ minWidth: 0 }}>
            {task && (
              <>
                <div className="row gap8" style={{ marginBottom: 4 }}>
                  <span className="mono muted">{task.key}</span>
                  {task.priority && <PriorityChip priority={task.priority} compact />}
                  {task.overdue && <span className="chip red">{t("task.overdue")}</span>}
                </div>
                <h2 className="sp-title">{task.title}</h2>
                <div className="muted tiny ellipsis">
                  {data.crumbs?.project_name} · {data.crumbs?.milestone_title}
                </div>
              </>
            )}
            {!task && loading && <Spinner />}
          </div>
          {task && (
            <StageMenu stage={task.stage as Stage} role={role} onSelect={changeStage} pending={stageBusy} compact />
          )}
          <button className="icon-btn" onClick={close} aria-label={t("common.close")}>
            <X size={16} />
          </button>
        </div>

        <div className="sp-tabs">
          <Tabs
            label={t("task.tabs")}
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "overview", label: t("task.overview") },
              { id: "comments", label: t("task.comments") },
              { id: "files", label: t("task.files") },
              { id: "meetings", label: t("task.meetings") },
              { id: "activity", label: t("task.activity") },
            ]}
          />
        </div>

        <div className="sp-body">
          {loadErr && <ErrorState message={loadErr.message} onRetry={refresh} />}
          {loading && !data && (
            <div className="center-fill">
              <Spinner size={20} />
            </div>
          )}
          {task && tab === "overview" && (
            <OverviewTab
              task={task}
              checks={data.checks}
              blockers={data.blockers}
              links={data.links}
              canEditPlanning={!!data.can_edit_planning}
              tz={tz}
              lang={lang}
              onRefresh={() => {
                refresh();
                invalidateAll();
              }}
              withReopen={withReopen}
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
  checks,
  blockers,
  links,
  canEditPlanning,
  tz,
  lang,
  withReopen,
  onRefresh,
}: {
  task: any;
  checks: any[];
  blockers: any[];
  links: any[];
  canEditPlanning: boolean;
  tz: string;
  lang: "en" | "ar";
  withReopen: <T>(msg: string, run: (c: boolean) => Promise<T>) => Promise<T | null>;
  onRefresh: () => void;
}) {
  const { t } = useT();
  const { error, toast } = useToast();
  const [subTitle, setSubTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [planBusy, setPlanBusy] = useState(false);
  const [expectedDraft, setExpectedDraft] = useState(task.expected_result ?? "");
  const [checkDraft, setCheckDraft] = useState("");
  const [assigneeOpts, setAssigneeOpts] = useState<{ id: string; display_name: string; role?: string | null }[]>([]);
  const [runState, setRunState] = useState<
    Record<string, { probing?: boolean; probed?: boolean; ok?: boolean; status?: number; error?: string }>
  >({});
  const overdue = isOverdueDate(task.due_date, task.stage, tz);

  useEffect(() => {
    setExpectedDraft(task.expected_result ?? "");
  }, [task.id, task.expected_result, task.version]);

  useEffect(() => {
    if (!canEditPlanning || !task.project_id) {
      setAssigneeOpts([]);
      return;
    }
    let cancelled = false;
    get<{ project: { department_id?: string | null } }>(`/projects/${task.project_id}`)
      .then((r) => {
        const deptId = r.project?.department_id;
        if (!deptId) {
          if (!cancelled) setAssigneeOpts([]);
          return;
        }
        return get<{ items: { id: string; display_name: string; state?: string }[] }>(
          `/departments/members?ids=${encodeURIComponent(deptId)}`,
        ).then((m) => {
          if (!cancelled) {
            setAssigneeOpts(m.items.filter((x) => x.state !== "inactive").map((x) => ({ id: x.id, display_name: x.display_name })));
          }
        });
      })
      .catch(() => {
        if (!cancelled) setAssigneeOpts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canEditPlanning, task.project_id]);

  const savePlanning = async (patchBody: Record<string, unknown>) => {
    setPlanBusy(true);
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        patch(`/tasks/${task.id}`, { expected_version: task.version, ...patchBody, confirm_reopen }),
      );
      toast(t("common.saved"), "success");
      onRefresh();
    } catch (e) {
      error(e);
    } finally {
      setPlanBusy(false);
    }
  };
  const verifyLinks = links.filter((l) => l.kind === "review" || !l.kind);
  const primaryLink = verifyLinks[0] ?? links[0] ?? null;
  const lastUpdatedAt = [task.updated_at, ...checks.map((c) => c.tested_at), ...checks.map((c) => c.updated_at)]
    .filter(Boolean)
    .map((v) => new Date(v as string).getTime())
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => b - a)[0];
  const lastUpdatedIso = lastUpdatedAt ? new Date(lastUpdatedAt).toISOString() : task.updated_at;

  const addSub = async (e: FormEvent) => {
    e.preventDefault();
    if (!subTitle.trim()) return;
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        post(`/tasks/${task.id}/subtasks`, { title: subTitle.trim(), confirm_reopen }, newKey()),
      );
      setSubTitle("");
      onRefresh();
    } catch (err) {
      error(err);
    }
  };

  const patchSub = async (s: any, patchBody: Record<string, unknown>) => {
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        patch(`/subtasks/${s.id}`, { expected_version: s.version, ...patchBody, confirm_reopen }),
      );
      onRefresh();
    } catch (e) {
      error(e);
    }
  };

  const verifyExpected = async () => {
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        post(`/tasks/${task.id}/verify-expected`, { confirm_reopen }, newKey()),
      );
      toast(t("task.verified"), "success");
      onRefresh();
    } catch (e) {
      error(e);
    }
  };

  const setCheck = async (c: any, status: string, evidence_note?: string) => {
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        post(
          `/checks/${c.id}/result`,
          { expected_version: c.version, status, confirm_reopen, evidence_note },
          newKey(),
        ),
      );
      setRunState((s) => {
        const next = { ...s };
        delete next[c.id];
        return next;
      });
      onRefresh();
    } catch (e) {
      error(e);
    }
  };

  const linkDisplay = (l: { label?: string | null; url: string }) => {
    const label = (l.label ?? "").trim();
    if (label && label !== t("task.verify_link_label") && label.toLowerCase() !== "verification") return label;
    try {
      return new URL(l.url).hostname.replace(/^www\./, "") || l.url;
    } catch {
      return l.url;
    }
  };

  const addVerifyLink = async (e: FormEvent) => {
    e.preventDefault();
    const url = linkUrl.trim();
    if (!url) return;
    setLinkBusy(true);
    try {
      let label = t("task.verify_link_label");
      try {
        label = new URL(url).hostname.replace(/^www\./, "") || label;
      } catch {
        /* keep default */
      }
      await post(`/tasks/${task.id}/links`, { label, url, kind: "review" }, newKey());
      setLinkUrl("");
      toast(t("task.verify_link_added"), "success");
      onRefresh();
    } catch (err) {
      error(err);
    } finally {
      setLinkBusy(false);
    }
  };

  const runCheck = async (c: any) => {
    if (!primaryLink?.url) {
      toast(t("task.verify_link_needed"), "error");
      return;
    }
    window.open(primaryLink.url, "_blank", "noopener,noreferrer");
    setRunState((s) => ({ ...s, [c.id]: { probing: true } }));
    try {
      const r = await post<{ ok: boolean; status: number; error?: string }>(
        `/tasks/${task.id}/probe-link`,
        primaryLink.id ? { link_id: primaryLink.id } : { url: primaryLink.url },
      );
      setRunState((s) => ({
        ...s,
        [c.id]: { probing: false, probed: true, ok: r.ok, status: r.status, error: r.error },
      }));
      if (!r.ok) toast(t("task.verify_unreachable"), "error");
      else toast(t("task.verify_reachable"), "success");
    } catch (err) {
      setRunState((s) => ({ ...s, [c.id]: { probing: false, probed: true, ok: false, error: "network" } }));
      error(err);
    }
  };

  const saveExpected = async () => {
    const next = expectedDraft.trim();
    if (next === (task.expected_result ?? "").trim()) return;
    await savePlanning({ expected_result: next });
  };

  const addCheck = async (e: FormEvent) => {
    e.preventDefault();
    if (!checkDraft.trim()) return;
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        post(`/tasks/${task.id}/checks`, { condition: checkDraft.trim(), confirm_reopen }, newKey()),
      );
      setCheckDraft("");
      onRefresh();
    } catch (err) {
      error(err);
    }
  };

  return (
    <div className="tp-overview">
      <div className={`tp-props${canEditPlanning ? " tp-props-editable" : " tp-props-readonly"}`}>
        <div className="tp-prop">
          <span className="tp-prop-label">{t("task.assignee")}</span>
          <div className="tp-prop-value">
            {canEditPlanning ? (
              <select
                className="tp-prop-control"
                value={task.assignee_id ?? ""}
                disabled={planBusy}
                onChange={(e) => savePlanning({ assignee_id: e.target.value || null })}
              >
                <option value="">{t("task.unassigned")}</option>
                {assigneeOpts.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.role ? `${m.display_name} · ${t(`role.${m.role}`)}` : m.display_name}
                  </option>
                ))}
                {task.assignee_id && !assigneeOpts.some((m) => m.id === task.assignee_id) && (
                  <option value={task.assignee_id}>
                    {task.assignee_role
                      ? `${task.assignee_name ?? task.assignee_id} · ${t(`role.${task.assignee_role}`)}`
                      : (task.assignee_name ?? task.assignee_id)}
                  </option>
                )}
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
                  {task.assigned_by_role ? <span className="muted"> · {t(`role.${task.assigned_by_role}`)}</span> : null}
                </span>
              </>
            ) : (
              <span className="muted">—</span>
            )}
          </div>
        </div>
        <div className="tp-prop">
          <span className="tp-prop-label">{t("task.priority")}</span>
          <div className="tp-prop-value">
            {canEditPlanning ? (
              <select
                className="tp-prop-control"
                value={task.priority ?? 3}
                disabled={planBusy}
                onChange={(e) => savePlanning({ priority: Number(e.target.value) as Priority })}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t(`priority.${p}`)}
                  </option>
                ))}
              </select>
            ) : (
              <PriorityChip priority={task.priority} />
            )}
          </div>
        </div>
        <div className="tp-prop">
          <span className="tp-prop-label">{t("task.due")}</span>
          <div className={`tp-prop-value${overdue ? " is-overdue" : ""}`}>
            {canEditPlanning ? (
              <input
                className="tp-prop-control"
                type="date"
                value={task.due_date ?? ""}
                disabled={planBusy}
                onChange={(e) => savePlanning({ due_date: e.target.value || null })}
              />
            ) : task.due_date ? (
              fmtDate(task.due_date)
            ) : (
              <span className="muted">{t("view.no_due")}</span>
            )}
          </div>
        </div>
      </div>

      <section className="tp-block">
        <div className="tp-block-head">
          <span className="tp-block-title">{t("task.subtasks")}</span>
          <span className="muted tiny">
            {task.sub_total ? `${task.sub_done}/${task.sub_total}` : t("progress.no_subtasks")}
          </span>
        </div>
        <div className="tp-list">
          {(task.subtasks ?? []).map((s: any) => (
            <SubtaskRow key={s.id} s={s} members={[]} onPatch={patchSub} />
          ))}
          <form className="tp-add-row" onSubmit={addSub}>
            <input className="grow" placeholder={t("task.add_subtask")} value={subTitle} onChange={(e) => setSubTitle(e.target.value)} />
            <button className="btn" type="submit" disabled={!subTitle.trim()}>
              {t("common.add")}
            </button>
          </form>
        </div>
      </section>

      <section className="tp-block">
        <div className="tp-block-head">
          <span className="tp-block-title">{t("task.expected")}</span>
        </div>
        <p className="muted tiny" style={{ margin: "0 0 8px" }}>
          {t("task.expected_coach")}
        </p>
        <textarea
          className="tp-expected-input"
          rows={3}
          value={expectedDraft}
          onChange={(e) => setExpectedDraft(e.target.value)}
          onBlur={saveExpected}
          placeholder={t("task.expected_ph")}
          maxLength={2000}
        />
        {checks.length === 0 && expectedDraft.trim().length >= 8 && (
          <div className="row gap8" style={{ marginTop: 8 }}>
            <button className="btn" type="button" onClick={verifyExpected}>
              <Check size={13} /> {t("task.verify_expected")}
            </button>
          </div>
        )}
      </section>

      <section className="tp-block">
        <div className="tp-block-head">
          <span className="tp-block-title">{t("task.accepted_links")}</span>
        </div>

        <div className="tp-verify-link-box">
          {verifyLinks.map((l) => (
            <div key={l.id} className="tp-verify-link-row">
              <ExternalLink size={14} aria-hidden />
              <a href={l.url} target="_blank" rel="noreferrer" className="ellipsis" title={l.url}>
                {linkDisplay(l)}
              </a>
            </div>
          ))}
          <form className="tp-add-row" onSubmit={addVerifyLink}>
            <input
              className="grow"
              type="url"
              placeholder={t("task.verify_link_placeholder")}
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
            />
            <button className="btn" type="submit" disabled={linkBusy || !linkUrl.trim()}>
              {linkBusy ? <Spinner /> : null}
              {t("task.verify_link_add")}
            </button>
          </form>
          <p className="muted tiny tp-verify-hint">{t("task.accepted_links_hint")}</p>
        </div>

        <div className="tp-block-head" style={{ marginTop: 12 }}>
          <span className="tp-block-title">{t("task.verify")}</span>
        </div>
        <p className="muted tiny tp-verify-hint">{t("task.verify_hint")}</p>
        <div className="tp-list">
          {checks.map((c) => {
            const rs = runState[c.id];
            const showDecide = !!rs?.probed;
            return (
              <div key={c.id} className="tp-check-card">
                <div className="tp-check-main">
                  <div className="tp-check-text">
                    <div className="small">{c.condition}</div>
                    {c.outdated && <span className="tiny chip amber">{t("task.check_outdated")}</span>}
                    {rs?.probed && (
                      <div className={`tiny ${rs.ok ? "chip green" : "chip red"}`}>
                        {rs.ok ? t("task.verify_reachable") : t("task.verify_unreachable")}
                        {rs.status ? ` · HTTP ${rs.status}` : ""}
                      </div>
                    )}
                  </div>
                  <Chip tone={c.status === "passed" ? "green" : c.status === "failed" ? "red" : "gray"}>
                    {t(`check.${c.status}`)}
                  </Chip>
                </div>
                <div className="tp-check-actions">
                  <button className="btn" type="button" disabled={rs?.probing || !primaryLink} onClick={() => runCheck(c)}>
                    {rs?.probing ? <Spinner /> : <ExternalLink size={13} />}
                    {t("task.run_check")}
                  </button>
                  {showDecide && (
                    <>
                      <button className="btn primary" type="button" onClick={() => setCheck(c, "passed", primaryLink?.url)}>
                        {t("check.passed")}
                      </button>
                      <button
                        className="btn"
                        type="button"
                        onClick={() =>
                          setCheck(c, "failed", rs?.ok === false ? t("task.verify_unreachable") : undefined)
                        }
                      >
                        {t("check.failed")}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {!checks.length && <div className="muted small tp-empty">{t("task.no_checks")}</div>}
          <form className="tp-add-row" onSubmit={addCheck}>
            <input
              className="grow"
              placeholder={t("task.add_check")}
              value={checkDraft}
              onChange={(e) => setCheckDraft(e.target.value)}
            />
            <button className="btn" type="submit" disabled={!checkDraft.trim()}>
              {t("common.add")}
            </button>
          </form>
        </div>
      </section>

      {!!blockers.length && (
        <section className="tp-block">
          <div className="tp-block-head">
            <span className="tp-block-title">{t("task.blockers")}</span>
          </div>
          <div className="tp-list">
            {blockers.map((b) => (
              <div key={b.id} className="tp-blocker">
                <div className="small">{b.reason}</div>
                <div className="muted tiny">{b.resolved_at ? t("task.resolved") : t("task.open_blocker")}</div>
                {!b.resolved_at && (
                  <button
                    className="btn"
                    type="button"
                    onClick={async () => {
                      try {
                        await post(`/blockers/${b.id}/resolve`, {});
                        onRefresh();
                      } catch (e) {
                        error(e);
                      }
                    }}
                  >
                    {t("task.resolve")}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {!!links.length && (
        <section className="tp-block">
          <div className="tp-block-head">
            <span className="tp-block-title">{t("task.links")}</span>
          </div>
          <ul className="issue-list">
            {links.map((l) => (
              <li key={l.id}>
                <a href={l.url} target="_blank" rel="noreferrer">
                  {l.label || l.url}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="tp-footer muted tiny" title={String(lastUpdatedIso ?? "")}>
        {t("task.updated")}: {fmtTime(lastUpdatedIso, lang, tz)}
      </div>
    </div>
  );
}

function SubtaskRow({
  s,
  members,
  onPatch,
}: {
  s: any;
  members: { id: string; display_name: string }[];
  onPatch: (s: any, body: Record<string, unknown>) => void;
}) {
  const { t } = useT();
  const [title, setTitle] = useState(s.title);
  useEffect(() => setTitle(s.title), [s.id, s.version, s.title]);
  return (
    <div className="tp-sub-row">
      <input
        className="tp-sub-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title.trim() && title !== s.title && onPatch(s, { title: title.trim() })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <select
        className="tp-sub-status"
        value={s.status}
        onChange={(e) => onPatch(s, { status: e.target.value as SubtaskStatus })}
        aria-label={t("task.subtask_status")}
      >
        {SUBTASK_STATUSES.map((st) => (
          <option key={st} value={st}>
            {t(`subtask.${st}`)}
          </option>
        ))}
      </select>
      <select
        className="tp-sub-assignee"
        value={s.assignee_id ?? ""}
        onChange={(e) => onPatch(s, { assignee_id: e.target.value || null })}
        aria-label={t("task.assignee")}
      >
        <option value="">–</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.display_name}
          </option>
        ))}
      </select>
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
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const focusRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const members = session?.members.filter((m) => m.state !== "inactive") ?? [];
  const meId = session?.me.id;

  useEffect(() => {
    if (!focusId || !data) return;
    const el = document.getElementById(`cmt-${focusId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    const c = data.items.find((x) => x.id === focusId);
    if (c && !c.mine && c.revision && !c.receipt?.opened_at) {
      post(`/comments/${c.id}/open`, { revision: c.revision }).catch(() => null);
    }
  }, [focusId, data]);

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

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await post(`/tasks/${taskId}/comments`, { body: body.trim() }, newKey());
      setBody("");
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

  return (
    <div className="stack comments">
      {!data?.items.length && <Empty title={t("task.no_comments")} />}
      <div className="comment-list">
        {data?.items.map((c) => (
          <div key={c.id} id={`cmt-${c.id}`} ref={c.id === focusId ? focusRef : undefined} className={`comment${c.id === focusId ? " focus" : ""}${c.deleted ? " deleted" : ""}`}>
            <Avatar name={c.author_name} size={32} owner={session?.members.find((m) => m.id === c.author_id)?.role === "super_admin"} />
            <div className="comment-main grow">
              <div className="comment-meta">
                <strong className="comment-author">{c.author_name}</strong>
                <span className="comment-time muted tiny">{fmtTime(c.created_at, lang, tz)}</span>
                {c.edited_at && <span className="muted tiny">({t("task.edited")})</span>}
              </div>
              {c.deleted ? (
                <div className="muted small">{t("task.comment_deleted")}</div>
              ) : (
                <CommentBody body={c.body} members={members} meId={meId} />
              )}
              <div className="comment-actions">
                {!c.mine && !c.deleted && !c.receipt?.read_at && (
                  <button type="button" className="comment-action" onClick={() => markRead(c)}>
                    {t("task.mark_read")}
                  </button>
                )}
                {c.mine && c.read_by?.length > 0 && (
                  <span className="muted tiny">
                    {t("task.read_by")}: {c.read_by.map((r: any) => r.name).join(", ")}
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      <form className="comment-compose" onSubmit={send}>
        <div className="comment-compose-box">
          <textarea
            ref={taRef}
            rows={3}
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
            placeholder={t("task.comment_ph", { key: taskKey })}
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

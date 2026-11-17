"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, Paperclip, Send, X } from "lucide-react";
import { ApiError, invalidateAll, newKey, patch, post, upload, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { fmtBytes, fmtDate, fmtTime, isOverdueDate } from "@/lib/shared/format";
import { SUBTASK_STATUSES, type Stage, type SubtaskStatus } from "@/lib/shared/constants";
import { useConfirm, useSession, useToast } from "./providers";
import { Avatar, Empty, ErrorState, Field, PriorityChip, SegmentedProgress, Spinner, StageMenu, Tabs } from "./ui";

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

type TabId = "overview" | "comments" | "files" | "activity";

export function TaskPanelHost() {
  const sp = useSearchParams();
  const taskKey = sp.get("task");
  if (!taskKey) return null;
  return <TaskPanel taskKey={taskKey} focusComment={sp.get("comment")} />;
}

function TaskPanel({ taskKey, focusComment }: { taskKey: string; focusComment: string | null }) {
  const { t, lang } = useT();
  const { session } = useSession();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<TabId>(focusComment ? "comments" : "overview");
  const [stageBusy, setStageBusy] = useState(false);
  const { data, error: loadErr, loading, refresh } = useApi<{
    task: any;
    checks: any[];
    links: any[];
    blockers: any[];
    readiness: { ready: boolean; issues: { code: string; message: string }[] };
    crumbs: { project_id: string; project_name: string; milestone_id: string; milestone_title: string };
  }>(`/tasks/${encodeURIComponent(taskKey)}`);

  const close = () => {
    const p = new URLSearchParams(searchParams.toString());
    p.delete("task");
    p.delete("comment");
    const q = p.toString();
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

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
        toast(err.message, "error");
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
      <aside className="side-panel" role="dialog" aria-modal="true" aria-label={task?.title ?? t("task.panel")}>
        <div className="sp-head">
          <div className="grow" style={{ minWidth: 0 }}>
            {task && (
              <>
                <div className="row gap8" style={{ marginBottom: 4 }}>
                  <span className="mono muted">{task.key}</span>
                  {task.priority && <PriorityChip priority={task.priority} />}
                  {task.overdue && <span className="chip red">{t("task.overdue")}</span>}
                </div>
                <h2 className="sp-title ellipsis">{task.title}</h2>
                <div className="muted tiny ellipsis">
                  {data.crumbs?.project_name} · {data.crumbs?.milestone_title}
                </div>
              </>
            )}
            {!task && loading && <Spinner />}
          </div>
          {task && (
            <StageMenu stage={task.stage as Stage} role={role} onSelect={changeStage} pending={stageBusy} compact={false} />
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
              readiness={data.readiness}
              tz={tz}
              lang={lang}
              members={session?.members ?? []}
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
  readiness,
  tz,
  lang,
  members,
  withReopen,
  onRefresh,
}: {
  task: any;
  checks: any[];
  blockers: any[];
  links: any[];
  readiness: { ready: boolean; issues: { code: string; message: string }[] };
  tz: string;
  lang: "en" | "ar";
  members: { id: string; display_name: string; role: string; state: string }[];
  withReopen: <T>(msg: string, run: (c: boolean) => Promise<T>) => Promise<T | null>;
  onRefresh: () => void;
}) {
  const { t } = useT();
  const { error, toast } = useToast();
  const [title, setTitle] = useState(task.title);
  const [expected, setExpected] = useState(task.expected_result ?? "");
  const [desc, setDesc] = useState(task.description ?? "");
  const [subTitle, setSubTitle] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTitle(task.title);
    setExpected(task.expected_result ?? "");
    setDesc(task.description ?? "");
  }, [task.id, task.version, task.title, task.expected_result, task.description]);

  const save = async () => {
    setBusy(true);
    try {
      const body = { expected_version: task.version, title: title.trim(), expected_result: expected, description: desc };
      const r = await withReopen(t("task.reopen_hint"), (confirm_reopen) => patch(`/tasks/${task.id}`, { ...body, confirm_reopen }));
      if (r) {
        toast(t("common.saved"), "success");
        onRefresh();
      }
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const setAssignee = async (assignee_id: string | null) => {
    try {
      await patch(`/tasks/${task.id}`, { expected_version: task.version, assignee_id });
      onRefresh();
    } catch (e) {
      error(e);
    }
  };

  const setPriority = async (priority: string) => {
    try {
      await patch(`/tasks/${task.id}`, { expected_version: task.version, priority });
      onRefresh();
    } catch (e) {
      error(e);
    }
  };

  const setDue = async (due_date: string | null) => {
    try {
      await patch(`/tasks/${task.id}`, { expected_version: task.version, due_date });
      onRefresh();
    } catch (e) {
      error(e);
    }
  };

  const addSub = async (e: FormEvent) => {
    e.preventDefault();
    if (!subTitle.trim()) return;
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) => post(`/tasks/${task.id}/subtasks`, { title: subTitle.trim(), confirm_reopen }, newKey()));
      setSubTitle("");
      onRefresh();
    } catch (err) {
      error(err);
    }
  };

  const patchSub = async (s: any, patchBody: Record<string, unknown>) => {
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) => patch(`/subtasks/${s.id}`, { expected_version: s.version, ...patchBody, confirm_reopen }));
      onRefresh();
    } catch (e) {
      error(e);
    }
  };

  const verifyExpected = async () => {
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) => post(`/tasks/${task.id}/verify-expected`, { confirm_reopen }, newKey()));
      toast(t("task.verified"), "success");
      onRefresh();
    } catch (e) {
      error(e);
    }
  };

  const setCheck = async (c: any, status: string) => {
    try {
      await withReopen(t("task.reopen_hint"), (confirm_reopen) =>
        post(`/checks/${c.id}/result`, { expected_version: c.version, status, confirm_reopen }, newKey()),
      );
      onRefresh();
    } catch (e) {
      error(e);
    }
  };

  const activeMembers = members.filter((m) => m.state === "active");

  return (
    <div className="stack">
      {!readiness.ready && task.stage !== "approved" && (
        <div className="card" style={{ background: "var(--chip-amber-bg)", borderColor: "transparent" }}>
          <div className="strong small" style={{ marginBottom: 6 }}>
            {t("task.not_ready")}
          </div>
          <ul className="issue-list">
            {readiness.issues.map((i, n) => (
              <li key={n} className="small">
                {i.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Field label={t("task.title")} required>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={t("task.expected")} required>
        <textarea rows={3} value={expected} onChange={(e) => setExpected(e.target.value)} />
      </Field>
      <Field label={t("task.description")}>
        <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>
      <div className="row end gap8">
        <button className="btn primary" disabled={busy} onClick={save}>
          {busy ? <Spinner /> : null}
          {t("common.save")}
        </button>
      </div>

      <div className="meta-grid">
        <Field label={t("task.assignee")}>
          <select value={task.assignee_id ?? ""} onChange={(e) => setAssignee(e.target.value || null)}>
            <option value="">{t("task.unassigned")}</option>
            {activeMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.display_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("task.priority")}>
          <select value={task.priority} onChange={(e) => setPriority(e.target.value)}>
            {["low", "normal", "high", "urgent"].map((p) => (
              <option key={p} value={p}>
                {t(`priority.${p}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("task.due")}>
          <input type="date" value={task.due_date ?? ""} onChange={(e) => setDue(e.target.value || null)} />
        </Field>
      </div>
      {task.due_date && (
        <div className={`small ${isOverdueDate(task.due_date, task.stage, tz) ? "chip red" : "muted"}`} style={{ width: "fit-content" }}>
          {fmtDate(task.due_date)}
        </div>
      )}

      <section>
        <div className="row gap8" style={{ marginBottom: 8 }}>
          <strong className="small">{t("task.subtasks")}</strong>
          <span className="grow" />
          <SegmentedProgress done={task.sub_done} total={task.sub_total} />
        </div>
        <div className="panel" style={{ padding: 0 }}>
          {(task.subtasks ?? []).map((s: any) => (
            <SubtaskRow key={s.id} s={s} members={activeMembers} onPatch={patchSub} />
          ))}
          {!task.subtasks?.length && <div className="muted small" style={{ padding: 10 }}>{t("progress.no_subtasks")}</div>}
        </div>
        <form className="row gap8" style={{ marginTop: 8 }} onSubmit={addSub}>
          <input className="grow" placeholder={t("task.add_subtask")} value={subTitle} onChange={(e) => setSubTitle(e.target.value)} />
          <button className="btn" type="submit" disabled={!subTitle.trim()}>
            {t("common.add")}
          </button>
        </form>
      </section>

      <section>
        <div className="row gap8" style={{ marginBottom: 8 }}>
          <strong className="small">{t("task.acceptance")}</strong>
          {checks.length === 0 && expected.trim().length >= 8 && (
            <button className="btn" type="button" onClick={verifyExpected}>
              <Check size={13} /> {t("task.verify_expected")}
            </button>
          )}
        </div>
        <div className="panel" style={{ padding: 0 }}>
          {checks.map((c) => (
            <div key={c.id} className="task-row" style={{ alignItems: "flex-start" }}>
              <div className="grow">
                <div className="small">{c.condition}</div>
                {c.outdated && <div className="tiny chip amber">{t("task.check_outdated")}</div>}
              </div>
              <select value={c.status} onChange={(e) => setCheck(c, e.target.value)} aria-label={t("task.check_status")}>
                {["not_run", "passed", "failed", "not_applicable"].map((st) => (
                  <option key={st} value={st}>
                    {t(`check.${st}`)}
                  </option>
                ))}
              </select>
            </div>
          ))}
          {!checks.length && <div className="muted small" style={{ padding: 10 }}>{t("task.no_checks")}</div>}
        </div>
      </section>

      {!!blockers.length && (
        <section>
          <strong className="small">{t("task.blockers")}</strong>
          {blockers.map((b) => (
            <div key={b.id} className="card" style={{ marginTop: 8 }}>
              <div className="small">{b.reason}</div>
              <div className="muted tiny">{b.resolved_at ? t("task.resolved") : t("task.open_blocker")}</div>
              {!b.resolved_at && (
                <button
                  className="btn"
                  style={{ marginTop: 8 }}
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
        </section>
      )}

      {!!links.length && (
        <section>
          <strong className="small">{t("task.links")}</strong>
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

      <div className="muted tiny">
        {t("task.updated")}: {fmtTime(task.updated_at, lang, tz)} · rev {task.content_revision}/{task.review_version}/{task.version}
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
    <div className="task-row">
      <input
        className="grow"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title.trim() && title !== s.title && onPatch(s, { title: title.trim() })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <select value={s.status} onChange={(e) => onPatch(s, { status: e.target.value as SubtaskStatus })} aria-label={t("task.subtask_status")}>
        {SUBTASK_STATUSES.map((st) => (
          <option key={st} value={st}>
            {t(`subtask.${st}`)}
          </option>
        ))}
      </select>
      <select value={s.assignee_id ?? ""} onChange={(e) => onPatch(s, { assignee_id: e.target.value || null })} aria-label={t("task.assignee")} style={{ maxWidth: 110 }}>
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

function CommentsTab({ taskId, taskKey, focusId, tz, lang }: { taskId: string; taskKey: string; focusId: string | null; tz: string; lang: "en" | "ar" }) {
  const { t } = useT();
  const { session } = useSession();
  const { error, toast } = useToast();
  const { data, refresh } = useApi<{ items: any[] }>(`/tasks/${taskId}/comments`);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const focusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusId || !data) return;
    const el = document.getElementById(`cmt-${focusId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    const c = data.items.find((x) => x.id === focusId);
    if (c && !c.mine && c.revision && !c.receipt?.opened_at) {
      post(`/comments/${c.id}/open`, { revision: c.revision }).catch(() => null);
    }
  }, [focusId, data]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await post(`/tasks/${taskId}/comments`, { body: body.trim() }, newKey());
      setBody("");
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
      {data?.items.map((c) => (
        <div key={c.id} id={`cmt-${c.id}`} ref={c.id === focusId ? focusRef : undefined} className={`comment${c.id === focusId ? " focus" : ""}${c.deleted ? " deleted" : ""}`}>
          <Avatar name={c.author_name} size={28} owner={session?.members.find((m) => m.id === c.author_id)?.role === "super_admin"} />
          <div className="grow">
            <div className="row gap8">
              <strong className="small">{c.author_name}</strong>
              <span className="muted tiny">{fmtTime(c.created_at, lang, tz)}</span>
              {c.edited_at && <span className="muted tiny">({t("task.edited")})</span>}
            </div>
            {c.deleted ? <div className="muted small">{t("task.comment_deleted")}</div> : <div className="small" style={{ whiteSpace: "pre-wrap" }}>{c.body}</div>}
            {!c.mine && !c.deleted && !c.receipt?.read_at && (
              <button className="link small" onClick={() => markRead(c)}>
                {t("task.mark_read")}
              </button>
            )}
            {c.mine && c.read_by?.length > 0 && (
              <div className="muted tiny">
                {t("task.read_by")}: {c.read_by.map((r: any) => r.name).join(", ")}
              </div>
            )}
          </div>
        </div>
      ))}
      <form className="comment-compose" onSubmit={send}>
        <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("task.comment_ph", { key: taskKey })} />
        <button className="btn primary" type="submit" disabled={busy || !body.trim()}>
          {busy ? <Spinner /> : <Send size={14} />}
          {t("task.post_comment")}
        </button>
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
      {!data?.items.length && <Empty icon={<Paperclip size={20} />} title={t("task.no_files")} />}
      {data?.items.map((a) => (
        <a key={a.id} className="task-row" href={`/api/attachments/${a.id}/content`} target="_blank" rel="noreferrer" style={{ textDecoration: "none", color: "inherit" }}>
          <Paperclip size={14} />
          <span className="grow ellipsis">{a.name}</span>
          <span className="muted tiny">{fmtBytes(a.size)}</span>
          <span className="muted tiny">{fmtTime(a.created_at, lang, tz)}</span>
        </a>
      ))}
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

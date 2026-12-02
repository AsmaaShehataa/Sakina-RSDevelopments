"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Activity, AlertTriangle, Columns3, Plus, RefreshCcw, Users } from "lucide-react";
import { useT } from "@/lib/client/i18n";
import { newKey, patch, post, put, useApi, invalidateAll } from "@/lib/client/api";
import { useCrumbs } from "@/components/shell";
import { useSession, useToast } from "@/components/providers";
import { openTask } from "@/components/task-panel";
import { Avatar, Chip, Empty, ErrorState, Field, Modal, Spinner, StageMenu } from "@/components/ui";
import { STAGES, type Stage } from "@/lib/shared/constants";
import { fmtDate, fmtTimeOnly } from "@/lib/shared/format";
import s from "./team-space.module.css";

type Card = {
  id: string; key: string; title: string; stage: Stage; version: number; review_version: number; priority: number;
  project_id: string | null; project_name: string | null; assignee_id: string | null; assignee_name: string | null;
  due_date: string | null; overdue: boolean; days_late: number; has_blocker: boolean; comment_count: number;
  ready_at: string | null; waiting_hours: number | null; approved_at: string | null; approved_on: string | null;
};
type MemberLoad = {
  id: string; display_name: string; role: string; department_name: string | null; counts: Record<Stage, number>;
  open: number; capacity: number; overdue: number; blocked: number; over_capacity: boolean; load: "over" | "balanced" | "light"; to_review: number;
};
type Overview = {
  timezone: string; today: string;
  sprints: { id: string; name: string; status: string }[];
  scopes: { departments: { id: string; name: string }[]; teams: { id: string; name: string; department_id: string | null; department_name: string | null }[] };
  scope: string; can_manage_teams: boolean;
  sprint: null | {
    id: string; name: string; status: string; goal: string; starts_on: string | null; ends_on: string | null; days_left: number | null;
    managing_department_name: string | null; task_total: number; task_approved: number; progress_pct: number;
    stage_counts: Record<Stage, number>; projects: { id: string; name: string }[]; member_count: number; can_manage: boolean; limited_view: boolean;
  };
  kpis: { ready_for_review: number; oldest_ready_hours: number | null; in_review: number; needs_changes: number; overdue: number;
    overdue_top_member: { id: string; name: string; count: number } | null; approved_this_week: number; approved_last_week: number };
  members: MemberLoad[];
  board: { stage: Stage; count: number; items: Card[] }[];
  review_queue: (Card & { can_review: boolean })[];
  attention: { kind: "blocked" | "overdue" | "stuck_review" | "unassigned"; task: Card; reason?: string | null; accountable_name?: string | null; days_left?: number }[];
  activity: { id: string; kind: string; action: string; actor_name: string | null; task_key: string | null; task_title: string | null; to_stage: Stage | null; created_at: string; day: string | null }[];
  filters: Record<"all" | "mine" | "overdue" | "waiting_review" | "needs_changes" | "unassigned", number>;
};
type Filter = "all" | "mine" | "overdue" | "waiting_review" | "needs_changes" | "unassigned";
const COL_LIMIT = 3;

export default function TeamSpacePage() {
  const { t, lang } = useT();
  const { session } = useSession();
  const { toast, error } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const sprintParam = sp.get("sprint") ?? "";
  const scopeParam = sp.get("team") ?? "all";
  useCrumbs([{ label: t("team_space.title") }]);

  const qs = new URLSearchParams();
  if (sprintParam) qs.set("sprint_id", sprintParam);
  if (scopeParam && scopeParam !== "all") qs.set("scope", scopeParam);
  const { data, error: loadErr, loading, refresh, reload } = useApi<Overview>(`/team-space${qs.toString() ? `?${qs}` : ""}`, { poll: 20_000 });

  const [filter, setFilter] = useState<Filter>("all");
  const [person, setPerson] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [teamsOpen, setTeamsOpen] = useState(false);

  const tz = data?.timezone ?? session?.workspace.timezone ?? "Africa/Cairo";
  const hour12 = (session?.workspace.time_format ?? "12-hour") !== "24-hour";
  const role = (session?.me.role ?? "employee") as "super_admin" | "manager" | "employee";
  const me = session?.me.id;

  const setParam = (k: string, v: string) => {
    const p = new URLSearchParams(window.location.search);
    if (v && v !== "all") p.set(k, v);
    else p.delete(k);
    p.delete("task");
    router.replace(`${pathname}${p.toString() ? `?${p}` : ""}`, { scroll: false });
  };

  const matches = useMemo(() => {
    return (c: Card) => {
      if (person && c.assignee_id !== person) return false;
      switch (filter) {
        case "mine": return c.assignee_id === me;
        case "overdue": return c.overdue;
        case "waiting_review": return c.stage === "ready_for_review" || c.stage === "in_review";
        case "needs_changes": return c.stage === "needs_changes";
        case "unassigned": return !c.assignee_id;
        default: return true;
      }
    };
  }, [filter, person, me]);

  const age = (hours: number | null | undefined) => {
    if (hours == null) return "";
    if (hours < 24) return t("ts.age.h", { n: hours });
    const d = Math.floor(hours / 24);
    return d === 1 ? t("ts.age.d1") : t("ts.age.d", { n: d });
  };
  const time = (iso: string) => fmtTimeOnly(iso, lang, tz, hour12);
  const tzLabel = tz === "Africa/Cairo" ? (lang === "ar" ? "القاهرة" : "Cairo") : tz;

  async function moveStage(c: Card, to: Stage) {
    setPending(c.id);
    try {
      await post(`/tasks/${encodeURIComponent(c.id)}/stage`, { to, expected_version: c.version }, newKey());
      toast(t("ts.stage_done", { stage: t(`ts.col.${to}`) }), "success");
      invalidateAll();
    } catch (e) {
      error(e);
      refresh();
    } finally {
      setPending(null);
    }
  }

  if (loading && !data) return <div className="center-fill"><Spinner size={20} /></div>;
  if (loadErr && !data) return <ErrorState message={loadErr.message} onRetry={reload} />;
  if (!data) return null;

  const sprint = data.sprint;
  const header = (
    <div className={s.head}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1>{t("team_space.title")}</h1>
        <div className="page-sub">
          {t("ts.subtitle")} · {t("ts.updated", { time: time(new Date().toISOString()), tz: tzLabel })}
        </div>
      </div>
      <div className={s.headActions}>
        <label className={s.pickLabel}>
          {t("ts.team")}
          <select value={data.scope} onChange={(e) => setParam("team", e.target.value)} aria-label={t("ts.team")}>
            <option value="all">{t("ts.all_teams")}</option>
            {data.scopes.teams.length > 0 && (
              <optgroup label={t("ts.teams")}>
                {data.scopes.teams.map((x) => <option key={x.id} value={`team:${x.id}`}>{x.name}</option>)}
              </optgroup>
            )}
            {data.scopes.departments.length > 0 && (
              <optgroup label={t("ts.departments")}>
                {data.scopes.departments.map((x) => <option key={x.id} value={`dept:${x.id}`}>{x.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
        {data.sprints.length > 0 && (
          <label className={s.pickLabel}>
            {t("ts.sprint")}
            <select value={sprint?.id ?? ""} onChange={(e) => setParam("sprint", e.target.value)} aria-label={t("ts.sprint")}>
              {data.sprints.map((x) => (
                <option key={x.id} value={x.id}>{x.name} · {t(`ts.status.${x.status}`)}</option>
              ))}
            </select>
          </label>
        )}
        {data.can_manage_teams && (
          <button type="button" className="btn" onClick={() => setTeamsOpen(true)}>
            <Users size={15} /> {t("ts.manage_teams")}
          </button>
        )}
        {sprint && (
          <Link href={`/sprints/${sprint.id}`} className="btn primary">
            <Columns3 size={15} /> {t("ts.open_board")}
          </Link>
        )}
      </div>
    </div>
  );

  const teamsModal = data.can_manage_teams && (
    <TeamsModal open={teamsOpen} onClose={() => setTeamsOpen(false)} departments={data.scopes.departments} onChanged={refresh} />
  );

  if (!sprint) {
    return (
      <div className="page stack" style={{ gap: 16 }}>
        {header}
        <div className="card">
          <Empty icon={<Columns3 size={22} />} title={t("ts.empty_title")} hint={t("ts.empty_hint")}
            action={<Link href="/sprints" className="btn" style={{ marginTop: 10 }}>{t("ts.go_sprints")}</Link>} />
        </div>
        {teamsModal}
      </div>
    );
  }

  const total = sprint.task_total;
  const startedPct = sprint.starts_on && sprint.ends_on ? elapsedPct(sprint.starts_on, sprint.ends_on, data.today) : null;
  const onTrack = startedPct == null || sprint.progress_pct + 10 >= startedPct;
  const daysLeftLabel =
    sprint.days_left == null ? "—" : sprint.days_left > 1 ? t("ts.days_left", { n: sprint.days_left })
      : sprint.days_left === 1 ? t("ts.day_left") : sprint.days_left === 0 ? t("ts.ends_today") : t("ts.ended", { n: -sprint.days_left });
  const k = data.kpis;
  const filterDefs: { id: Filter; label: string; n: number }[] = [
    { id: "all", label: t("ts.filter.all"), n: data.filters.all },
    { id: "mine", label: t("ts.filter.mine"), n: data.filters.mine },
    { id: "overdue", label: t("ts.filter.overdue"), n: data.filters.overdue },
    { id: "waiting_review", label: t("ts.filter.waiting"), n: data.filters.waiting_review },
    { id: "needs_changes", label: t("ts.filter.needs_changes"), n: data.filters.needs_changes },
    { id: "unassigned", label: t("ts.filter.unassigned"), n: data.filters.unassigned },
  ];

  // Group activity by day (Today / Yesterday / dd/mm/yyyy).
  const yesterday = shiftDay(data.today, -1);
  const actGroups: { label: string; items: Overview["activity"] }[] = [];
  for (const a of data.activity) {
    const label = a.day === data.today ? t("ts.today") : a.day === yesterday ? t("ts.yesterday") : fmtDate(a.day);
    const g = actGroups[actGroups.length - 1];
    if (g && g.label === label) g.items.push(a);
    else actGroups.push({ label, items: [a] });
  }

  return (
    <div className="page stack" style={{ gap: 16 }}>
      {header}

      {sprint.limited_view && <div className="notice small">{t("ts.limited")}</div>}

      {/* Sprint header */}
      <section className={`card ${s.sprintCard}`} aria-label={sprint.name}>
        <div className={s.sprintMain}>
          <div className={s.sprintTitle}>
            <span>{sprint.name}</span>
            <Chip tone={sprint.status === "current" ? "green" : sprint.status === "planning" ? "blue" : "gray"}>{t(`ts.status.${sprint.status}`)}</Chip>
            {sprint.managing_department_name && <Chip>{sprint.managing_department_name}</Chip>}
            {sprint.status === "current" && total > 0 && <Chip tone={onTrack ? "lime" : "amber"}>{onTrack ? t("ts.on_track") : t("ts.behind")}</Chip>}
          </div>
          <div className={s.kicker}>{t("ts.sprint_goal")}</div>
          <div className="small" style={{ marginTop: 4 }}>{sprint.goal?.trim() ? sprint.goal : <span className="muted">{t("ts.no_goal")}</span>}</div>
          <div className={s.facts}>
            <div>
              <div className={s.factN} dir="ltr">{sprint.starts_on || sprint.ends_on ? `${fmtDate(sprint.starts_on) || "—"} → ${fmtDate(sprint.ends_on) || "—"}` : t("ts.no_dates")}</div>
              <div className="muted tiny">{t("ts.sprint_dates")}</div>
            </div>
            <div>
              <div className={s.factN}>{daysLeftLabel}</div>
              <div className="muted tiny">{sprint.ends_on ? t("ts.ends_on", { date: fmtDate(sprint.ends_on) }) : "—"}</div>
            </div>
            <div>
              <div className={s.factN}>{sprint.projects.length === 1 ? t("ts.project_1") : t("ts.projects_n", { n: sprint.projects.length })}</div>
              <div className="muted tiny ellipsis" style={{ maxWidth: 220 }}>{sprint.projects.map((p) => p.name).join(" · ") || t("ts.no_projects")}</div>
            </div>
            <div>
              <div className="avatar-stack">{data.members.slice(0, 6).map((m) => <Avatar key={m.id} name={m.display_name} size={22} owner={m.role === "super_admin"} />)}</div>
              <div className="muted tiny" style={{ marginTop: 3 }}>{data.members.length === 1 ? t("ts.member_1") : t("ts.members_n", { n: data.members.length })}</div>
            </div>
          </div>
        </div>
        <div className={s.sprintSide}>
          <div className="row gap8" style={{ alignItems: "baseline" }}>
            <span className={s.pct}>{sprint.progress_pct}%</span>
            <span className="muted small">{t("ts.progress_of", { done: sprint.task_approved, total })}</span>
          </div>
          <div className={s.stack} role="img" aria-label={`${sprint.progress_pct}%`}>
            {total > 0 && ["successfully_done", "in_review", "ready_for_review", "needs_changes", "in_progress", "todo"].map((st) => {
              const n = sprint.stage_counts[st as Stage] ?? 0;
              return n ? <span key={st} className={s[`s_${st}`]} style={{ width: `${(n / total) * 100}%` }} /> : null;
            })}
          </div>
          <div className={s.legend}>
            {(["successfully_done", "in_review", "ready_for_review", "needs_changes", "in_progress", "todo"] as Stage[]).map((st) => (
              <span key={st}><i className={`${s.dot} ${s[`s_${st}`]}`} />{t(`ts.col.${st}`)} {sprint.stage_counts[st] ?? 0}</span>
            ))}
          </div>
        </div>
      </section>

      {/* KPI strip */}
      <div className={s.kpis}>
        <Kpi tone="s_ready_for_review" label={t("ts.kpi.ready")} n={k.ready_for_review}
          hint={k.oldest_ready_hours != null ? t("ts.kpi.ready_hint", { age: age(k.oldest_ready_hours) }) : t("ts.kpi.none")} onClick={() => setFilter("waiting_review")} />
        <Kpi tone="s_in_review" label={t("ts.kpi.in_review")} n={k.in_review} hint={t("ts.kpi.in_review_hint")} onClick={() => setFilter("waiting_review")} />
        <Kpi tone="s_needs_changes" label={t("ts.kpi.needs_changes")} n={k.needs_changes} hint={t("ts.kpi.needs_changes_hint")} warn={k.needs_changes > 0} onClick={() => setFilter("needs_changes")} />
        <Kpi tone="s_needs_changes" label={t("ts.kpi.overdue")} n={k.overdue}
          hint={k.overdue_top_member ? t("ts.kpi.overdue_hint", { n: k.overdue_top_member.count, name: k.overdue_top_member.name }) : t("ts.kpi.none")} warn={k.overdue > 0} onClick={() => setFilter("overdue")} />
        <Kpi tone="s_successfully_done" label={t("ts.kpi.approved_week")} n={k.approved_this_week} hint={t("ts.kpi.vs_last_week", { n: k.approved_last_week })} good={k.approved_this_week > 0} />
      </div>

      {/* Quick filters */}
      <div className={s.filters} role="toolbar" aria-label={t("ts.filter.all")}>
        {filterDefs.map((f) => (
          <button key={f.id} type="button" className={`${s.fchip}${filter === f.id ? ` ${s.fchipOn}` : ""}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label} <span className={s.fcount}>{f.n}</span>
          </button>
        ))}
        <span style={{ width: 8 }} />
        {data.members.map((m) => (
          <button key={m.id} type="button" className={`${s.avatarBtn}${person === m.id ? ` ${s.avatarOn}` : ""}`} aria-pressed={person === m.id}
            title={t("ts.filter.person", { name: m.display_name })} onClick={() => setPerson(person === m.id ? null : m.id)}>
            <Avatar name={m.display_name} size={26} owner={m.role === "super_admin"} />
          </button>
        ))}
        {(filter !== "all" || person) && (
          <button type="button" className="link small" onClick={() => { setFilter("all"); setPerson(null); }}>{t("ts.filter.clear")}</button>
        )}
      </div>

      {/* Workload */}
      <section className="card">
        <div className={s.sectionHead}>
          <Users size={16} /><span className={s.sectionTitle}>{t("ts.workload")}</span><span className="muted small">{t("ts.workload_hint")}</span>
        </div>
        {data.members.length === 0 ? (
          <Empty title={t("ts.workload_empty")} hint={t("ts.workload_empty_hint")} />
        ) : (
          <div className={s.workload}>
            {data.members.map((m) => (
              <div key={m.id} className={`${s.person}${m.over_capacity ? ` ${s.personOver}` : ""}`}>
                <div className={s.personHead}>
                  <Avatar name={m.display_name} size={28} owner={m.role === "super_admin"} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="small strong ellipsis">{m.display_name}</div>
                    <div className="muted tiny ellipsis">{t(`role.${m.role}`)}{m.department_name ? ` · ${m.department_name}` : ""}</div>
                  </div>
                  {m.overdue > 0 ? <Chip tone="red">{t("ts.overdue_n", { n: m.overdue })}</Chip>
                    : m.over_capacity ? <Chip tone="red">{t("ts.load.over")}</Chip>
                    : m.load === "light" ? <Chip>{t("ts.load.light")}</Chip>
                    : <Chip tone="green">{t("ts.load.balanced")}</Chip>}
                </div>
                <div className={s.stack} style={{ margin: "10px 0 0" }}>
                  {STAGES.map((st) => (m.counts[st] ? <span key={st} className={s[`s_${st}`]} style={{ width: `${(m.counts[st] / Math.max(1, m.open + m.counts.successfully_done)) * 100}%` }} /> : null))}
                </div>
                <div className={s.counts}>
                  {STAGES.map((st) => (
                    <div key={st}><div className={s.countN}>{m.counts[st]}</div><div className={s.countL}>{t(`ts.short.${st}`)}</div></div>
                  ))}
                </div>
                <div className={s.loadRow}>
                  <span>{t("ts.load")}</span>
                  <span className={m.over_capacity ? s.warn : undefined}>{t("ts.load_value", { open: m.open, cap: m.capacity })}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sprint board */}
      <section className="card">
        <div className={s.sectionHead}>
          <Columns3 size={16} /><span className={s.sectionTitle}>{t("ts.board")}</span><span className="muted small grow">{t("ts.board_hint")}</span>
          <button type="button" className="icon-btn" onClick={refresh} aria-label={t("common.retry")}><RefreshCcw size={14} /></button>
        </div>
        {total === 0 ? (
          <Empty title={t("ts.board_empty")} hint={t("ts.board_empty_hint")} />
        ) : (
          <div className={s.board}>
            {data.board.map((col) => {
              const items = col.items.filter(matches);
              const open = !!expanded[col.stage];
              const shown = open ? items : items.slice(0, COL_LIMIT);
              return (
                <div key={col.stage} className={`kanban-col stage-${col.stage} ${s.col}`}>
                  <div className="kanban-col-head" style={{ cursor: "default" }}>
                    <i className={`${s.dot} ${s[`s_${col.stage}`]}`} />
                    <span className="kanban-col-title">{t(`ts.col.${col.stage}`)}</span>
                    <span className="kanban-count">{items.length}</span>
                  </div>
                  {items.length === 0 && <div className="muted tiny" style={{ padding: "6px 8px" }}>{t("ts.col_empty")}</div>}
                  {shown.map((c) => (
                    <article key={c.id} className={`task-card${c.has_blocker ? ` ${s.cardBlocked}` : ""}`} style={{ padding: 10, gap: 6 }}>
                      <div className={s.cardTop}>
                        <span className="mono">{c.key}</span>
                        {c.project_name && <Chip>{c.project_name}</Chip>}
                        {c.has_blocker && <Chip tone="red">{t("ts.blocked")}</Chip>}
                      </div>
                      <button type="button" className={s.cardTitle} onClick={() => openTask(router, c.key)}>{c.title}</button>
                      <div className={s.cardFoot}>
                        <span className={c.overdue ? s.warn : "muted"}>
                          {cardMeta(c, t, age, data.today)}
                        </span>
                        <span className="row gap8" style={{ gap: 4 }}>
                          <StageMenu stage={c.stage} role={role} stages={STAGES} freeMove={false} compact pending={pending === c.id}
                            labels={Object.fromEntries(STAGES.map((st) => [st, t(`ts.col.${st}`)]))}
                            onSelect={(to) => moveStage(c, to)} label={t("stage.change")} />
                          {c.assignee_name ? <Avatar name={c.assignee_name} size={20} /> : <Chip tone="amber">{t("ts.unassigned")}</Chip>}
                        </span>
                      </div>
                    </article>
                  ))}
                  {items.length > COL_LIMIT && (
                    <button type="button" className={s.colMore} onClick={() => setExpanded({ ...expanded, [col.stage]: !open })}>
                      {open ? t("ts.show_less") : t("ts.more_n", { n: items.length - COL_LIMIT })}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Review queue · Blockers · Activity */}
      <div className={s.bottom}>
        <section className="card">
          <div className={s.sectionHead}>
            <RefreshCcw size={15} /><span className={`${s.sectionTitle} grow`}>{t("ts.review_queue")}</span>
            {data.review_queue.length > 0 && <Chip tone="amber">{data.review_queue.length}</Chip>}
            <Link href="/reviews" className="link small">{t("common.view_all")}</Link>
          </div>
          {data.review_queue.length === 0 ? (
            <Empty title={t("ts.review_empty")} hint={t("ts.review_empty_hint")} />
          ) : (
            data.review_queue.slice(0, 6).map((c) => (
              <div key={c.id} className={s.listItem}>
                <Avatar name={c.assignee_name ?? "–"} size={26} />
                <div className={s.listMain}>
                  <div className="row gap8" style={{ alignItems: "flex-start" }}>
                    <button type="button" className={`${s.linkBtn} grow`} onClick={() => openTask(router, c.key)}>
                      <span className="mono muted">{c.key}</span> · {c.title}
                    </button>
                    <span className="tiny strong" style={{ color: (c.waiting_hours ?? 0) >= 48 ? "#b42318" : undefined }}>{age(c.waiting_hours)}</span>
                  </div>
                  <div className="row gap8" style={{ marginTop: 4 }}>
                    <Chip tone={c.stage === "in_review" ? "blue" : "amber"}>{t(`ts.col.${c.stage}`)}</Chip>
                    <span className="muted tiny">{c.assignee_name ?? t("ts.unassigned")}</span>
                  </div>
                  {c.can_review && (
                    <div className={s.actions}>
                      <button type="button" className={`btn primary ${s.smallBtn}`} disabled={pending === c.id} onClick={() => moveStage(c, "successfully_done")}>{t("ts.approve")}</button>
                      {c.stage === "ready_for_review" && (
                        <button type="button" className={`btn ${s.smallBtn}`} disabled={pending === c.id} onClick={() => moveStage(c, "in_review")}>{t("ts.start_review")}</button>
                      )}
                      <button type="button" className={`btn ${s.smallBtn}`} disabled={pending === c.id} onClick={() => moveStage(c, "needs_changes")}>{t("ts.request_changes")}</button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </section>

        <section className="card">
          <div className={s.sectionHead}>
            <AlertTriangle size={15} /><span className={`${s.sectionTitle} grow`}>{t("ts.attention")}</span>
            {data.attention.length > 0 && <Chip tone="red">{data.attention.length}</Chip>}
          </div>
          {data.attention.length === 0 ? (
            <Empty title={t("ts.attention_empty")} hint={t("ts.attention_empty_hint")} />
          ) : (
            data.attention.slice(0, 8).map((x) => (
              <div key={x.task.id} className={s.listItem}>
                <i className={`${s.dot} ${x.kind === "unassigned" ? s.s_todo : x.kind === "stuck_review" ? s.s_ready_for_review : s.s_needs_changes}`} style={{ marginTop: 6 }} />
                <div className={s.listMain}>
                  <div className="row gap8" style={{ alignItems: "flex-start" }}>
                    <button type="button" className={`${s.linkBtn} grow`} onClick={() => openTask(router, x.task.key)}>
                      <span className="mono muted">{x.task.key}</span> · {x.task.title}
                    </button>
                    {x.kind === "overdue" && <span className={`tiny strong ${s.warn}`}>{t("ts.late_n", { n: x.task.days_late })}</span>}
                    {x.kind === "stuck_review" && <span className="tiny strong">{age(x.task.waiting_hours)}</span>}
                  </div>
                  <div className="row gap8" style={{ marginTop: 4, flexWrap: "wrap" }}>
                    <Chip tone={x.kind === "unassigned" ? "gray" : x.kind === "stuck_review" ? "amber" : "red"}>{t(`ts.kind.${x.kind}`)}</Chip>
                    <span className="muted tiny">
                      {x.kind === "blocked" ? (x.reason ?? "") + (x.accountable_name ? ` · ${t("ts.waiting_for", { name: x.accountable_name })}` : "")
                        : x.kind === "stuck_review" ? t("ts.stuck_for", { age: age(x.task.waiting_hours) })
                        : x.kind === "unassigned" ? t("ts.unassigned_ends", { n: x.days_left ?? 0 })
                        : x.task.assignee_name ?? t("ts.unassigned")}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </section>

        <section className="card">
          <div className={s.sectionHead}>
            <Activity size={15} /><span className={`${s.sectionTitle} grow`}>{t("ts.activity")}</span>
          </div>
          {data.activity.length === 0 ? (
            <Empty title={t("ts.activity_empty")} hint={t("ts.activity_empty_hint")} />
          ) : (
            actGroups.map((g, gi) => (
              <div key={g.label + gi}>
                {gi > 0 || g.label !== t("ts.today") ? <div className={s.dayHead}>{g.label}</div> : null}
                {g.items.slice(0, 10).map((a) => (
                  <div key={a.id} className={s.listItem} style={{ padding: "8px 0" }}>
                    <Avatar name={a.actor_name ?? "–"} size={24} />
                    <div className={s.listMain}>
                      <div className="small">
                        <strong>{a.actor_name ?? "—"}</strong> {activityText(a, t)}
                      </div>
                      <div className="muted tiny">{time(a.created_at)} · {t(`ts.kind_label.${a.kind}`)}</div>
                    </div>
                  </div>
                ))}
              </div>
            ))
          )}
        </section>
      </div>

      <div className={s.footer}>{t("ts.footer", { tz: tzLabel })}</div>
      {teamsModal}
    </div>
  );
}

function Kpi({ label, n, hint, tone, warn, good, onClick }: { label: string; n: number; hint: string; tone: string; warn?: boolean; good?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <div className={s.kpiLabel}><i className={`${s.dot} ${s[tone]}`} />{label}</div>
      <div className={s.kpiN}>{n}</div>
      <div className={`tiny ${warn ? s.warn : good ? s.good : "muted"}`}>{hint}</div>
    </>
  );
  return onClick ? (
    <button type="button" className="card" style={{ textAlign: "start", font: "inherit", color: "inherit", cursor: "pointer" }} onClick={onClick}>{body}</button>
  ) : (
    <div className="card">{body}</div>
  );
}

function cardMeta(c: Card, t: (k: string, v?: Record<string, string | number>) => string, age: (h: number | null) => string, today: string) {
  if (c.stage === "successfully_done") return c.approved_on === today ? t("ts.approved_today") : c.approved_on ? t("ts.approved_on", { date: fmtDate(c.approved_on) }) : "";
  if (c.overdue && c.due_date) return t("ts.overdue_on", { date: fmtDate(c.due_date) });
  if ((c.stage === "ready_for_review" || c.stage === "in_review") && c.waiting_hours != null) return t("ts.waiting", { age: age(c.waiting_hours) });
  if (c.comment_count > 0 && c.stage === "in_review") return t("ts.comments_n", { n: c.comment_count });
  if (c.due_date) return t("ts.due_on", { date: fmtDate(c.due_date) });
  return "";
}

function activityText(a: Overview["activity"][number], t: (k: string, v?: Record<string, string | number>) => string) {
  const task = a.task_key ?? "";
  if (a.kind === "comment") return t("ts.act.comment", { task });
  if (a.kind === "sprint") return t("ts.act.sprint");
  if (a.action === "task.stage_changed" && a.to_stage) return t("ts.act.stage", { task, stage: t(`ts.col.${a.to_stage}`) });
  if (a.action === "task.created") return t("ts.act.created", { task });
  if (a.action === "task.updated") return t("ts.act.updated", { task });
  return t("ts.act.other", { task });
}

function dayNum(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}
function shiftDay(ymd: string, n: number) {
  return new Date((dayNum(ymd) + n) * 86_400_000).toISOString().slice(0, 10);
}
function elapsedPct(start: string, end: string, today: string) {
  const span = dayNum(end) - dayNum(start);
  if (span <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round(((dayNum(today) - dayNum(start)) / span) * 100)));
}

// ------------------------------------------------------------------ teams (create / people / capacity)
const EMPTY_PICK = { on: false, lead: false, cap: "" };
type TeamItem = { id: string; name: string; department_id: string | null; department_name: string | null; default_capacity: number; version: number;
  members: { id: string; display_name: string; role: "lead" | "member"; capacity_open_tasks: number | null }[] };

function TeamsModal({ open, onClose, departments, onChanged }: { open: boolean; onClose: () => void; departments: { id: string; name: string }[]; onChanged: () => void }) {
  const { t } = useT();
  const { session } = useSession();
  const { toast, error } = useToast();
  const { data, refresh } = useApi<{ items: TeamItem[] }>(open ? "/team-space/teams" : null, { poll: 0 });
  const [name, setName] = useState("");
  const [dept, setDept] = useState("");
  const [cap, setCap] = useState(6);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Record<string, Record<string, { on: boolean; lead: boolean; cap: string }>>>({});
  const people = (session?.members ?? []).filter((m: any) => m.state !== "inactive");

  async function create() {
    setBusy(true);
    try {
      await post("/team-space/teams", { name: name.trim(), department_id: dept || null, default_capacity: cap }, newKey());
      setName("");
      toast(t("ts.teams.saved"), "success");
      refresh();
      onChanged();
    } catch (e) { error(e); } finally { setBusy(false); }
  }
  function draftFor(team: TeamItem) {
    if (edit[team.id]) return edit[team.id];
    return Object.fromEntries(team.members.map((m) => [m.id, { on: true, lead: m.role === "lead", cap: m.capacity_open_tasks ? String(m.capacity_open_tasks) : "" }]));
  }
  async function saveMembers(team: TeamItem) {
    const d = draftFor(team);
    setBusy(true);
    try {
      await put(`/team-space/teams/${team.id}/members`, {
        members: Object.entries(d).filter(([, v]) => v.on).map(([id, v]) => ({ member_id: id, role: v.lead ? "lead" : "member", capacity_open_tasks: v.cap ? Number(v.cap) : null })),
      });
      toast(t("ts.teams.saved"), "success");
      setEdit({ ...edit, [team.id]: undefined as any });
      refresh();
      onChanged();
    } catch (e) { error(e); } finally { setBusy(false); }
  }
  async function archive(team: TeamItem) {
    setBusy(true);
    try {
      await patch(`/team-space/teams/${team.id}`, { archived: true, expected_version: team.version });
      refresh();
      onChanged();
    } catch (e) { error(e); } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={t("ts.teams.title")} subtitle={t("ts.teams.hint")} wide>
      <div className="stack" style={{ gap: 14 }}>
        <div className="row gap8" style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
          <Field label={t("ts.teams.name")}><input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></Field>
          <Field label={t("ts.teams.department")}>
            <select value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="">{t("ts.teams.no_department")}</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label={t("ts.teams.capacity")}><input type="number" min={1} max={100} value={cap} onChange={(e) => setCap(Number(e.target.value) || 6)} style={{ width: 90 }} /></Field>
          <button type="button" className="btn primary" disabled={busy || !name.trim()} onClick={create}><Plus size={14} /> {t("ts.teams.create")}</button>
        </div>
        {!data ? <Spinner /> : data.items.length === 0 ? <Empty title={t("ts.teams.empty")} /> : data.items.map((team) => {
          const d = draftFor(team);
          const set = (id: string, v: Partial<{ on: boolean; lead: boolean; cap: string }>) =>
            setEdit({ ...edit, [team.id]: { ...d, [id]: { ...EMPTY_PICK, ...d[id], ...v } } });
          return (
            <div key={team.id} className={s.teamRow}>
              <div className="row gap8">
                <strong className="grow">{team.name}</strong>
                {team.department_name && <Chip>{team.department_name}</Chip>}
                <span className="muted tiny">{t("ts.load_value", { open: team.members.length, cap: team.default_capacity })}</span>
              </div>
              <div className="muted tiny" style={{ marginTop: 8 }}>{t("ts.teams.members")}</div>
              <div className={s.memberPick}>
                {people.map((p: any) => (
                  <div key={p.id} style={{ display: "contents" }}>
                    <label className="row gap8"><input type="checkbox" checked={!!d[p.id]?.on} onChange={(e) => set(p.id, { on: e.target.checked })} /> {p.display_name}</label>
                    <label className="row gap8 tiny"><input type="checkbox" disabled={!d[p.id]?.on} checked={!!d[p.id]?.lead} onChange={(e) => set(p.id, { lead: e.target.checked })} /> {t("ts.teams.lead")}</label>
                    <input type="number" min={1} max={100} placeholder={String(team.default_capacity)} disabled={!d[p.id]?.on} value={d[p.id]?.cap ?? ""} onChange={(e) => set(p.id, { cap: e.target.value })} aria-label={t("ts.teams.capacity")} />
                  </div>
                ))}
              </div>
              <div className={s.actions}>
                <button type="button" className={`btn primary ${s.smallBtn}`} disabled={busy} onClick={() => saveMembers(team)}>{t("ts.teams.save_members")}</button>
                <button type="button" className={`btn ${s.smallBtn}`} disabled={busy} onClick={() => archive(team)}>{t("ts.teams.archive")}</button>
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

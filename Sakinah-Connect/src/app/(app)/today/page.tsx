"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, MessageSquareText, TriangleAlert } from "lucide-react";
import { useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { fmtDate, fmtTime, todayCairo } from "@/lib/shared/format";
import { useCrumbs } from "@/components/shell";
import { openTask } from "@/components/task-panel";
import { useSession } from "@/components/providers";
import { Chip, Empty, ErrorState, Spinner, Tabs, TaskProgress } from "@/components/ui";
import styles from "./today.module.css";

type MyTab = "upcoming" | "overdue" | "completed";
const TONES = [
  { bg: "var(--chip-green-bg)", fg: "var(--chip-green-fg)" },
  { bg: "var(--chip-blue-bg)", fg: "var(--chip-blue-fg)" },
  { bg: "var(--chip-amber-bg)", fg: "var(--chip-amber-fg)" },
  { bg: "var(--chip-purple-bg)", fg: "var(--chip-purple-fg)" },
  { bg: "var(--chip-red-bg)", fg: "var(--chip-red-fg)" },
  { bg: "var(--chip-lime-bg)", fg: "var(--chip-lime-fg)" },
];
const toneFor = (s: string) => TONES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
const MAX_TASKS = 8;

function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export default function TodayPage() {
  const { t, lang } = useT();
  const { session } = useSession();
  const router = useRouter();
  const [tab, setTab] = useState<MyTab>("upcoming");
  useCrumbs([{ label: t("today.title") }]);
  const { data, error, loading, refresh } = useApi<{
    counts: Record<string, number>;
    needs_attention: any[];
    current_milestones: any[];
    recent_comments: { items: any[]; total: number };
  }>("/today");
  // Existing endpoints, already used by /my-work and /admin: tasks assigned to me, and visible projects.
  const mine = useApi<{ items: any[] }>("/tasks?scope=assigned&limit=200&sort=due", { poll: 30_000 });
  const projects = useApi<{ items: any[] }>("/projects", { poll: 30_000 });
  const tz = session?.workspace.timezone ?? "Africa/Cairo";
  const today = todayCairo(tz);
  const soonEnd = addDays(today, 7);

  const buckets = useMemo(() => {
    const items = mine.data?.items ?? [];
    const open = items.filter((x) => x.stage !== "completed");
    const overdue = open.filter((x) => x.overdue);
    const upcoming = open.filter((x) => !x.overdue);
    const done = items
      .filter((x) => x.stage === "completed")
      .sort((a, b) => String(b.approved_at ?? b.updated_at ?? "").localeCompare(String(a.approved_at ?? a.updated_at ?? "")));
    return { upcoming, overdue, completed: done };
  }, [mine.data]);

  const projectTiles = useMemo(() => {
    const items = [...(projects.data?.items ?? [])]
      .filter((p) => !p.archived_at)
      .sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")))
      .slice(0, 6);
    return items.map((p) => {
      const mineHere = buckets.upcoming.concat(buckets.overdue).filter((x) => x.project_id === p.id);
      const dueSoon = mineHere.filter((x) => x.due_date && x.due_date >= today && x.due_date <= soonEnd).length;
      return { p, dueSoon, overdue: mineHere.filter((x) => x.overdue).length };
    });
  }, [projects.data, buckets, today, soonEnd]);

  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (error) return <ErrorState message={error.message} onRetry={refresh} />;
  if (!data) return null;

  const firstName = (session?.me.display_name ?? "").trim().split(/\s+/)[0] || "";
  const locale = lang === "ar" ? "ar-EG-u-nu-latn" : "en-US";
  const dateLabel = new Intl.DateTimeFormat(locale, { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(new Date());
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greetKey = hour < 12 ? "tdy.greet_morning" : hour < 18 ? "tdy.greet_afternoon" : "tdy.greet_evening";

  const stats = [
    { key: "todo", label: t("stage.todo"), n: data.counts.todo },
    { key: "in_progress", label: t("today.in_progress"), n: data.counts.in_progress },
  ];


  const dueLabel = (d: string | null | undefined) => {
    if (!d) return "";
    if (d === today) return t("tdy.today");
    if (d === addDays(today, 1)) return t("tdy.tomorrow");
    return fmtDate(d);
  };

  const shown = buckets[tab].slice(0, MAX_TASKS);
  const hidden = buckets[tab].length - shown.length;
  const emptyKey = tab === "upcoming" ? "tdy.no_upcoming" : tab === "overdue" ? "tdy.no_overdue" : "tdy.no_completed";

  return (
    <div className={`page ${styles.wrap}`}>
      <header className={styles.hero}>
        <div className={styles.date}>{dateLabel}</div>
        <h1 className={styles.hello}>{firstName ? t(greetKey, { name: firstName }) : t("today.title")}</h1>
        <div className={styles.stats} aria-label={t("today.title")}>
          {mine.data && (
            <span className={`${styles.seg} ${styles.segGood}`}>
              <b>{buckets.completed.length}</b> {t("tdy.stat_completed")}
            </span>
          )}
          {stats.map((c) => (
            <span key={c.key} className={styles.seg}>
              <b>{c.n}</b> {c.label}
            </span>
          ))}
        </div>
      </header>

      <div className={styles.grid}>
        {/* My tasks */}
        <section className={`card ${styles.widget}`}>
          <div className={styles.wHead}>
            <h2 className={styles.wTitle}>{t("tdy.my_tasks")}</h2>
            <Link href="/my-work" className={`link ${styles.wLink}`}>
              {t("tdy.open_my_work")}
            </Link>
          </div>
          <Tabs
            label={t("tdy.my_tasks")}
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "upcoming", label: `${t("tdy.upcoming")} (${buckets.upcoming.length})` },
              { id: "overdue", label: `${t("tdy.overdue")} (${buckets.overdue.length})` },
              { id: "completed", label: `${t("tdy.completed")} (${buckets.completed.length})` },
            ]}
          />
          {mine.loading && !mine.data && (
            <div className={styles.wEmpty}>
              <Spinner size={16} />
            </div>
          )}
          {mine.error && !mine.data && <div className={styles.wEmpty}>{t("tdy.load_error")}</div>}
          {mine.data && !shown.length && <div className={styles.wEmpty}>{t(emptyKey)}</div>}
          {shown.map((task) => {
            const done = task.stage === "completed";
            const tone = toneFor(task.project_name ?? "");
            return (
              <button key={task.id} type="button" className={styles.tRow} onClick={() => openTask(router, task.key)}>
                <span className={`${styles.ring} ${done ? styles.ringDone : ""}`} style={done ? undefined : { borderColor: `var(--stage-${task.stage})` }} aria-hidden>
                  {done && <Check size={10} strokeWidth={3} />}
                </span>
                <span className={`${styles.tTitle} ${done ? styles.tDone : ""}`}>{task.title}</span>
                {task.has_blocker && !done && <Chip tone="amber">{t("task.blocked")}</Chip>}
                {task.project_name && (
                  <span className={styles.proj} style={{ background: tone.bg, color: tone.fg }}>
                    {task.project_name}
                  </span>
                )}
                <span className={`${styles.due} ${task.overdue ? styles.dueLate : task.due_date && task.due_date <= soonEnd && !done ? styles.dueSoon : ""}`}>
                  {done ? fmtDate(String(task.approved_at ?? task.updated_at ?? "").slice(0, 10)) : dueLabel(task.due_date) || t("tdy.no_date")}
                </span>
              </button>
            );
          })}
          {hidden > 0 && <div className={styles.more}>{t("tdy.more", { n: hidden })}</div>}
        </section>

        {/* Projects */}
        <section className={`card ${styles.widget}`}>
          <div className={styles.wHead}>
            <h2 className={styles.wTitle}>{t("tdy.projects")}</h2>
            <span className={styles.wHint}>{t("tdy.recent")}</span>
            <Link href="/projects" className={`link ${styles.wLink}`}>
              {t("common.view_all")}
            </Link>
          </div>
          {projects.loading && !projects.data && (
            <div className={styles.wEmpty}>
              <Spinner size={16} />
            </div>
          )}
          {projects.error && !projects.data && <div className={styles.wEmpty}>{t("tdy.load_error")}</div>}
          {projects.data && !projectTiles.length && <div className={styles.wEmpty}>{t("tdy.no_projects")}</div>}
          <div className={styles.projGrid}>
            {projectTiles.map(({ p, dueSoon, overdue }) => {
              const tone = toneFor(p.name ?? "");
              return (
                <Link key={p.id} href={`/projects/${p.id}`} className={styles.pTile}>
                  <span className={styles.pIcon} style={{ background: tone.bg, color: tone.fg }}>
                    {[...(p.name ?? "?")][0]?.toUpperCase()}
                  </span>
                  <span className={styles.pText}>
                    <div className={styles.pName}>{p.name}</div>
                    <div className={styles.pSub}>
                      {dueSoon === 1 ? t("tdy.due_soon_1") : dueSoon > 1 ? t("tdy.due_soon_n", { n: dueSoon }) : t("tdy.none_due")}
                      {overdue > 0 && (
                        <>
                          {" · "}
                          <span className={styles.pLate}>{t("tdy.overdue_n", { n: overdue })}</span>
                        </>
                      )}
                    </div>
                    {p.task_total > 0 && <div className={styles.pSub}>{t("tdy.progress", { done: p.task_approved, total: p.task_total })}</div>}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Goals = current milestones */}
        <section className={`card ${styles.widget}`}>
          <div className={styles.wHead}>
            <h2 className={styles.wTitle}>{t("tdy.goals")}</h2>
            <span className={styles.wHint}>{t("tdy.goals_hint")}</span>
          </div>
          {!data.current_milestones.length && <Empty title={t("today.no_milestones")} />}
          {data.current_milestones.map((m) => {
            const pct = m.task_total ? Math.round((m.task_approved / m.task_total) * 100) : 0;
            const late = !!m.target_date && m.target_date < today && pct < 100;
            return (
              <Link key={m.id} href={`/projects/${m.project_id}`} className={styles.goal}>
                <div className={styles.gTop}>
                  <span className={styles.gName}>{m.title}</span>
                  <span className={`${styles.gPct} ${late ? styles.gPctLate : ""}`}>{pct}%</span>
                </div>
                <div className={styles.gSub}>
                  <span className="ellipsis">{m.project_name}</span>
                  <span className={late ? styles.pLate : ""}>{late ? t("tdy.past_target") : m.target_date ? t("tdy.target", { date: fmtDate(m.target_date) }) : t("tdy.no_target")}</span>
                </div>
                <div style={{ marginTop: 8 }}>
                  <TaskProgress done={m.task_approved} total={m.task_total} counts={m.stage_counts} compact />
                </div>
              </Link>
            );
          })}
        </section>

        {/* Needs attention */}
        <section className={`card ${styles.widget}`}>
          <div className={styles.wHead}>
            <TriangleAlert size={15} />
            <h2 className={styles.wTitle}>{t("today.needs_attention")}</h2>
          </div>
          {!data.needs_attention.length && <div className={styles.wEmpty}>{t("today.attention_clear")}</div>}
          {data.needs_attention.map((task) => (
            <button key={task.id} type="button" className={styles.tRow} onClick={() => openTask(router, task.key)}>
              <span className={styles.tTitle}>{task.title}</span>
              {task.overdue && <Chip tone="red">{t("task.overdue")}</Chip>}
              {task.has_blocker && <Chip tone="amber">{t("task.blocked")}</Chip>}
              {task.due_date && <span className={`${styles.due} muted tiny`}>{fmtDate(task.due_date)}</span>}
            </button>
          ))}
        </section>

        {/* Recent comments */}
        <section className={`card ${styles.widget}`}>
          <div className={styles.wHead}>
            <MessageSquareText size={15} />
            <h2 className={styles.wTitle}>{t("today.recent_comments")}</h2>
            {data.recent_comments.total > 0 && <Chip tone="green">{data.recent_comments.total}</Chip>}
          </div>
          {!data.recent_comments.items.length && <div className={styles.wEmpty}>{t("notifications.empty")}</div>}
          {data.recent_comments.items.map((c) => (
            <button key={c.comment_id} type="button" className={`${styles.tRow} ${styles.cmt}`} onClick={() => openTask(router, c.task_key, c.comment_id)}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className={styles.cmtMeta}>
                  <span className="mono muted">{c.task_key}</span>
                  <span className="muted tiny">{c.author_name}</span>
                  <span className="muted tiny">{fmtTime(c.created_at, lang, tz)}</span>
                </div>
                <div className={styles.cmtBody}>{c.preview}</div>
              </div>
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquareText, TriangleAlert } from "lucide-react";
import { useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { fmtDate, fmtTime } from "@/lib/shared/format";
import { useCrumbs } from "@/components/shell";
import { openTask } from "@/components/task-panel";
import { useSession } from "@/components/providers";
import { Chip, Empty, ErrorState, ProgressLine, Spinner, StageChip } from "@/components/ui";
import { WelcomeGreeting } from "@/components/welcome-greeting";

export default function TodayPage() {
  const { t, lang } = useT();
  const { session } = useSession();
  const router = useRouter();
  useCrumbs([{ label: t("today.title") }]);
  const { data, error, loading, refresh } = useApi<{
    counts: Record<string, number>;
    review_work: any[];
    needs_attention: any[];
    current_milestones: any[];
    recent_comments: { items: any[]; total: number };
  }>("/today");
  const tz = session?.workspace.timezone ?? "Africa/Cairo";

  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (error) return <ErrorState message={error.message} onRetry={refresh} />;
  if (!data) return null;

  const counts = [
    { key: "ready_for_review", label: t("today.ready"), n: data.counts.ready_for_review },
    { key: "in_review", label: t("today.in_review"), n: data.counts.in_review },
    { key: "in_progress", label: t("today.in_progress"), n: data.counts.in_progress },
    { key: "needs_changes", label: t("today.needs_changes"), n: data.counts.needs_changes },
  ];

  const firstName = (session?.me.display_name ?? "").trim().split(/\s+/)[0] || "";

  return (
    <div className="page stack" style={{ gap: 20 }}>
      <div className="page-head">
        {firstName ? <WelcomeGreeting name={firstName} /> : <h1>{t("today.title")}</h1>}
      </div>

      <div className="stat-row">
        {counts.map((c) => (
          <div key={c.key} className="card stat-card">
            <div className="muted small">{c.label}</div>
            <div className="stat-n">{c.n}</div>
          </div>
        ))}
      </div>

      <section className="card">
        <div className="row gap8" style={{ marginBottom: 10 }}>
          <strong>{t("today.ready")}</strong>
          <Link href="/reviews" className="link small grow" style={{ textAlign: "end" }}>
            {t("common.view_all")}
          </Link>
        </div>
        {!data.review_work.length && <Empty title={t("today.no_reviews")} />}
        {data.review_work.map((task) => (
          <button key={task.id} type="button" className="task-row" style={{ width: "100%", textAlign: "start" }} onClick={() => openTask(router, task.key)}>
            <span className="mono muted">{task.key}</span>
            <span className="grow ellipsis">{task.title}</span>
            <StageChip stage={task.stage} />
          </button>
        ))}
      </section>

      <section className="card">
        <div className="row gap8" style={{ marginBottom: 10 }}>
          <TriangleAlert size={15} />
          <strong>{t("today.needs_attention")}</strong>
        </div>
        {!data.needs_attention.length && <div className="muted small">{t("today.attention_clear")}</div>}
        {data.needs_attention.map((task) => (
          <button key={task.id} type="button" className="task-row" style={{ width: "100%", textAlign: "start" }} onClick={() => openTask(router, task.key)}>
            <span className="mono muted">{task.key}</span>
            <span className="grow ellipsis">{task.title}</span>
            {task.overdue && <Chip tone="red">{t("task.overdue")}</Chip>}
            {task.has_blocker && <Chip tone="amber">{t("task.blocked")}</Chip>}
            {task.due_date && <span className="muted tiny">{fmtDate(task.due_date)}</span>}
          </button>
        ))}
      </section>

      <section className="card">
        <strong style={{ display: "block", marginBottom: 10 }}>{t("today.milestones")}</strong>
        {!data.current_milestones.length && <Empty title={t("today.no_milestones")} />}
        <div className="board-grid">
          {data.current_milestones.map((m) => (
            <Link key={m.id} href={`/projects/${m.project_id}`} className="card" style={{ textDecoration: "none", color: "inherit", padding: 12 }}>
              <div className="muted tiny">{m.project_name}</div>
              <div className="strong small" style={{ margin: "4px 0 8px" }}>
                {m.title}
              </div>
              <ProgressLine done={m.task_approved} total={m.task_total} />
              <div className="muted tiny" style={{ marginTop: 6 }}>
                {t("progress.tasks_approved", { done: m.task_approved, total: m.task_total })}
                {m.target_date ? ` · ${fmtDate(m.target_date)}` : ""}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="row gap8" style={{ marginBottom: 10 }}>
          <MessageSquareText size={15} />
          <strong>{t("today.recent_comments")}</strong>
          {data.recent_comments.total > 0 && <Chip tone="green">{data.recent_comments.total}</Chip>}
        </div>
        {!data.recent_comments.items.length && <div className="muted small">{t("notifications.empty")}</div>}
        {data.recent_comments.items.map((c) => (
          <button
            key={c.comment_id}
            type="button"
            className="task-row"
            style={{ width: "100%", textAlign: "start", alignItems: "flex-start" }}
            onClick={() => openTask(router, c.task_key, c.comment_id)}
          >
            <div className="grow">
              <div className="row gap8">
                <span className="mono muted">{c.task_key}</span>
                <span className="muted tiny">{c.author_name}</span>
                <span className="muted tiny">{fmtTime(c.created_at, lang, tz)}</span>
              </div>
              <div className="small ellipsis">{c.preview}</div>
            </div>
          </button>
        ))}
      </section>
    </div>
  );
}

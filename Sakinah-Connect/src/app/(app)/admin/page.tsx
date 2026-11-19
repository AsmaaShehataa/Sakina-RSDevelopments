"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { FolderKanban, MessageSquareText, Users } from "lucide-react";
import { useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useSession } from "@/components/providers";
import { openTask } from "@/components/task-panel";
import { Avatar, Chip, Empty, ErrorState, Spinner, StageChip, TaskProgress } from "@/components/ui";

export default function AdminDashboardPage() {
  const { t } = useT();
  const { session, isAdmin, isOwner } = useSession();
  const router = useRouter();
  useCrumbs([{ label: t("admin.title") }]);

  useEffect(() => {
    if (session && !isAdmin) router.replace("/today");
  }, [session, isAdmin, router]);

  const { data: today, error: todayErr, loading: todayLoading, refresh: refreshToday } = useApi<{
    counts: Record<string, number>;
    review_work: any[];
    needs_attention: any[];
    current_milestones: any[];
  }>("/today");
  const { data: dash } = useApi<{
    sprints: { total: number; planning: number; current: number; closed: number };
    projects: { total: number };
    tasks: Record<string, number>;
    rolled_over_tasks: number;
  }>("/admin/dashboard");
  const { data: projects } = useApi<{ items: any[]; counts: { software: number; automation: number; total: number } }>("/projects");
  const { data: members } = useApi<{ items: any[] }>("/members");

  if (session && !isAdmin) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (todayLoading && !today) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (todayErr) return <ErrorState message={todayErr.message} onRetry={refreshToday} />;

  const roleCounts = {
    super_admin: members?.items.filter((m) => m.role === "super_admin").length ?? 0,
    manager: members?.items.filter((m) => m.role === "manager").length ?? 0,
    employee: members?.items.filter((m) => m.role === "employee").length ?? 0,
    pending: members?.items.filter((m) => m.state === "pending").length ?? 0,
  };

  return (
    <div className="page stack" style={{ gap: 20 }}>
      <div className="page-head">
        <h1>{t("admin.title")}</h1>
        <div className="page-sub">{t("admin.subtitle")}</div>
      </div>

      <div className="stat-row">
        <Link href="/reviews" className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("today.ready")}</div>
          <div className="stat-n">{dash?.tasks.ready_for_review ?? today?.counts.ready_for_review ?? 0}</div>
        </Link>
        <Link href="/reviews?tab=in_review" className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("today.in_review")}</div>
          <div className="stat-n">{dash?.tasks.in_review ?? today?.counts.in_review ?? 0}</div>
        </Link>
        <Link href="/reviews?tab=history" className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("stage.successfully_done")}</div>
          <div className="stat-n">{dash?.tasks.successfully_done ?? 0}</div>
        </Link>
        <Link href="/projects" className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("admin.projects")}</div>
          <div className="stat-n">{dash?.projects.total ?? projects?.counts.total ?? 0}</div>
        </Link>
        <Link href="/sprints" className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("nav.sprints")}</div>
          <div className="stat-n">{dash?.sprints.total ?? 0}</div>
          {(dash?.sprints.current ?? 0) > 0 && (
            <div className="muted tiny">{t("admin.sprints_current", { n: dash?.sprints.current ?? 0 })}</div>
          )}
        </Link>
        <Link href="/settings?tab=members" className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("admin.members")}</div>
          <div className="stat-n">{members?.items.length ?? 0}</div>
        </Link>
      </div>

      <div className="board-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <section className="card">
          <div className="row gap8" style={{ marginBottom: 12 }}>
            <MessageSquareText size={16} />
            <strong className="grow">{t("admin.review_queue")}</strong>
            <Link href="/reviews" className="link small">
              {t("common.view_all")}
            </Link>
          </div>
          {!today?.review_work?.length && <Empty title={t("admin.no_reviews")} />}
          <div className="stack" style={{ gap: 8 }}>
            {today?.review_work?.slice(0, 6).map((task: any) => (
              <button key={task.id} type="button" className="task-card" style={{ minHeight: 0 }} onClick={() => openTask(router, task.key)}>
                <div className="row gap8">
                  <span className="mono muted tiny">{task.key}</span>
                  <StageChip stage={task.stage} />
                </div>
                <div className="small strong" style={{ textAlign: "start", marginTop: 4 }}>
                  {task.title}
                </div>
                <div className="muted tiny" style={{ textAlign: "start", marginTop: 4 }}>
                  {task.project_name}
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="row gap8" style={{ marginBottom: 12 }}>
            <Users size={16} />
            <strong className="grow">{t("admin.team")}</strong>
            <Link href="/settings?tab=members" className="link small">
              {t("nav.settings")}
            </Link>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <div className="row gap8">
              <Chip tone="lime">{t("role.super_admin")}</Chip>
              <span className="muted small">{roleCounts.super_admin}</span>
            </div>
            <div className="row gap8">
              <Chip tone="blue">{t("role.manager")}</Chip>
              <span className="muted small">{roleCounts.manager}</span>
            </div>
            <div className="row gap8">
              <Chip tone="gray">{t("role.employee")}</Chip>
              <span className="muted small">{roleCounts.employee}</span>
            </div>
            {roleCounts.pending > 0 && (
              <div className="muted tiny" style={{ marginTop: 4 }}>
                {t("admin.pending_members", { n: roleCounts.pending })}
              </div>
            )}
          </div>
          <div className="stack" style={{ gap: 8, marginTop: 14 }}>
            {members?.items.slice(0, 6).map((m) => (
              <div key={m.id} className="row gap8">
                <Avatar name={m.display_name} size={28} owner={m.role === "super_admin"} />
                <div className="grow">
                  <div className="small strong">{m.display_name}</div>
                  <div className="muted tiny">{t(`role.${m.role}`)}</div>
                </div>
                <Chip tone={m.state === "active" ? "green" : m.state === "pending" ? "amber" : "gray"}>{t(`member.state.${m.state}`)}</Chip>
              </div>
            ))}
          </div>
          {isOwner && (
            <p className="muted tiny" style={{ marginTop: 12 }}>
              {t("admin.super_hint")}
            </p>
          )}
        </section>

        <section className="card">
          <div className="row gap8" style={{ marginBottom: 12 }}>
            <FolderKanban size={16} />
            <strong className="grow">{t("admin.projects")}</strong>
            <Link href="/projects" className="link small">
              {t("common.view_all")}
            </Link>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {projects?.items.slice(0, 5).map((p) => (
              <Link key={p.id} href={`/projects/${p.id}`} className="row gap8" style={{ textDecoration: "none", color: "inherit" }}>
                <div className="grow">
                  <div className="small strong">{p.name}</div>
                  <div className="muted tiny" style={{ marginBottom: 4 }}>
                    {t(`projects.status.${p.completed_at ? "completed" : p.status}`)}
                  </div>
                  <TaskProgress done={p.task_approved} total={p.task_total} counts={p.stage_counts} compact />
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {!!today?.needs_attention?.length && (
        <section className="card">
          <strong>{t("today.needs_attention")}</strong>
          <div className="stack" style={{ gap: 6, marginTop: 10 }}>
            {today.needs_attention.slice(0, 8).map((task: any) => (
              <button key={task.id} type="button" className="row gap8" style={{ textAlign: "start" }} onClick={() => openTask(router, task.key)}>
                <span className="mono muted tiny">{task.key}</span>
                <span className="grow ellipsis small">{task.title}</span>
                {task.overdue && <Chip tone="red">{t("task.overdue")}</Chip>}
                {task.has_blocker && <Chip tone="amber">{t("task.blocked")}</Chip>}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

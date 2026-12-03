"use client";
// Super Admin workspace overview (stats, team, projects), shown under Settings > Admin settings > Overview (Super Admin only).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderKanban, Users } from "lucide-react";
import { useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { settingsHref } from "@/lib/client/settings-nav";
import { useSession } from "@/components/providers";
import { openTask } from "@/components/task-panel";
import { Avatar, Chip, ErrorState, Spinner, TaskProgress } from "@/components/ui";

export function AdminOverview() {
  const { t } = useT();
  const { isOwner } = useSession();
  const router = useRouter();
  const membersHref = settingsHref("admin", "members");

  const { data: today, error: todayErr, loading: todayLoading, refresh: refreshToday } = useApi<{
    counts: Record<string, number>;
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
    <div className="stack" style={{ gap: 20 }}>
      <div className="muted small">{t("stg.overview_hint")}</div>

      <div className="stat-row">
        <Link href="/tasks" className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("stage.todo")}</div>
          <div className="stat-n">{dash?.tasks.todo ?? today?.counts.todo ?? 0}</div>
        </Link>
        <Link href="/tasks" className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("stage.in_progress")}</div>
          <div className="stat-n">{dash?.tasks.in_progress ?? today?.counts.in_progress ?? 0}</div>
        </Link>
        <Link href="/tasks" className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("stage.completed")}</div>
          <div className="stat-n">{dash?.tasks.completed ?? today?.counts.completed ?? 0}</div>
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
        <Link href={membersHref} className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="muted small">{t("admin.members")}</div>
          <div className="stat-n">{members?.items.length ?? 0}</div>
        </Link>
      </div>

      <div className="board-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <section className="card">
          <div className="row gap8" style={{ marginBottom: 12 }}>
            <Users size={16} />
            <strong className="grow">{t("admin.team")}</strong>
            <Link href={membersHref} className="link small">
              {t("settings.tab.members")}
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

"use client";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useSession } from "@/components/providers";
import { TaskViews } from "@/components/task-views";

/**
 * Tasks nav: lists everything the role can see (admin = workspace; employee = mine).
 * Notion-style composable filters AND Status / Assignee / Relationship together.
 */
export default function TasksPage() {
  const { t } = useT();
  const { isAdmin } = useSession();
  useCrumbs([{ label: t("tasks.title") }]);

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>{t("tasks.title")}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {t(isAdmin ? "tasks.subtitle_admin" : "tasks.subtitle")}
        </p>
      </div>
      <TaskViews
        query="limit=200&sort=updated"
        defaultView="list"
        listGroupBy="stage"
        groupModes={["stage", "assignee", "project", "sprint"]}
        notionToolbar
        showInvolvementFilter
        filterFields={["status", "assignee", "relationship", "project", "sprint"]}
        emptyTitle={t("tasks.empty_title")}
        emptyHint={t(isAdmin ? "tasks.empty_hint_admin" : "tasks.empty_hint")}
      />
    </div>
  );
}

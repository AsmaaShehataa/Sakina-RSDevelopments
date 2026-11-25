"use client";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useSession } from "@/components/providers";
import { TaskViews } from "@/components/task-views";

/**
 * Tasks nav: Super Admin sees all workspace tasks; employees/managers see only
 * tasks assigned to them (primary or multi-assignee).
 */
export default function TasksPage() {
  const { t } = useT();
  const { isAdmin } = useSession();
  useCrumbs([{ label: t("tasks.title") }]);

  const query = isAdmin ? "limit=200&sort=updated" : "scope=assigned&limit=200&sort=updated";

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>{t("tasks.title")}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {t(isAdmin ? "tasks.subtitle_admin" : "tasks.subtitle")}
        </p>
      </div>
      <TaskViews
        key={query}
        query={query}
        defaultView="list"
        listGroupBy="stage"
        groupModes={["stage", "assignee", "project", "sprint"]}
        notionToolbar
        emptyTitle={t("tasks.empty_title")}
        emptyHint={t(isAdmin ? "tasks.empty_hint_admin" : "tasks.empty_hint")}
      />
    </div>
  );
}

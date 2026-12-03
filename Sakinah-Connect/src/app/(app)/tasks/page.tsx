"use client";
import { useState } from "react";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useSession } from "@/components/providers";
import { TaskViews } from "@/components/task-views";
import { NewTaskModal } from "@/components/forms";

/**
 * Tasks nav: lists everything the role can see (admin = workspace; employee = mine).
 * Notion-style composable filters AND Status / Assignee / Relationship together.
 */
export default function TasksPage() {
  const { t } = useT();
  const { isAdmin } = useSession();
  useCrumbs([{ label: t("tasks.title") }]);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [listKey, setListKey] = useState(0);

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>{t("tasks.title")}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {t(isAdmin ? "tasks.subtitle_admin" : "tasks.subtitle")}
        </p>
      </div>
      <TaskViews
        key={listKey}
        query="limit=200&sort=updated"
        defaultView="list"
        listGroupBy="stage"
        groupModes={["stage", "assignee", "project", "sprint"]}
        notionToolbar
        showInvolvementFilter
        filterFields={["status", "assignee", "relationship", "project", "sprint"]}
        emptyTitle={t("tasks.empty_title")}
        emptyHint={t(isAdmin ? "tasks.empty_hint_admin" : "tasks.empty_hint")}
        canQuickCreate
        onQuickCreate={async (title) => {
          setQuickTitle(title);
          setNewTaskOpen(true);
        }}
      />
      <NewTaskModal
        open={newTaskOpen}
        onClose={() => {
          setNewTaskOpen(false);
          setQuickTitle("");
        }}
        initialTitle={quickTitle}
        onCreated={() => setListKey((k) => k + 1)}
      />
    </div>
  );
}

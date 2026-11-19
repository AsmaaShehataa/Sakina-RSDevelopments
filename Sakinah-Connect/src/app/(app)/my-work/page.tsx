"use client";
import { useState } from "react";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { TaskViews } from "@/components/task-views";
import { Tabs } from "@/components/ui";

type Tab = "assigned" | "assigned_by" | "action" | "all";

export default function MyWorkPage() {
  const { t } = useT();
  useCrumbs([{ label: t("my_work.title") }]);
  const [tab, setTab] = useState<Tab>("assigned");

  const query =
    tab === "assigned"
      ? "scope=assigned&limit=200&sort=priority"
      : tab === "assigned_by"
        ? "scope=assigned_by&limit=200&sort=updated"
        : tab === "action"
          ? "scope=action&limit=200&sort=priority"
          : "scope=mine&limit=200&sort=updated";

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>{t("my_work.title")}</h1>
      </div>
      <Tabs
        label={t("my_work.title")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "assigned", label: t("my_work.assigned") },
          { id: "assigned_by", label: t("my_work.assigned_by") },
          { id: "action", label: t("my_work.action") },
          { id: "all", label: t("my_work.all") },
        ]}
      />
      <TaskViews key={tab} query={query} defaultView="list" listGroupBy={tab === "action" ? "none" : "stage"} />
    </div>
  );
}

"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { TaskViews } from "@/components/task-views";
import { Tabs } from "@/components/ui";

type Tab = "ready" | "in_review" | "history";

export default function ReviewsPage() {
  const { t } = useT();
  const sp = useSearchParams();
  const initial = (sp.get("tab") as Tab | null) ?? "ready";
  useCrumbs([{ label: t("reviews.title") }]);
  const [tab, setTab] = useState<Tab>(initial === "in_review" || initial === "history" ? initial : "ready");

  const query =
    tab === "ready"
      ? "stage=ready_for_review&limit=200&sort=updated"
      : tab === "in_review"
        ? "stage=in_review&limit=200&sort=updated"
        : "scope=history&limit=200&sort=updated";

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>{t("reviews.title")}</h1>
      </div>
      <Tabs
        label={t("reviews.title")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "ready", label: t("reviews.ready") },
          { id: "in_review", label: t("reviews.in_review") },
          { id: "history", label: t("reviews.history") },
        ]}
      />
      <TaskViews
        key={tab}
        query={query}
        defaultView="list"
        listGroupBy="none"
        emptyTitle={t(`reviews.empty_${tab}_title`)}
        emptyHint={t(`reviews.empty_${tab}`)}
      />
    </div>
  );
}

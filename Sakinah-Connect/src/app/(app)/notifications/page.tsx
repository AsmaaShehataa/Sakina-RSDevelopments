"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { post, useApi, invalidateAll } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { fmtTime } from "@/lib/shared/format";
import { notificationHref, notificationKindKey, notificationTitle, type NotifItem } from "@/lib/client/notifications";
import { useCrumbs } from "@/components/shell";
import { useSession, useToast } from "@/components/providers";
import { Empty, ErrorState, Spinner, Tabs } from "@/components/ui";

type Filter = "all" | "unread";

export default function NotificationsPage() {
  const { t, lang } = useT();
  const { session, refresh } = useSession();
  const { error, toast } = useToast();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const { data, loading, error: loadErr, refresh: reload } = useApi<{ items: NotifItem[]; unread: number }>("/notifications", {
    poll: 10_000,
  });

  useCrumbs([{ label: t("notifications.title") }]);

  const items = useMemo(() => {
    const all = data?.items ?? [];
    if (filter === "unread") return all.filter((n) => !n.seen_at);
    return all;
  }, [data?.items, filter]);

  const tz = session?.workspace.timezone ?? "Africa/Cairo";

  const markSeen = async (ids?: string[]) => {
    try {
      await post("/notifications/seen", ids?.length ? { ids } : {});
      reload();
      refresh();
      invalidateAll();
    } catch (e) {
      error(e);
    }
  };

  const dismiss = async (ids?: string[]) => {
    try {
      await post("/notifications/dismiss", ids?.length ? { ids } : {});
      toast(t("notifications.dismiss_all"), "success");
      reload();
      refresh();
      invalidateAll();
    } catch (e) {
      error(e);
    }
  };

  const openItem = async (n: NotifItem) => {
    if (!n.seen_at) await markSeen([n.id]);
    router.push(notificationHref(n));
  };

  return (
    <div className="page stack notifications-page">
      <div className="row gap8" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0 }}>{t("notifications.title")}</h1>
          {!!data?.unread && <div className="muted small">{t("notifications.unread_badge", { n: data.unread })}</div>}
        </div>
        <div className="row gap8">
          {!!data?.unread && (
            <button type="button" className="btn" onClick={() => markSeen()}>
              {t("notifications.mark_all_read")}
            </button>
          )}
          {!!data?.items.length && (
            <button type="button" className="btn" onClick={() => dismiss()}>
              {t("notifications.dismiss_all")}
            </button>
          )}
        </div>
      </div>

      <Tabs
        label={t("notifications.title")}
        value={filter}
        onChange={setFilter}
        tabs={[
          { id: "all", label: t("notifications.filter_all") },
          { id: "unread", label: t("notifications.filter_unread") },
        ]}
      />

      {loadErr && <ErrorState message={loadErr.message} onRetry={reload} />}
      {loading && !data && (
        <div className="center-fill">
          <Spinner size={20} />
        </div>
      )}
      {!loading && !items.length && <Empty icon={<Bell size={20} />} title={t("notifications.empty")} />}

      <div className="notif-list">
        {items.map((n) => (
          <div key={n.id} className={`notif-row${n.seen_at ? "" : " unseen"}`}>
            <button type="button" className="notif-main" onClick={() => openItem(n)}>
              <div className="row gap8" style={{ flexWrap: "wrap", alignItems: "center" }}>
                <span className="chip gray">{t(`notifications.kind.${notificationKindKey(n.kind)}`)}</span>
                {!n.seen_at && <span className="chip lime">{t("notifications.filter_unread")}</span>}
                {n.project_name && <span className="muted tiny ellipsis">{n.project_name}</span>}
                {n.sprint_name && <span className="muted tiny ellipsis">{n.sprint_name}</span>}
              </div>
              <div className="notif-title">{notificationTitle(n, t)}</div>
              <div className="muted tiny">
                {[n.actor_name, fmtTime(n.created_at, lang, tz)].filter(Boolean).join(" · ")}
              </div>
            </button>
            <div className="notif-actions">
              {!n.seen_at && (
                <button type="button" className="link small" onClick={() => markSeen([n.id])}>
                  {t("notifications.mark_read")}
                </button>
              )}
              <button type="button" className="link small" onClick={() => dismiss([n.id])}>
                {t("notifications.dismiss")}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

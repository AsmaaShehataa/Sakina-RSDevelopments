/** Client helpers for notification deep-links and kind grouping. */

export type NotifItem = {
  id: string;
  kind: string;
  title: string;
  created_at: string;
  seen_at?: string | null;
  actor_id?: string | null;
  actor_name?: string | null;
  task_id?: string | null;
  task_key?: string | null;
  comment_id?: string | null;
  project_id?: string | null;
  project_name?: string | null;
  sprint_id?: string | null;
  sprint_name?: string | null;
  event_id?: string | null;
  payload?: Record<string, unknown> | null;
};

export function notificationHref(n: NotifItem): string {
  if (n.task_key) {
    const q = new URLSearchParams();
    q.set("task", n.task_key);
    if (n.comment_id) q.set("comment", n.comment_id);
    if (n.kind === "event_changed" || n.kind === "event_reminder") q.set("tab", "meetings");
    return `/tasks/${encodeURIComponent(n.task_key)}?${q.toString()}`;
  }
  if (n.project_id && (n.kind === "event_changed" || n.kind === "event_reminder" || n.kind === "project_assignment" || n.kind.startsWith("project_request"))) {
    return `/projects/${n.project_id}`;
  }
  if (n.sprint_id && (n.kind === "sprint_assignment" || n.kind === "sprint_closed" || n.kind === "rollover")) {
    return `/sprints/${n.sprint_id}`;
  }
  if (n.project_id) return `/projects/${n.project_id}`;
  if (n.kind === "project_request" || n.kind === "project_request_decision") return n.sprint_id ? `/sprints/${n.sprint_id}` : "/sprints";
  const channelId = typeof n.payload?.channel_id === "string" ? n.payload.channel_id : "";
  if (channelId) {
    const q = new URLSearchParams();
    q.set("c", channelId);
    if (typeof n.payload?.message_id === "string") q.set("m", n.payload.message_id);
    if (typeof n.payload?.parent_id === "string" && n.payload.parent_id) q.set("thread", n.payload.parent_id);
    return `/team-space/channels?${q.toString()}`;
  }
  return "/notifications";
}

/** Map notification kind → i18n key under notifications.kind.* */
export function notificationKindKey(kind: string): string {
  const map: Record<string, string> = {
    assigned: "assigned",
    comment: "comment",
    mention: "mention",
    channel_mention: "mention",
    channel_post: "post",
    blocker_resolved: "blocker",
    project_request: "project_request",
    project_request_decision: "project_request",
    sprint_assignment: "sprint",
    sprint_closed: "sprint",
    project_assignment: "project",
    rollover: "rollover",
    event_reminder: "meeting",
    event_changed: "meeting",
    password_reset_request: "access",
  };
  return map[kind] ?? "other";
}

/** Localised title for channel post / mention notifications; other kinds keep the stored title. */
export function notificationTitle(n: NotifItem, t: (key: string, vars?: Record<string, string | number>) => string): string {
  const author = (typeof n.payload?.author_name === "string" && n.payload.author_name) || n.actor_name || "";
  const channel = typeof n.payload?.channel_name === "string" ? n.payload.channel_name : "";
  if (n.kind === "channel_post" && author && channel) return t("ch.notif.posted", { author, channel });
  if (n.kind === "channel_mention" && author && channel) return t("ch.notif.mentioned", { author, channel });
  return n.title;
}

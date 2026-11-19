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
  if (n.kind === "project_request" || n.kind === "project_request_decision") return "/admin";
  return "/notifications";
}

/** Map notification kind → i18n key under notifications.kind.* */
export function notificationKindKey(kind: string): string {
  const map: Record<string, string> = {
    assigned: "assigned",
    ready_for_review: "review",
    needs_changes: "review",
    successfully_done: "review",
    approved: "review",
    review_invalidated: "review",
    comment: "comment",
    mention: "mention",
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

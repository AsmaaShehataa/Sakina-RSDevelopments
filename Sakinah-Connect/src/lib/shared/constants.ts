// Shared (server + client) domain constants. Nothing here touches the database.

/** Task statuses: exactly three. (The old review workflow was removed in migration 023.) */
export const STAGES = ["todo", "in_progress", "completed"] as const;
export type Stage = (typeof STAGES)[number];

export const SPRINT_STATUSES = ["planning", "current", "closed"] as const;
export type SprintStatus = (typeof SPRINT_STATUSES)[number];

export const DEFAULT_SPRINT_DAYS = 14;

export const STAGE_LABELS: Record<Stage, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  completed: "Completed",
};

/** Board columns (same as STAGES). */
export const BOARD_STAGES = STAGES;

/**
 * Status changes are free between the three statuses (To Do ⇄ In Progress ⇄ Completed).
 * Who may make them is decided on the server: the assignee / collaborators / project members, or an administrator.
 */
export function isStage(v: unknown): v is Stage {
  return typeof v === "string" && (STAGES as readonly string[]).includes(v);
}

/** Numeric priorities: 5 High, 3 Medium, 1 Low */
export const PRIORITIES = [5, 3, 1] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = {
  5: "High",
  3: "Medium",
  1: "Low",
};
export const PRIORITY_TONES: Record<Priority, "red" | "amber" | "green"> = {
  5: "red",
  3: "amber",
  1: "green",
};

export const CLASSIFICATIONS = ["task", "bug", "improvement", "setup", "documentation"] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

/** My Space personal composer types (ClickUp-style subset). */
export const PERSONAL_ITEM_TYPES = ["task", "bug", "meeting_note"] as const;
export type PersonalItemType = (typeof PERSONAL_ITEM_TYPES)[number];
/** Legacy built-in type keys (still accepted / translated when stored). Type is free text. */
export const PROJECT_TYPES = ["internal_software", "automation"] as const;
export type ProjectType = string;
export const PROJECT_TYPE_MAX = 80;
/** Max serialized Excalidraw scene JSON size (~2.5 MiB). */
export const WHITEBOARD_SCENE_MAX_BYTES = 2_500_000;
export const WHITEBOARD_NAME_MAX = 80;
export const WHITEBOARD_MAX_PER_TASK = 40;
export const WHITEBOARD_MAX_PER_WORKSPACE = 200;
export const PROJECT_STATUSES = ["planned", "active", "paused"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const SUBTASK_STATUSES = ["incomplete", "done"] as const;
export type SubtaskStatus = (typeof SUBTASK_STATUSES)[number];

export const CHECK_STATUSES = ["not_run", "passed", "failed", "not_applicable"] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];
export const ENVIRONMENTS = ["local", "test", "production"] as const;

/** Workspace account roles. Scoped authority also lives in membership tables. */
export const ROLES = ["super_admin", "manager", "employee"] as const;
export type Role = (typeof ROLES)[number];
/** @deprecated Prefer ROLES — manager is assignable again. */
export const LEGACY_ROLES = ["manager"] as const;

export const MEMBER_STATES = ["pending", "active", "inactive"] as const;
export type MemberState = (typeof MEMBER_STATES)[number];

export const PROJECT_MEMBER_ROLES = ["owner", "member"] as const;
export type ProjectMemberRole = (typeof PROJECT_MEMBER_ROLES)[number];

export const PROJECT_REQUEST_STATUSES = ["pending", "changes_requested", "approved", "rejected"] as const;
export type ProjectRequestStatus = (typeof PROJECT_REQUEST_STATUSES)[number];

export const EVENT_TYPES = ["meeting", "visit", "interview"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const LINK_KINDS = ["review", "repository", "workflow", "other"] as const;
export const LANGUAGES = ["en", "ar"] as const;
export type Language = (typeof LANGUAGES)[number];
export const TASK_VIEWS = ["kanban", "board", "list", "calendar"] as const;
export type TaskView = (typeof TASK_VIEWS)[number];

export const LIMITS = {
  name: 160,
  title: 160,
  purpose: 500,
  condition: 2000,
  comment: 10000,
  context: 50000,
  description: 20000,
  shortField: 2000,
  reason: 1000,
  maxUploadBytes: 25 * 1024 * 1024,
  pageSize: 50,
  passwordMin: 10,
  passwordMax: 200,
} as const;

export const ALLOWED_UPLOADS: Record<string, string[]> = {
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/gif": ["gif"],
  "image/webp": ["webp"],
  "application/pdf": ["pdf"],
  "application/msword": ["doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.ms-excel": ["xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.ms-powerpoint": ["ppt"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["pptx"],
  "text/csv": ["csv"],
  "text/plain": ["txt", "log"],
  "text/markdown": ["md", "markdown"],
  "application/json": ["json"],
  "application/zip": ["zip"],
  "application/x-zip-compressed": ["zip"],
  "audio/mpeg": ["mp3"],
  "audio/wav": ["wav"],
  "audio/x-wav": ["wav"],
  "video/mp4": ["mp4"],
  "video/webm": ["webm"],
};

export const PREVIEWABLE_PREFIXES = ["image/", "audio/", "video/"];
export const PREVIEWABLE_MIMES = ["application/pdf"];
export function isPreviewable(mime: string) {
  return PREVIEWABLE_MIMES.includes(mime) || PREVIEWABLE_PREFIXES.some((p) => mime.startsWith(p));
}

export const NOTIFICATION_KINDS = [
  "assigned",
  "completed",
  "comment",
  "mention",
  "blocker_resolved",
  "project_request",
  "project_request_decision",
  "sprint_assignment",
  "sprint_closed",
  "project_assignment",
  "rollover",
  "event_reminder",
  "event_changed",
  "password_reset_request",
  "channel_post",
  "channel_mention",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

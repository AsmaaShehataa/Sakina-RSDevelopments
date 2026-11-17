// Shared (server + client) domain constants. Nothing here touches the database.

export const STAGES = [
  "todo",
  "in_progress",
  "ready_for_review",
  "in_review",
  "needs_changes",
  "approved",
] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  ready_for_review: "Ready for Review",
  in_review: "In Review",
  needs_changes: "Needs Changes",
  approved: "Approved",
};

/** Destinations only Super Admin / Manager may choose (final review). */
export const OWNER_ONLY_STAGES: readonly Stage[] = ["in_review", "needs_changes", "approved"];
/** @deprecated alias — prefer OWNER_ONLY_STAGES */
export const REVIEW_ONLY_STAGES = OWNER_ONLY_STAGES;
/** Stages in which work is "under or past review": material edits reopen it. */
export const REVIEWED_STAGES: readonly Stage[] = ["ready_for_review", "in_review", "approved"];

export type TransitionRule = { ownerOnly: boolean };

/**
 * The single source of truth for permitted Stage moves. The side-page selector,
 * the List dropdown and Kanban drag all go through the same server service which
 * reads this table.
 */
export const TRANSITIONS: Partial<Record<Stage, Partial<Record<Stage, TransitionRule>>>> = {
  todo: { in_progress: { ownerOnly: false } },
  in_progress: {
    todo: { ownerOnly: false },
    ready_for_review: { ownerOnly: false },
  },
  ready_for_review: {
    in_progress: { ownerOnly: false },
    in_review: { ownerOnly: true },
    approved: { ownerOnly: true },
    needs_changes: { ownerOnly: true },
  },
  in_review: {
    in_progress: { ownerOnly: false },
    approved: { ownerOnly: true },
    needs_changes: { ownerOnly: true },
  },
  needs_changes: { in_progress: { ownerOnly: false } },
  approved: { needs_changes: { ownerOnly: true } },
};

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const CLASSIFICATIONS = ["task", "bug", "improvement", "setup", "documentation"] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];
export const PROJECT_TYPES = ["internal_software", "automation"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];
export const PROJECT_STATUSES = ["planned", "active", "paused"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export const SUBTASK_STATUSES = ["todo", "in_progress", "done"] as const;
export type SubtaskStatus = (typeof SUBTASK_STATUSES)[number];
export const CHECK_STATUSES = ["not_run", "passed", "failed", "not_applicable"] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];
export const ENVIRONMENTS = ["local", "test", "production"] as const;
export const ROLES = ["super_admin", "manager", "employee"] as const;
export type Role = (typeof ROLES)[number];
export const MEMBER_STATES = ["pending", "active", "inactive"] as const;
export type MemberState = (typeof MEMBER_STATES)[number];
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

/** Allowed attachment types. SVG/HTML are deliberately excluded (script-capable). */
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
  "ready_for_review",
  "needs_changes",
  "approved",
  "review_invalidated",
  "comment",
  "mention",
  "blocker_resolved",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

import { z } from "zod";
import {
  CHECK_STATUSES,
  CLASSIFICATIONS,
  ENVIRONMENTS,
  LANGUAGES,
  LIMITS,
  LINK_KINDS,
  PRIORITIES,
  PROJECT_STATUSES,
  PROJECT_TYPE_MAX,
  PROJECT_REQUEST_STATUSES,
  WHITEBOARD_SCENE_MAX_BYTES,
  WHITEBOARD_NAME_MAX,
  ROLES,
  SPRINT_STATUSES,
  STAGES,
  SUBTASK_STATUSES,
  EVENT_TYPES,
} from "./constants";
import { WHITEBOARD_TEMPLATE_KEYS } from "./whiteboard-templates";

export const prioritySchema = z.union([z.literal(1), z.literal(3), z.literal(5)]);

// Remove control characters (keep \n and \t), normalise newlines, trim.
function clean(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

/** True when the text contains nothing but (possibly empty) markup, e.g. "<p></p>". */
export function isEmptyMarkup(s: string): boolean {
  const stripped = s.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim();
  return stripped.length === 0 && /<[^>]*>/.test(s);
}

export const requiredText = (max: number, label = "Value") =>
  z
    .string({ message: `${label} is required` })
    .transform(clean)
    .pipe(
      z
        .string()
        .min(1, `${label} is required`)
        .max(max, `${label} must be ${max} characters or fewer`)
        .refine((v) => !isEmptyMarkup(v), `${label} cannot be empty markup`),
    );

export const optionalText = (max: number, label = "Value") =>
  z
    .string()
    .transform(clean)
    .pipe(
      z
        .string()
        .max(max, `${label} must be ${max} characters or fewer`)
        .refine((v) => !isEmptyMarkup(v), `${label} cannot be empty markup`),
    );

export const uuid = z.string().uuid("Invalid identifier");
export const nullableUuid = z.string().uuid("Invalid identifier").nullable();
export const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
  .refine((v) => {
    const d = new Date(v + "T00:00:00Z");
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Use a valid date");
export const nullableDate = dateOnly.nullable();

export const httpUrl = z
  .string()
  .transform(clean)
  .pipe(
    z
      .string()
      .max(2000, "URL is too long")
      .refine((v) => {
        try {
          const u = new URL(v);
          return u.protocol === "http:" || u.protocol === "https:";
        } catch {
          return false;
        }
      }, "Enter a valid http(s) URL"),
  );

const expectedVersion = z.number().int().min(1);

// ------------------------------------------------------------------ auth / members
export const emailSchema = z
  .string()
  .transform((s) => s.trim().toLowerCase())
  .pipe(z.string().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address"));

export const passwordSchema = z
  .string()
  .min(LIMITS.passwordMin, `Password must be at least ${LIMITS.passwordMin} characters`)
  .max(LIMITS.passwordMax);

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(LIMITS.passwordMax) }).strict();
export const forgotPasswordSchema = z.object({ email: emailSchema }).strict();
export const setPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string().optional() })
  .strict();
export const activateSchema = z
  .object({ email: emailSchema, password: passwordSchema })
  .strict();
export const changePasswordSchema = z
  .object({ current_password: z.string().min(1), password: passwordSchema })
  .strict();

export const memberCreateSchema = z
  .object({
    display_name: requiredText(LIMITS.name, "Name"),
    email: emailSchema.nullable().optional(),
    role: z.enum(["employee", "manager", "super_admin"]).optional(),
  })
  .strict();
export const memberUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    display_name: requiredText(LIMITS.name, "Name").optional(),
    email: emailSchema.nullable().optional(),
    state: z.enum(["active", "inactive", "pending"]).optional(),
    role: z.enum(["employee", "manager", "super_admin"]).optional(),
  })
  .strict();

export const preferencesSchema = z
  .object({
    language: z.enum(LANGUAGES).optional(),
    preferred_view: z.enum(["kanban", "board", "list", "calendar"]).optional(),
    planner_provider: z.enum(["google", "outlook", "sakinah"]).nullable().optional(),
    notifications: z
      .object({
        assigned: z.boolean().optional(),
        review: z.boolean().optional(),
        comments: z.boolean().optional(),
        blockers: z.boolean().optional(),
        events: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const workspaceUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    name: requiredText(LIMITS.name, "Workspace name").optional(),
    company_name: requiredText(LIMITS.name, "Company name").optional(),
    primary_language: z.enum(LANGUAGES).optional(),
    secondary_language: z.enum(LANGUAGES).nullable().optional(),
    timezone: z.string().max(64).optional(),
    date_format: z.enum(["dd/mm/yyyy"]).optional(),
    time_format: z.enum(["12-hour", "24-hour"]).optional(),
  })
  .strict();

// ------------------------------------------------------------------ hierarchy
const linkItem = z
  .object({ label: requiredText(LIMITS.name, "Label"), url: httpUrl, kind: z.enum(LINK_KINDS).optional() })
  .strict();

export const projectCreateSchema = z
  .object({
    name: requiredText(LIMITS.name, "Project name"),
    sprint_id: uuid,
    department_id: uuid,
    /** Extra sprint departments that collaborate (excluding the owning department). */
    collaborating_department_ids: z.array(uuid).max(50).optional(),
    key_prefix: z
      .string()
      .transform((s) => s.trim().toUpperCase())
      .pipe(z.string().regex(/^[A-Z][A-Z0-9]{1,5}$/, "Use 2-6 letters or digits for the task key prefix"))
      .optional(),
    type: requiredText(PROJECT_TYPE_MAX, "Type"),
    purpose: requiredText(LIMITS.purpose, "Purpose"),
    description: optionalText(LIMITS.description).optional(),
    objectives: optionalText(LIMITS.purpose).optional(),
    assignee_id: nullableUuid.optional(),
    target_date: nullableDate.optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    context: optionalText(LIMITS.context, "Context").optional(),
    context_links: z.array(linkItem).max(30).optional(),
    owner_ids: z.array(uuid).max(20).optional(),
    /** Per-person role assignments from owning or collaborating departments. */
    assignments: z
      .array(z.object({ member_id: uuid, role: z.enum(["owner", "member"]) }).strict())
      .min(1)
      .max(200)
      .optional(),
    approve_direct: z.boolean().optional(),
  })
  .strict();

export const projectUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    name: requiredText(LIMITS.name, "Project name").optional(),
    type: requiredText(PROJECT_TYPE_MAX, "Type").optional(),
    purpose: requiredText(LIMITS.purpose, "Purpose").optional(),
    assignee_id: nullableUuid.optional(),
    target_date: nullableDate.optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    department_id: uuid.optional(),
    collaborating_department_ids: z.array(uuid).max(50).optional(),
    assignments: z
      .array(z.object({ member_id: uuid, role: z.enum(["owner", "member"]) }).strict())
      .min(1)
      .max(200)
      .optional(),
    context: optionalText(LIMITS.context, "Context").optional(),
    context_links: z.array(linkItem).max(30).optional(),
    current_milestone_id: nullableUuid.optional(),
  })
  .strict();

export const milestoneCreateSchema = z
  .object({
    project_id: uuid,
    title: requiredText(LIMITS.title, "Milestone title"),
    outcome: requiredText(LIMITS.purpose, "Outcome"),
    target_date: nullableDate.optional(),
  })
  .strict();
export const milestoneUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    title: requiredText(LIMITS.title, "Milestone title").optional(),
    outcome: requiredText(LIMITS.purpose, "Outcome").optional(),
    target_date: nullableDate.optional(),
  })
  .strict();

const taskDetails = z
  .object({
    module: optionalText(LIMITS.shortField).optional(),
    existing_behavior: optionalText(LIMITS.shortField).optional(),
    expected_behavior: optionalText(LIMITS.shortField).optional(),
    intended_users: optionalText(LIMITS.shortField).optional(),
    permissions: optionalText(LIMITS.shortField).optional(),
    access_instructions: optionalText(LIMITS.shortField).optional(),
    trigger: optionalText(LIMITS.shortField).optional(),
    inputs: optionalText(LIMITS.shortField).optional(),
    systems: optionalText(LIMITS.shortField).optional(),
    outputs: optionalText(LIMITS.shortField).optional(),
    workflow_reference: optionalText(LIMITS.shortField).optional(),
    duplicate_handling: optionalText(LIMITS.shortField).optional(),
    failure_handling: optionalText(LIMITS.shortField).optional(),
    operating_owner: optionalText(LIMITS.shortField).optional(),
  })
  .strict();

export const taskCreateSchema = z
  .object({
    /** Project-backed create (existing flow). Omit with sprint_id for a standalone sprint task. */
    project_id: uuid.optional(),
    milestone_id: uuid.optional(),
    /** Required when creating a standalone task (no project). */
    sprint_id: uuid.optional(),
    title: requiredText(LIMITS.title, "Task title"),
    description: optionalText(LIMITS.description, "Description").optional(),
    expected_result: optionalText(LIMITS.condition, "Expected result").optional(),
    classification: z.enum(CLASSIFICATIONS).nullable().optional(),
    assignee_id: nullableUuid.optional(),
    /** Helpers on the task — cannot change status (only the assignee can). */
    collaborator_ids: z.array(uuid).max(40).optional(),
    priority: prioritySchema.optional(),
    due_date: nullableDate.optional(),
    planned_start_on: nullableDate.optional(),
    estimate_minutes: z.number().int().min(0).max(100_000).nullable().optional(),
    parent_task_id: nullableUuid.optional(),
    use_expected_as_check: z.boolean().optional(),
    conditions: z.array(requiredText(LIMITS.condition, "Acceptance condition")).max(30).optional(),
    subtasks: z
      .array(z.object({ title: requiredText(LIMITS.title, "Subtask title"), assignee_id: nullableUuid.optional() }).strict())
      .max(60)
      .optional(),
    links: z.array(linkItem).max(20).optional(),
    details: taskDetails.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const hasProject = !!v.project_id;
    const hasSprint = !!v.sprint_id;
    if (!hasProject && !hasSprint) {
      ctx.addIssue({ code: "custom", message: "Choose a project or a sprint.", path: ["project_id"] });
    }
    // Milestone is optional when project is set — server picks the first open milestone or creates "General".
    if (!hasProject && v.milestone_id) {
      ctx.addIssue({ code: "custom", message: "Milestone requires a project.", path: ["milestone_id"] });
    }
    if (v.collaborator_ids && v.assignee_id && v.collaborator_ids.includes(v.assignee_id)) {
      ctx.addIssue({
        code: "custom",
        message: "The assignee cannot also be listed as a collaborator.",
        path: ["collaborator_ids"],
      });
    }
  });

export const taskUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    confirm_reopen: z.boolean().optional(),
    title: requiredText(LIMITS.title, "Task title").optional(),
    description: optionalText(LIMITS.description, "Description").optional(),
    expected_result: optionalText(LIMITS.condition, "Expected result").optional(),
    classification: z.enum(CLASSIFICATIONS).nullable().optional(),
    assignee_id: nullableUuid.optional(),
    collaborator_ids: z.array(uuid).max(40).optional(),
    priority: prioritySchema.optional(),
    due_date: nullableDate.optional(),
    planned_start_on: nullableDate.optional(),
    estimate_minutes: z.number().int().min(0).max(100_000).nullable().optional(),
    parent_task_id: nullableUuid.optional(),
    details: taskDetails.optional(),
    /** TipTap JSON document for the Notes tab. */
    notes_doc: z
      .object({ type: z.literal("doc"), content: z.array(z.record(z.string(), z.unknown())).optional() })
      .passthrough()
      .refine((doc) => JSON.stringify(doc).length <= 200_000, "Notes document is too large.")
      .optional(),
    tested_build: z.string().transform(clean).pipe(z.string().max(200)).nullable().optional(),
    environment: z.enum(ENVIRONMENTS).nullable().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.collaborator_ids && v.assignee_id && v.collaborator_ids.includes(v.assignee_id)) {
      ctx.addIssue({
        code: "custom",
        message: "The assignee cannot also be listed as a collaborator.",
        path: ["collaborator_ids"],
      });
    }
  });

/** Attach a standalone sprint task to a project + milestone. */
export const taskAttachProjectSchema = z
  .object({
    expected_version: expectedVersion,
    project_id: uuid,
    milestone_id: uuid.optional(),
    confirm_reopen: z.boolean().optional(),
  })
  .strict();

export const taskMoveSchema = z
  .object({ expected_version: expectedVersion, milestone_id: uuid, confirm_reopen: z.boolean().optional() })
  .strict();

export const stageChangeSchema = z
  .object({
    to: z.enum(STAGES),
    expected_version: expectedVersion,
    expected_review_version: z.number().int().min(1).optional(),
    note: optionalText(LIMITS.comment).optional(),
  })
  .strict();

export const subtaskCreateSchema = z
  .object({
    title: requiredText(LIMITS.title, "Subtask title"),
    assignee_id: nullableUuid.optional(),
    status: z.enum(SUBTASK_STATUSES).optional(),
    confirm_reopen: z.boolean().optional(),
  })
  .strict();
export const subtaskUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    title: requiredText(LIMITS.title, "Subtask title").optional(),
    assignee_id: nullableUuid.optional(),
    status: z.enum(SUBTASK_STATUSES).optional(),
    confirm_reopen: z.boolean().optional(),
  })
  .strict();
export const reorderSchema = z.object({ ids: z.array(uuid).min(1).max(500) }).strict();

export const checkCreateSchema = z
  .object({
    condition: requiredText(LIMITS.condition, "Acceptance condition"),
    required: z.boolean().optional(),
    confirm_reopen: z.boolean().optional(),
  })
  .strict();
export const checkUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    condition: requiredText(LIMITS.condition, "Acceptance condition").optional(),
    required: z.boolean().optional(),
    confirm_reopen: z.boolean().optional(),
  })
  .strict();
export const checkResultSchema = z
  .object({
    expected_version: expectedVersion,
    status: z.enum(CHECK_STATUSES),
    na_reason: optionalText(LIMITS.reason).optional(),
    expected_result: optionalText(LIMITS.condition).optional(),
    actual_result: optionalText(LIMITS.condition).optional(),
    evidence_note: optionalText(LIMITS.condition).optional(),
    tested_build: z.string().transform(clean).pipe(z.string().max(200)).optional(),
    confirm_reopen: z.boolean().optional(),
  })
  .strict();

export const linkCreateSchema = linkItem.extend({ confirm_reopen: z.boolean().optional() }).strict();

/** Probe a verification URL already attached to the task (reachability only). */
export const probeLinkSchema = z
  .object({
    link_id: uuid.optional(),
    url: httpUrl.optional(),
  })
  .strict()
  .refine((d) => !!(d.link_id || d.url), { message: "Provide a link_id or url" });

export const blockerCreateSchema = z
  .object({
    reason: requiredText(LIMITS.reason, "Reason"),
    accountable_member_id: nullableUuid.optional(),
    confirm_reopen: z.boolean().optional(),
  })
  .strict();
export const blockerResolveSchema = z
  .object({ resolution_note: optionalText(LIMITS.reason).optional() })
  .strict();

export const commentCreateSchema = z
  .object({
    body: requiredText(LIMITS.comment, "Comment"),
    subtask_id: nullableUuid.optional(),
    parent_comment_id: nullableUuid.optional(),
    attachment_ids: z.array(uuid).max(20).optional(),
  })
  .strict();
export const commentUpdateSchema = z.object({ body: requiredText(LIMITS.comment, "Comment") }).strict();

export const decisionCreateSchema = z.object({ body: requiredText(LIMITS.shortField, "Decision") }).strict();

export const sprintCreateSchema = z
  .object({
    name: requiredText(LIMITS.name, "Sprint name"),
    /** @deprecated Prefer included_department_ids; kept for older clients/tests. */
    managing_department_id: uuid.optional(),
    included_department_ids: z.array(uuid).min(1).max(50).optional(),
    /** Members to add to the sprint. Defaults to everyone in the included departments. */
    member_ids: z.array(uuid).max(500).optional(),
    /** Sprint Admins chosen from the sprint member pool. */
    admin_ids: z.array(uuid).min(1).max(50).optional(),
    description: optionalText(LIMITS.description, "Description").optional(),
    starts_on: dateOnly,
    ends_on: dateOnly,
    planning_notes: optionalText(LIMITS.description, "Planning notes").optional(),
    /** @deprecated Alias of included_department_ids. */
    participating_department_ids: z.array(uuid).max(50).optional(),
    status: z.enum(["planning", "current", "closed"]).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.ends_on < v.starts_on) {
      ctx.addIssue({ code: "custom", message: "Due date cannot be earlier than start date", path: ["ends_on"] });
    }
    const included = v.included_department_ids?.length
      ? v.included_department_ids
      : v.participating_department_ids?.length
        ? v.participating_department_ids
        : v.managing_department_id
          ? [v.managing_department_id]
          : [];
    if (!included.length) {
      ctx.addIssue({ code: "custom", message: "Select at least one included department", path: ["included_department_ids"] });
    }
    if (!v.admin_ids?.length) {
      ctx.addIssue({ code: "custom", message: "Select at least one Sprint Admin", path: ["admin_ids"] });
    }
  });
export const sprintUpdateSchema = z
  .object({
    name: requiredText(LIMITS.name, "Sprint name").optional(),
    description: optionalText(LIMITS.description, "Description").optional(),
    starts_on: nullableDate.optional(),
    ends_on: nullableDate.optional(),
    planning_notes: optionalText(LIMITS.description, "Planning notes").optional(),
    status: z.enum(["planning", "current", "closed"]).optional(),
    included_department_ids: z.array(uuid).min(1).max(50).optional(),
    member_ids: z.array(uuid).max(500).optional(),
    admin_ids: z.array(uuid).min(1).max(50).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.starts_on && v.ends_on && v.ends_on < v.starts_on) {
      ctx.addIssue({ code: "custom", message: "Due date cannot be earlier than start date", path: ["ends_on"] });
    }
    if (v.included_department_ids !== undefined && !v.included_department_ids.length) {
      ctx.addIssue({ code: "custom", message: "Select at least one included department", path: ["included_department_ids"] });
    }
    if (v.admin_ids !== undefined && !v.admin_ids.length) {
      ctx.addIssue({ code: "custom", message: "Select at least one Sprint Admin", path: ["admin_ids"] });
    }
  });
export const sprintMemberSchema = z.object({ member_ids: z.array(uuid).min(1).max(200) }).strict();
export const sprintCloseSchema = z
  .object({
    reason: requiredText(LIMITS.reason, "Closure reason"),
    rollovers: z
      .array(
        z
          .object({
            task_id: uuid,
            dest_sprint_id: uuid,
            dest_project_id: uuid,
            dest_milestone_id: uuid,
            reason: requiredText(LIMITS.reason, "Rollover reason"),
            /** null = unassign; omit = keep current if still valid on destination. */
            assignee_id: nullableUuid.optional(),
          })
          .strict(),
      )
      .optional(),
    request_resolutions: z
      .array(
        z
          .object({
            request_id: uuid,
            action: z.enum(["reject", "transfer"]),
            note: optionalText(LIMITS.reason).optional(),
            dest_sprint_id: uuid.optional(),
          })
          .strict(),
      )
      .optional(),
    event_resolutions: z
      .array(
        z
          .object({
            event_id: uuid,
            action: z.enum(["cancel", "transfer"]),
            dest_project_id: uuid.optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

export const departmentCreateSchema = z
  .object({
    name: requiredText(LIMITS.name, "Department name"),
    description: optionalText(LIMITS.description).optional(),
  })
  .strict();
export const departmentUpdateSchema = z
  .object({
    name: requiredText(LIMITS.name, "Department name").optional(),
    description: optionalText(LIMITS.description).optional(),
  })
  .strict();
export const departmentMemberSchema = z
  .object({
    member_id: uuid,
    is_primary: z.boolean().optional(),
    is_admin: z.boolean().optional(),
  })
  .strict();

export const projectMemberSchema = z
  .object({
    member_id: uuid,
    role: z.enum(["owner", "member"]).optional(),
  })
  .strict();

export const projectRequestCreateSchema = z
  .object({
    sprint_id: uuid,
    proposed_name: requiredText(LIMITS.name, "Project name"),
    description: optionalText(LIMITS.description).optional(),
    objective: optionalText(LIMITS.purpose, "Objective").optional(),
    proposed_member_ids: z.array(uuid).max(100).optional(),
    proposed_starts_on: nullableDate.optional(),
    proposed_ends_on: nullableDate.optional(),
  })
  .strict();
export const projectRequestReviewSchema = z
  .object({
    action: z.enum(["accept", "reject", "request_changes"]),
    note: optionalText(LIMITS.reason).optional(),
    owner_ids: z.array(uuid).min(1).max(20).optional(),
    revised_name: requiredText(LIMITS.name, "Project name").optional(),
  })
  .strict();

export const rolloverSchema = z
  .object({
    dest_sprint_id: uuid,
    dest_project_id: uuid,
    dest_milestone_id: uuid,
    reason: requiredText(LIMITS.reason, "Rollover reason"),
    unassign_member_ids: z.array(uuid).optional(),
    /** null = unassign; omit = keep current if still valid on destination. */
    assignee_id: nullableUuid.optional(),
  })
  .strict();

export const driveLinkSchema = z
  .object({
    name: requiredText(LIMITS.name, "Attachment name"),
    drive_url: httpUrl,
  })
  .strict();

export const projectEventCreateSchema = z
  .object({
    project_id: uuid,
    task_id: nullableUuid.optional(),
    title: requiredText(LIMITS.title, "Event title"),
    description: optionalText(LIMITS.description).optional(),
    event_type: z.enum(EVENT_TYPES),
    starts_at: z.string().datetime({ offset: true }),
    ends_at: z.string().datetime({ offset: true }),
    timezone: z.string().min(1).max(80).optional(),
    location: optionalText(LIMITS.shortField).optional(),
    meeting_url: httpUrl.optional().nullable(),
    participant_ids: z.array(uuid).max(100).optional(),
    propose: z.boolean().optional(),
  })
  .strict();

export const bulkTasksSchema = z
  .object({
    action: z.enum(["assign", "priority", "move", "delete"]),
    items: z.array(z.object({ id: uuid, expected_version: expectedVersion }).strict()).min(1).max(200),
    assignee_id: nullableUuid.optional(),
    priority: prioritySchema.optional(),
    milestone_id: uuid.optional(),
    confirm_reopen: z.boolean().optional(),
  })
  .strict();

export const whiteboardNameSchema = requiredText(WHITEBOARD_NAME_MAX, "Whiteboard name");

export const whiteboardCreateSchema = z
  .object({
    name: whiteboardNameSchema,
  })
  .strict();

const whiteboardSceneRefine = (v: { scene?: unknown }, ctx: z.RefinementCtx) => {
  if (v.scene === undefined) return;
  let size = 0;
  try {
    const raw = JSON.stringify(v.scene);
    size = typeof Buffer !== "undefined" ? Buffer.byteLength(raw, "utf8") : new TextEncoder().encode(raw).length;
  } catch {
    ctx.addIssue({ code: "custom", message: "Whiteboard scene must be JSON.", path: ["scene"] });
    return;
  }
  if (size > WHITEBOARD_SCENE_MAX_BYTES) {
    ctx.addIssue({
      code: "custom",
      message: `Whiteboard is too large (max ${Math.round(WHITEBOARD_SCENE_MAX_BYTES / 1048576)} MiB). Remove some images or elements.`,
      path: ["scene"],
    });
  }
  if (v.scene === null || typeof v.scene !== "object" || Array.isArray(v.scene)) {
    ctx.addIssue({ code: "custom", message: "Whiteboard scene must be an object.", path: ["scene"] });
  }
};

export const whiteboardUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    scene: z.unknown().optional(),
    name: whiteboardNameSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.scene === undefined && v.name === undefined) {
      ctx.addIssue({ code: "custom", message: "Provide a scene and/or a name to update." });
      return;
    }
    whiteboardSceneRefine(v, ctx);
  });

export const workspaceWhiteboardTemplateSchema = z.enum(WHITEBOARD_TEMPLATE_KEYS);

export const workspaceWhiteboardCreateSchema = z
  .object({
    name: whiteboardNameSchema.optional(),
    template_key: workspaceWhiteboardTemplateSchema.optional(),
  })
  .strict();

export const workspaceWhiteboardRenameSchema = z
  .object({
    name: whiteboardNameSchema,
  })
  .strict();

export const workspaceWhiteboardUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    scene: z.unknown().optional(),
    name: whiteboardNameSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.scene === undefined && v.name === undefined) {
      ctx.addIssue({ code: "custom", message: "Provide a scene and/or a name to update." });
      return;
    }
    whiteboardSceneRefine(v, ctx);
  });

// ------------------------------------------------------------------ My Space (personal)
const notesDocSchema = z
  .object({ type: z.literal("doc"), content: z.array(z.record(z.string(), z.unknown())).optional() })
  .passthrough()
  .refine((doc) => JSON.stringify(doc).length <= 200_000, "Notes document is too large.");

export const personalProjectCreateSchema = z
  .object({
    name: requiredText(LIMITS.title, "Project name"),
    purpose: optionalText(LIMITS.description, "Purpose").optional(),
    accent: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "Use a hex color like #111310")
      .optional(),
    status: z.enum(["active", "paused", "done"]).optional(),
  })
  .strict();

export const personalProjectUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    name: requiredText(LIMITS.title, "Project name").optional(),
    purpose: optionalText(LIMITS.description, "Purpose").optional(),
    accent: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "Use a hex color like #111310")
      .optional(),
    status: z.enum(["active", "paused", "done"]).optional(),
    notes_doc: notesDocSchema.optional(),
    archived: z.boolean().optional(),
  })
  .strict();

export const personalProjectLinkSchema = z
  .object({
    workspace_task_id: uuid,
  })
  .strict();

export const personalTaskCreateSchema = z
  .object({
    title: requiredText(LIMITS.title, "Task title"),
    personal_project_id: nullableUuid.optional(),
    priority: prioritySchema.optional(),
    due_date: nullableDate.optional(),
    estimate_minutes: z.number().int().min(0).max(100_000).nullable().optional(),
    stage: z.enum(STAGES).optional(),
    item_type: z.enum(["task", "bug", "meeting_note"]).optional(),
    /** Plain description — stored as a notes document on create. */
    description: optionalText(LIMITS.description, "Description").optional(),
    notes_doc: notesDocSchema.optional(),
  })
  .strict();

export const personalTaskUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    title: requiredText(LIMITS.title, "Task title").optional(),
    personal_project_id: nullableUuid.optional(),
    priority: prioritySchema.optional(),
    due_date: nullableDate.optional(),
    estimate_minutes: z.number().int().min(0).max(100_000).nullable().optional(),
    stage: z.enum(STAGES).optional(),
    item_type: z.enum(["task", "bug", "meeting_note"]).optional(),
    notes_doc: notesDocSchema.optional(),
  })
  .strict();

export const personalNoteCreateSchema = z
  .object({
    title: optionalText(LIMITS.title, "Title").optional(),
  })
  .strict();

export const personalNoteUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    title: requiredText(LIMITS.title, "Title").optional(),
    notes_doc: notesDocSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.title === undefined && v.notes_doc === undefined) {
      ctx.addIssue({ code: "custom", message: "Provide a title and/or notes document." });
    }
  });

export const sharedNoteCreateSchema = z
  .object({
    title: optionalText(LIMITS.title, "Title").optional(),
    notes_doc: notesDocSchema.optional(),
    share_with: z.array(uuid).max(100).optional(),
    mention_ids: z.array(uuid).max(100).optional(),
  })
  .strict();

export const sharedNoteUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    title: requiredText(LIMITS.title, "Title").optional(),
    notes_doc: notesDocSchema.optional(),
    share_with: z.array(uuid).max(100).optional(),
    mention_ids: z.array(uuid).max(100).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      v.title === undefined &&
      v.notes_doc === undefined &&
      v.share_with === undefined &&
      v.mention_ids === undefined
    ) {
      ctx.addIssue({ code: "custom", message: "Nothing to update." });
    }
  });

export const sharedNoteReplyCreateSchema = z
  .object({
    body_doc: notesDocSchema,
    mention_ids: z.array(uuid).max(100).optional(),
  })
  .strict();

export const PLANNER_KINDS = ["block", "meeting", "focus"] as const;
export const PLANNER_PROVIDERS = ["google", "outlook", "sakinah"] as const;

export const plannerEventCreateSchema = z
  .object({
    title: requiredText(LIMITS.title, "Title"),
    kind: z.enum(PLANNER_KINDS).optional(),
    starts_at: z.string().datetime({ offset: true, message: "Start time is required" }),
    ends_at: z.string().datetime({ offset: true, message: "End time is required" }),
    description: optionalText(LIMITS.description, "Description").optional(),
    location: optionalText(200, "Location").optional(),
    meeting_url: z
      .string()
      .trim()
      .url("Enter a valid meeting URL")
      .or(z.literal(""))
      .optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex value")
      .optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (new Date(v.ends_at).getTime() <= new Date(v.starts_at).getTime()) {
      ctx.addIssue({ code: "custom", message: "End time must be after start time.", path: ["ends_at"] });
    }
  });

export const plannerEventUpdateSchema = z
  .object({
    title: requiredText(LIMITS.title, "Title").optional(),
    kind: z.enum(PLANNER_KINDS).optional(),
    starts_at: z.string().datetime({ offset: true }).optional(),
    ends_at: z.string().datetime({ offset: true }).optional(),
    description: optionalText(LIMITS.description, "Description").optional(),
    location: optionalText(200, "Location").optional(),
    meeting_url: z.string().trim().url("Enter a valid meeting URL").or(z.literal("")).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex value")
      .optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.starts_at && v.ends_at && new Date(v.ends_at).getTime() <= new Date(v.starts_at).getTime()) {
      ctx.addIssue({ code: "custom", message: "End time must be after start time.", path: ["ends_at"] });
    }
  });

export const plannerProviderSchema = z
  .object({
    provider: z.enum(PLANNER_PROVIDERS).nullable(),
  })
  .strict();

export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export { ROLES };

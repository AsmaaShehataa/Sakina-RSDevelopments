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
  PROJECT_TYPES,
  ROLES,
  STAGES,
  SUBTASK_STATUSES,
} from "./constants";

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
    role: z.enum(["manager", "employee"]).optional(),
  })
  .strict();
export const memberUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    display_name: requiredText(LIMITS.name, "Name").optional(),
    email: emailSchema.nullable().optional(),
    state: z.enum(["active", "inactive", "pending"]).optional(),
    role: z.enum(["manager", "employee"]).optional(),
  })
  .strict();

export const preferencesSchema = z
  .object({
    language: z.enum(LANGUAGES).optional(),
    preferred_view: z.enum(["kanban", "board", "list", "calendar"]).optional(),
    notifications: z
      .object({
        assigned: z.boolean().optional(),
        review: z.boolean().optional(),
        comments: z.boolean().optional(),
        blockers: z.boolean().optional(),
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
    key_prefix: z
      .string()
      .transform((s) => s.trim().toUpperCase())
      .pipe(z.string().regex(/^[A-Z][A-Z0-9]{1,5}$/, "Use 2-6 letters or digits for the task key prefix"))
      .optional(),
    type: z.enum(PROJECT_TYPES),
    purpose: requiredText(LIMITS.purpose, "Purpose"),
    assignee_id: nullableUuid.optional(),
    target_date: nullableDate.optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    context: optionalText(LIMITS.context, "Context").optional(),
    context_links: z.array(linkItem).max(30).optional(),
  })
  .strict();

export const projectUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    name: requiredText(LIMITS.name, "Project name").optional(),
    type: z.enum(PROJECT_TYPES).optional(),
    purpose: requiredText(LIMITS.purpose, "Purpose").optional(),
    assignee_id: nullableUuid.optional(),
    target_date: nullableDate.optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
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
    project_id: uuid,
    milestone_id: uuid,
    title: requiredText(LIMITS.title, "Task title"),
    description: optionalText(LIMITS.description, "Description").optional(),
    expected_result: optionalText(LIMITS.condition, "Expected result").optional(),
    classification: z.enum(CLASSIFICATIONS).nullable().optional(),
    assignee_id: nullableUuid.optional(),
    priority: z.enum(PRIORITIES).optional(),
    due_date: nullableDate.optional(),
    use_expected_as_check: z.boolean().optional(),
    conditions: z.array(requiredText(LIMITS.condition, "Acceptance condition")).max(30).optional(),
    subtasks: z
      .array(z.object({ title: requiredText(LIMITS.title, "Subtask title"), assignee_id: nullableUuid.optional() }).strict())
      .max(60)
      .optional(),
    links: z.array(linkItem).max(20).optional(),
    details: taskDetails.optional(),
  })
  .strict();

export const taskUpdateSchema = z
  .object({
    expected_version: expectedVersion,
    confirm_reopen: z.boolean().optional(),
    title: requiredText(LIMITS.title, "Task title").optional(),
    description: optionalText(LIMITS.description, "Description").optional(),
    expected_result: optionalText(LIMITS.condition, "Expected result").optional(),
    classification: z.enum(CLASSIFICATIONS).nullable().optional(),
    assignee_id: nullableUuid.optional(),
    priority: z.enum(PRIORITIES).optional(),
    due_date: nullableDate.optional(),
    details: taskDetails.optional(),
    tested_build: z.string().transform(clean).pipe(z.string().max(200)).nullable().optional(),
    environment: z.enum(ENVIRONMENTS).nullable().optional(),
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

export const bulkTasksSchema = z
  .object({
    action: z.enum(["assign", "priority", "move", "delete"]),
    items: z.array(z.object({ id: uuid, expected_version: expectedVersion }).strict()).min(1).max(200),
    assignee_id: nullableUuid.optional(),
    priority: z.enum(PRIORITIES).optional(),
    milestone_id: uuid.optional(),
    confirm_reopen: z.boolean().optional(),
  })
  .strict();

export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export { ROLES };

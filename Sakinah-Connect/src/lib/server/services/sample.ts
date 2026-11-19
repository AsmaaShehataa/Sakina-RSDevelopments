import { pool, q, maybeOne, one } from "../db";
import { rowToActor, type Actor } from "../auth";
import { conflict, forbidden } from "../errors";
import { createProject, createMilestone, deleteProject } from "./projects";
import { createTask, changeStage, getTaskItem } from "./tasks";
import { createSubtask, updateSubtask } from "./subtasks";
import { addBlocker } from "./checks";
import { createComment } from "./comments";
import { restoreItem } from "./trash";
import { recordCheckResult } from "./checks";

type Spec = {
  title: string;
  expected: string;
  stage: "successfully_done" | "approved" | "ready" | "in_review" | "in_progress" | "needs_changes";
  subs: string[];
  doneSubs?: number; // for in_progress tasks
  addAfterReturn?: string[]; // extra open subtasks added after the Owner returned the task
  due?: number; // days from today (Cairo)
  priority?: 1 | 3 | 5 | "low" | "normal" | "high" | "urgent";
  blocker?: string;
};

function mapPriority(p?: Spec["priority"]): 1 | 3 | 5 {
  if (p === 1 || p === 3 || p === 5) return p;
  if (p === "low") return 1;
  if (p === "high" || p === "urgent") return 5;
  return 3;
}

const SAMPLE_PROJECTS = [
  {
    name: "People / HR", prefix: "HR", type: "internal_software" as const, purpose: "Attendance and people operations.", milestone: { title: "Attendance import", outcome: "Attendance can be imported, previewed and confirmed safely." },
    tasks: [
      { title: "Column mapping", expected: "Spreadsheet columns map to attendance fields.", stage: "approved", subs: ["Detect headers", "Map columns"] },
      { title: "Employee code validation", expected: "Unknown employee codes are rejected with a clear message.", stage: "approved", subs: ["Look up codes", "Report unknown codes"] },
      { title: "Date format consistency", expected: "All dates are read and shown as dd/mm/yyyy.", stage: "approved", subs: ["Parse dates", "Reject ambiguous dates"] },
      { title: "Import template", expected: "Users can download a ready-to-fill import template.", stage: "approved", subs: ["Build template file"] },
      { title: "Attendance import preview", expected: "Preview imported attendance rows, correct errors, and confirm valid records before saving.", stage: "ready", priority: "high", due: -1, subs: ["Parse spreadsheet rows", "Map employee codes", "Validate dates and duplicates", "Edit values in preview", "Confirm import safely"] },
      { title: "Duplicate attendance handling", expected: "Duplicate rows are detected and the user can choose how to resolve them.", stage: "in_review", due: 0, subs: ["Detect duplicates", "Explain the conflict", "Apply the chosen resolution"] },
      { title: "Import error report", expected: "Produce a clear report of rejected rows and validation messages.", stage: "in_progress", due: 1, doneSubs: 1, subs: ["Collect validation errors", "Format the error report", "Verify exported report"] },
      { title: "Overnight attendance rules", expected: "Define rules for shifts that cross midnight.", stage: "needs_changes", priority: "high", due: 2, subs: ["Define the rule", "Handle shifts ending after midnight"], addAfterReturn: ["Add test cases", "Document edge cases"] },
    ] as Spec[],
  },
  {
    name: "Collections", prefix: "COL", type: "internal_software" as const, purpose: "Receipts and collection workflows.", milestone: { title: "Receipt workflow", outcome: "Receipts are captured and reconciled against collections." },
    tasks: [
      { title: "Receipt upload", expected: "Receipts can be uploaded as images or PDFs.", stage: "approved", subs: ["Upload form", "Store files"] },
      { title: "Receipt data entry", expected: "Receipt details are entered and validated.", stage: "approved", subs: ["Entry form"] },
      { title: "Collection ledger", expected: "Every collection appears once in the ledger.", stage: "approved", subs: ["Ledger table", "Totals"] },
      { title: "Fix receipt saving", expected: "Saving a receipt never loses the attached file.", stage: "ready", subs: ["Reproduce the bug", "Fix the save order", "Add a regression test"] },
      { title: "Receipt numbering", expected: "Receipt numbers are sequential and never reused.", stage: "in_progress", due: -7, doneSubs: 1, priority: "urgent", subs: ["Design the sequence", "Implement it"] },
      { title: "Collection summary report", expected: "Managers can export a monthly collection summary.", stage: "in_progress", due: 5, doneSubs: 0, blocker: "Waiting for the finance export format.", subs: ["Choose columns", "Export to CSV"] },
    ] as Spec[],
  },
  {
    name: "Lead intake automation", prefix: "LEAD", type: "automation" as const, purpose: "Capture social leads and sync to CRM.", milestone: { title: "Lead intake", outcome: "New leads reach the CRM automatically, once." },
    tasks: [
      { title: "Lead form webhook", expected: "Form submissions reach the intake webhook.", stage: "approved", subs: ["Create webhook"] },
      { title: "Capture WhatsApp leads", expected: "A WhatsApp enquiry creates exactly one lead record.", stage: "ready", subs: ["Receive messages", "Extract contact details", "Create the lead", "Skip duplicates"] },
      { title: "CRM field mapping", expected: "Lead fields map to the correct CRM fields.", stage: "in_progress", doneSubs: 1, due: 3, subs: ["List CRM fields", "Map them", "Test the mapping"] },
      { title: "Duplicate lead handling", expected: "The same person is never created twice.", stage: "in_progress", doneSubs: 0, subs: ["Match on phone", "Match on email"] },
      { title: "Retry failed syncs", expected: "Failed syncs retry automatically and then alert someone.", stage: "needs_changes", due: 4, subs: ["Retry queue", "Alert after three failures"], addAfterReturn: ["Document the recovery steps"] },
    ] as Spec[],
  },
];

const PLANNED = [
  { name: "Employee portal", prefix: "EMP", type: "internal_software" as const, purpose: "Employee profiles and self-service." },
  { name: "Leave request automation", prefix: "LEV", type: "automation" as const, purpose: "Route requests and notify employees." },
  { name: "Monthly reports automation", prefix: "RPT", type: "automation" as const, purpose: "Compile recurring operational reports." },
];

function cairoDate(offsetDays: number) {
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(now); // YYYY-MM-DD
  const d = new Date(today + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

async function actorsFor(owner: Actor) {
  const rows = await q(pool(), `select * from members where workspace_id=$1 and role='employee' order by created_at limit 1`, [owner.workspaceId]);
  if (!rows[0]) throw conflict("Add an Employee membership before loading sample data.", "no_engineer");
  return rows[0];
}

export async function sampleStatus(actor: Actor) {
  const r = await one(pool(), `select count(*) filter (where deleted_at is null)::int as active, count(*)::int as total from projects where workspace_id=$1 and is_sample`, [actor.workspaceId]);
  return { loaded: r.active > 0, active: r.active, total: r.total };
}

/**
 * Loads clearly-labelled sample records through the normal services (so every rule applies).
 * Never touches existing records; attributed to the Super Admin and an Employee only as sample data.
 */
export async function loadSampleData(actor: Actor) {
  if (actor.role !== "super_admin") throw forbidden("Only the Super Admin can load sample data.", "owner_only");
  const engRow = await actorsFor(actor);
  const eng = rowToActor(engRow);
  const own = actor;
  const existing = await q(pool(), `select id, key_prefix, deleted_at from projects where workspace_id=$1 and is_sample`, [actor.workspaceId]);
  if (existing.some((p) => !p.deleted_at)) throw conflict("Sample workspace data is already loaded.", "sample_loaded");
  if (existing.length) {
    for (const p of existing) await restoreItem(own, "project", p.id);
    return { restored: true };
  }
  const clash = await maybeOne(pool(), `select key_prefix from projects where workspace_id=$1 and key_prefix = any($2::text[])`, [actor.workspaceId, [...SAMPLE_PROJECTS, ...PLANNED].map((p) => p.prefix)]);
  if (clash) throw conflict(`A real project already uses the task key ${clash.key_prefix}. Rename it before loading sample data.`, "prefix_clash");

  let sprint = await maybeOne(
    pool(),
    `select id from sprints where workspace_id=$1 and status='current' order by created_at limit 1`,
    [actor.workspaceId],
  );
  if (!sprint) {
    const dept = await one(
      pool(),
      `select id from departments where workspace_id=$1 and archived_at is null order by created_at limit 1`,
      [actor.workspaceId],
    );
    const { createSprint } = await import("./sprints");
    const created = await createSprint(own, {
      name: "Sample Sprint",
      included_department_ids: [dept.id],
      admin_ids: [own.id],
      starts_on: new Date().toISOString().slice(0, 10),
      ends_on: new Date(Date.now() + 13 * 86400000).toISOString().slice(0, 10),
    });
    await pool().query(`update sprints set status='current' where id=$1`, [created.id]);
    sprint = { id: created.id };
  }
  const sprintDept = (
    await one(
      pool(),
      `select coalesce(
         (select department_id from sprint_participating_departments where sprint_id=$1 limit 1),
         (select managing_department_id from sprints where id=$1)
       ) as id`,
      [sprint.id],
    )
  ).id;
  // Ensure engineer is sprint member + project-capable
  await pool().query(`insert into sprint_members (sprint_id, member_id) values ($1,$2) on conflict do nothing`, [sprint.id, eng.id]);
  await pool().query(`insert into sprint_members (sprint_id, member_id) values ($1,$2) on conflict do nothing`, [sprint.id, own.id]);

  const created: Record<string, string[]> = {};
  for (const sp of SAMPLE_PROJECTS) {
    const project = await createProject(
      own,
      {
        name: sp.name,
        key_prefix: sp.prefix,
        type: sp.type,
        purpose: sp.purpose,
        assignee_id: eng.id,
        sprint_id: sprint.id,
        department_id: sprintDept,
      },
      { sample: true },
    );
    const ms = await createMilestone(own, { project_id: project.id, title: sp.milestone.title, outcome: sp.milestone.outcome }, { sample: true });
    created[sp.prefix] = [];
    for (const spec of sp.tasks) {
      const t = await createTask(
        eng,
        {
          project_id: project.id,
          milestone_id: ms.id,
          title: spec.title,
          expected_result: spec.expected,
          use_expected_as_check: true,
          assignee_id: eng.id,
          priority: mapPriority(spec.priority),
          due_date: spec.due === undefined ? null : cairoDate(spec.due),
          subtasks: spec.subs.map((title) => ({ title })),
        },
        { sample: true },
      );
      created[sp.prefix].push(t.id);
      let v = t.version;
      v = (await changeStage(eng, t.id, { to: "in_progress", expected_version: v })).version;
      const subs = await q(pool(), `select * from subtasks where task_id=$1 order by position`, [t.id]);
      const toDo = spec.stage === "in_progress" ? (spec.doneSubs ?? 0) : subs.length;
      for (let i = 0; i < toDo; i++) await updateSubtask(eng, subs[i].id, { expected_version: subs[i].version, status: "done" });
      if (spec.stage === "in_progress") {
        if (spec.blocker) await addBlocker(eng, t.id, { reason: spec.blocker, accountable_member_id: own.id });
        continue;
      }
      const checks = await q(pool(), `select * from checks where task_id=$1`, [t.id]);
      for (const ch of checks) await recordCheckResult(eng, ch.id, { expected_version: ch.version, status: "passed", tested_build: "sample-build-1" });
      let cur = await one(pool(), `select version from tasks where id=$1`, [t.id]);
      cur = await changeStage(eng, t.id, { to: "ready_for_review", expected_version: cur.version });
      if (spec.stage === "ready") continue;
      if (spec.stage === "in_review") {
        await changeStage(own, t.id, { to: "in_review", expected_version: cur.version });
      } else if (spec.stage === "approved" || spec.stage === "successfully_done") {
        await changeStage(own, t.id, { to: "in_review", expected_version: cur.version });
        const mid = await one(pool(), `select version from tasks where id=$1`, [t.id]);
        await changeStage(own, t.id, { to: "successfully_done", expected_version: mid.version });
      } else if (spec.stage === "needs_changes") {
        await changeStage(own, t.id, { to: "in_review", expected_version: cur.version });
        const mid = await one(pool(), `select version from tasks where id=$1`, [t.id]);
        const r = await changeStage(own, t.id, { to: "needs_changes", expected_version: mid.version, note: "Sample return" });
        for (const title of spec.addAfterReturn ?? []) await createSubtask(eng, t.id, { title });
        void r;
      }
    }
  }
  for (const pp of PLANNED)
    await createProject(
      own,
      {
        name: pp.name,
        key_prefix: pp.prefix,
        type: pp.type,
        purpose: pp.purpose,
        assignee_id: eng.id,
        status: "planned",
        sprint_id: sprint.id,
        department_id: sprintDept,
      },
      { sample: true },
    );

  // Incoming comments in both directions (more than one panel viewport).
  const hr = created["HR"];
  const col = created["COL"];
  const lead = created["LEAD"];
  const ownerNotes: Array<[string, string]> = [
    [hr[4], "The preview looks clear. Can the row count appear before confirming?"],
    [hr[4], "Please keep the dd/mm/yyyy format in the preview too."],
    [hr[5], "Starting the review now. Duplicate resolution is the key risk."],
    [hr[7], "Shifts that end after midnight must stay on the starting day."],
    [col[3], "Please attach a screenshot of the saved receipt."],
    [col[4], "This is overdue. What is blocking the numbering design?"],
    [lead[1], "Good progress. Please show one duplicate example."],
    [lead[4], "After three failures, who gets the alert?"],
  ];
  const engineerNotes: Array<[string, string]> = [
    [hr[4], "Ready for your review. Tested with the sample attendance file."],
    [hr[6], "The error report now includes row numbers. Formatting is next."],
    [hr[7], "Added the midnight cases. Updating the rule text now."],
    [col[3], "Fixed the save order. Regression test is included."],
    [col[5], "Still waiting for the finance export format."],
    [lead[1], "WhatsApp leads are created once. Duplicates are skipped."],
    [lead[2], "Mapping started. Two fields still need confirmation."],
    [lead[4], "Alert goes to the operations inbox after the third failure."],
  ];
  for (const [id, body] of ownerNotes) await markSampleComment(await createComment(own, id, { body }));
  for (const [id, body] of engineerNotes) await markSampleComment(await createComment(eng, id, { body }));
  return { restored: false, projects: SAMPLE_PROJECTS.length + PLANNED.length };
}

async function markSampleComment(c: { id: string }) {
  await pool().query(`update comments set is_sample=true where id=$1`, [c.id]);
}

/** Removes sample projects (recoverably, via Deleted items). Real records are never touched. */
export async function removeSampleData(actor: Actor) {
  const rows = await q(pool(), `select id from projects where workspace_id=$1 and is_sample and deleted_at is null`, [actor.workspaceId]);
  for (const r of rows) await deleteProject(actor, r.id, true);
  return { removed: rows.length };
}

export { getTaskItem };

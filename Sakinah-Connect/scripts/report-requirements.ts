/**
 * Marks which §23 acceptance criteria / phase deliverables are done vs deferred.
 * Usage: npx tsx scripts/report-requirements.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";

type Status = "done" | "deferred" | "partial";

const items: { id: string; phase: 1 | 2 | 3; status: Status; note: string }[] = [
  { id: "23.1 department membership alone does not expose projects", phase: 1, status: "done", note: "visibleProjectsSql / project_members gate" },
  { id: "23.2 Project A cannot discover Project B", phase: 1, status: "done", note: "list/search/get gated by membership" },
  { id: "23.3 project assignment creates sprint membership", phase: 1, status: "done", note: "addProjectMember → ensureSprintMembership" },
  { id: "23.4 owner picker only sprint members not on project", phase: 1, status: "done", note: "GET /sprints/:id/member-picker" },
  { id: "23.5 members view project tasks; update only assigned", phase: 1, status: "done", note: "changeStage assignee vs adminOnly" },
  { id: "23.6 ownership does not grant sprint edit/close", phase: 1, status: "done", note: "requireSupervisingAdmin for sprint mutate/close" },
  { id: "23.7 participating departments no auto admin", phase: 1, status: "done", note: "participating table only; no admin insert" },
  { id: "23.8 project requests inactive until approved", phase: 2, status: "done", note: "project_requests + review flow" },
  { id: "23.9 requester cannot approve own request", phase: 2, status: "done", note: "self_approval guard" },
  { id: "23.10 no self-approval of performed work", phase: 1, status: "done", note: "successfully_done blocks assignees" },
  { id: "23.11 unfinished subtasks block Successfully Done", phase: 1, status: "done", note: "changeStage check" },
  { id: "23.12 views synchronized", phase: 1, status: "partial", note: "same listTasks API; DnD still uses stage API" },
  { id: "23.13 invalid status rejected by backend", phase: 1, status: "done", note: "TRANSITIONS matrix" },
  { id: "23.14 removal revokes access", phase: 1, status: "done", note: "delete project_members" },
  { id: "23.15 cross-project rollover authority", phase: 2, status: "done", note: "canMoveAcross both sprints" },
  { id: "23.16 rollover preserves one active task", phase: 2, status: "done", note: "update in place + rollover_events" },
  { id: "23.17 unfinished/requests/events block closure", phase: 2, status: "done", note: "closeSprint validations" },
  { id: "23.18 failed rollover leaves sprint open", phase: 2, status: "done", note: "single tx rollback" },
  { id: "23.19 closed sprints reject mutations", phase: 1, status: "done", note: "assertSprintOpen / assertProjectSprintOpen" },
  { id: "23.20 dashboard totals after changes", phase: 3, status: "done", note: "GET /admin/dashboard scoped counts" },
  { id: "Drive link attachments", phase: 1, status: "done", note: "POST /tasks/:id/drive-links (no Drive ACL sync)" },
  { id: "Calendar events UI polish", phase: 3, status: "partial", note: "API exists; full calendar UI integration deferred polish" },
  { id: "Advanced reminder infrastructure", phase: 3, status: "deferred", note: "notification kinds present; no external scheduler" },
  { id: "Reopen closed sprints", phase: 3, status: "deferred", note: "out of scope per plan" },
];

function main() {
  const lines = ["# Requirements completion report", "", `Generated: ${new Date().toISOString()}`, ""];
  let done = 0,
    deferred = 0,
    partial = 0;
  for (const it of items) {
    if (it.status === "done") done++;
    else if (it.status === "deferred") deferred++;
    else partial++;
    lines.push(`- [${it.status === "done" ? "x" : " "}] **${it.id}** (P${it.phase}, ${it.status}) — ${it.note}`);
  }
  lines.push("", `Summary: ${done} done, ${partial} partial, ${deferred} deferred.`);
  const out = path.join(process.cwd(), "docs", "REQUIREMENTS_STATUS.md");
  fs.writeFileSync(out, lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  console.log(`\nWrote ${out}`);
}

main();

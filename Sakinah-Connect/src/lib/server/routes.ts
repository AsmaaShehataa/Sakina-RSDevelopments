import { pool } from "./db";
import { route, publicRoute, adminRoute, raw, sessionCookie, clearCookie } from "./router";
import {
  activateWithToken,
  changeOwnPassword,
  login,
  logout,
  peekToken,
  requestPasswordReset,
  resetWithToken,
  requireOwner,
} from "./auth";
import { AppError, invalid, parse } from "./errors";
import { changePasswordSchema } from "../shared/validation";
import * as R from "./readmodels";
import * as members from "./services/members";
import * as projects from "./services/projects";
import * as tasks from "./services/tasks";
import * as subtasks from "./services/subtasks";
import * as checks from "./services/checks";
import * as comments from "./services/comments";
import * as files from "./services/attachments";
import * as trash from "./services/trash";
import * as sample from "./services/sample";
import * as sprints from "./services/sprints";
import * as departments from "./services/departments";
import * as projectRequests from "./services/project-requests";
import * as rollover from "./services/rollover";
import * as projectEvents from "./services/project-events";
import * as whiteboards from "./services/whiteboards";
import * as workspaceWhiteboards from "./services/workspace-whiteboards";
import * as mySpace from "./services/my-space";
import * as planner from "./services/planner";
import * as teamSpace from "./services/team-space";
import * as sparks from "./services/sparks";
import * as channels from "./services/channels";
import { isPreviewable, LIMITS } from "../shared/constants";
import fs from "node:fs";

const flag = (v: string | null) => v === "1" || v === "true";

// ------------------------------------------------------------------ public
publicRoute("GET", "/health", async () => {
  await pool().query("select 1");
  return { ok: true };
});

publicRoute("POST", "/auth/login", async (ctx) => {
  const { token, expires, actor } = await login(await ctx.json(), ctx.ip, ctx.req.headers.get("user-agent") ?? undefined);
  const info = await R.sessionInfo(pool(), actor);
  return raw(info, 200, { "set-cookie": sessionCookie(token, expires) });
});
publicRoute("POST", "/auth/logout", async (ctx) => {
  await logout(pool(), ctx.token);
  return raw({ ok: true }, 200, { "set-cookie": clearCookie() });
});
publicRoute("POST", "/auth/forgot", async (ctx) => {
  return requestPasswordReset(await ctx.json(), ctx.ip);
});
for (const kind of ["activation", "reset"] as const) {
  const seg = kind === "activation" ? "activate" : "reset";
  publicRoute("GET", `/auth/${seg}/:token`, async (ctx) => {
    const t = await peekToken(pool(), kind, ctx.params.token);
    return { display_name: t.display_name, email_hint: t.email ? t.email.replace(/^(.).*(@.*)$/, "$1•••$2") : null, expires_at: t.expires_at };
  });
  publicRoute("POST", `/auth/${seg}/:token`, async (ctx) => {
    if (kind === "activation") await activateWithToken(ctx.params.token, await ctx.json());
    else await resetWithToken(ctx.params.token, await ctx.json());
    return { ok: true };
  });
}

// ------------------------------------------------------------------ session / settings
route("GET", "/session", async ({ actor }) => R.sessionInfo(pool(), actor));
route("PATCH", "/me/preferences", async ({ actor, json }) => members.updatePreferences(actor, await json()));
route("POST", "/me/password", async ({ actor, json }) => {
  const d = parse(changePasswordSchema, await json());
  await changeOwnPassword(actor, d.current_password, d.password);
  return { ok: true };
});
route("PATCH", "/workspace", async ({ actor, json }) => {
  await members.updateWorkspace(actor, await json());
  return R.sessionInfo(pool(), actor);
});
route("GET", "/members", async ({ actor }) => ({ items: await R.listMembers(pool(), actor) }));
route("POST", "/members", async ({ actor, json }) => members.createMember(actor, await json()), { idempotent: true });
route("PATCH", "/members/:id", async ({ actor, params, json }) => members.updateMember(actor, params.id, await json()));
route("POST", "/members/:id/access-link", async ({ actor, params, json }) => {
  const b = await json();
  if (b.kind !== "activation" && b.kind !== "reset") throw invalid("kind must be activation or reset.");
  return members.prepareAccessLink(actor, params.id, b.kind);
});
route("GET", "/settings/activity", async ({ actor }) => ({ items: await members.listMemberActivity(pool(), actor) }));

route("GET", "/search", async ({ actor, query }) => R.search(pool(), actor, query.get("q") ?? ""));
route("GET", "/today", async ({ actor }) => R.todaySummary(pool(), actor));

// ------------------------------------------------------------------ projects & milestones
route("GET", "/projects", async ({ actor, query }) =>
  R.listProjects(pool(), actor, {
    type: query.get("type") ?? undefined,
    status: query.get("status") ?? undefined,
    q: query.get("q") ?? undefined,
    archived: query.get("archived") ?? undefined,
    sort: query.get("sort") ?? undefined,
    sprint_id: query.get("sprint_id") ?? undefined,
  }),
);
route("POST", "/projects", async ({ actor, json }) => {
  const p = await projects.createProject(actor, await json());
  return R.getProject(pool(), actor, p.id);
}, { idempotent: true });
route("GET", "/projects/:id", async ({ actor, params }) => R.getProject(pool(), actor, params.id));
route("PATCH", "/projects/:id", async ({ actor, params, json }) => {
  await projects.updateProject(actor, params.id, await json());
  return R.getProject(pool(), actor, params.id);
});
route("DELETE", "/projects/:id", async ({ actor, params, query }) => projects.deleteProject(actor, params.id, flag(query.get("confirm"))));
route("POST", "/projects/:id/archive", async ({ actor, params }) => (await projects.archiveProject(actor, params.id, true), R.getProject(pool(), actor, params.id)));
route("POST", "/projects/:id/unarchive", async ({ actor, params }) => (await projects.archiveProject(actor, params.id, false), R.getProject(pool(), actor, params.id)));
route("POST", "/projects/:id/decisions", async ({ actor, params, json }) => projects.addDecision(actor, params.id, await json()));
route("DELETE", "/decisions/:id", async ({ actor, params }) => projects.deleteDecision(actor, params.id));
route("POST", "/projects/:id/milestones/reorder", async ({ actor, params, json }) => projects.reorderMilestones(actor, params.id, await json()));
route("GET", "/projects/:id/activity", async ({ actor, params, query }) => trash.listActivity(pool(), actor, { project_id: params.id, cursor: query.get("cursor") ?? undefined }));

route("POST", "/milestones", async ({ actor, json }) => projects.createMilestone(actor, await json()), { idempotent: true });
route("PATCH", "/milestones/:id", async ({ actor, params, json }) => projects.updateMilestone(actor, params.id, await json()));
route("DELETE", "/milestones/:id", async ({ actor, params, query }) => projects.deleteMilestone(actor, params.id, flag(query.get("confirm"))));
route("POST", "/milestones/:id/archive", async ({ actor, params }) => projects.archiveMilestone(actor, params.id, true));
route("POST", "/milestones/:id/unarchive", async ({ actor, params }) => projects.archiveMilestone(actor, params.id, false));
route("POST", "/milestones/:id/move", async ({ actor, params, json }) => {
  const b = await json();
  return projects.moveMilestone(actor, params.id, String(b.project_id), !!b.confirm_reopen);
});
route("POST", "/milestones/:id/tasks/reorder", async ({ actor, params, json }) => tasks.reorderTasks(actor, params.id, await json()));

// ------------------------------------------------------------------ tasks
route("GET", "/tasks", async ({ actor, query }) => R.listTasks(pool(), actor, Object.fromEntries(query.entries())));
route("GET", "/tasks/suggest-projects", async ({ actor, query }) =>
  tasks.suggestProjectsForTask(pool(), actor, {
    q: query.get("q") ?? undefined,
    sprint_id: query.get("sprint_id") ?? undefined,
  }),
);
route("POST", "/tasks", async ({ actor, json }) => {
  const t = await tasks.createTask(actor, await json());
  return tasks.getTaskItem(pool(), actor, t.id);
}, { idempotent: true });
route("POST", "/tasks/bulk", async ({ actor, json }) => tasks.bulkTasks(actor, await json()), { idempotent: true });
route("GET", "/tasks/:id", async ({ actor, params }) => R.getTaskDetail(pool(), actor, params.id));
route("PATCH", "/tasks/:id", async ({ actor, params, json }) => {
  const t = await tasks.updateTask(actor, params.id, await json());
  return tasks.getTaskItem(pool(), actor, t.id);
});
route("DELETE", "/tasks/:id", async ({ actor, params, query }) => tasks.deleteTask(actor, params.id, flag(query.get("confirm"))));
route("POST", "/tasks/:id/attach-project", async ({ actor, params, json }) => {
  const t = await tasks.attachTaskToProject(actor, params.id, await json());
  return tasks.getTaskItem(pool(), actor, t.id);
});
route("POST", "/tasks/:id/stage", async ({ actor, params, json }) => {
  const t = await tasks.changeStage(actor, params.id, await json());
  return tasks.getTaskItem(pool(), actor, t.id);
}, { idempotent: true });
route("POST", "/tasks/:id/move", async ({ actor, params, json }) => {
  const t = await tasks.moveTask(actor, params.id, await json());
  return tasks.getTaskItem(pool(), actor, t.id);
});
route("POST", "/tasks/:id/duplicate", async ({ actor, params }) => {
  const t = await tasks.duplicateTask(actor, params.id);
  return tasks.getTaskItem(pool(), actor, t.id);
}, { idempotent: true });
route("GET", "/tasks/:id/brief", async ({ actor, params }) => tasks.taskBrief(pool(), actor, await R.resolveTaskId(pool(), actor, params.id)));
route("GET", "/tasks/:id/activity", async ({ actor, params, query }) =>
  trash.listActivity(pool(), actor, { task_id: await R.resolveTaskId(pool(), actor, params.id), cursor: query.get("cursor") ?? undefined }),
);

// subtasks, checks, links, blockers
route("POST", "/tasks/:id/subtasks", async ({ actor, params, json }) => subtasks.createSubtask(actor, params.id, await json()), { idempotent: true });
route("POST", "/tasks/:id/subtasks/reorder", async ({ actor, params, json }) => subtasks.reorderSubtasks(actor, params.id, await json()));
route("PATCH", "/subtasks/:id", async ({ actor, params, json }) => subtasks.updateSubtask(actor, params.id, await json()));
route("DELETE", "/subtasks/:id", async ({ actor, params, query }) => subtasks.deleteSubtask(actor, params.id, flag(query.get("confirm_reopen"))));

route("POST", "/tasks/:id/checks", async ({ actor, params, json }) => checks.addCheck(actor, params.id, await json()), { idempotent: true });
route("PATCH", "/checks/:id", async ({ actor, params, json }) => checks.updateCheck(actor, params.id, await json()));
route("DELETE", "/checks/:id", async ({ actor, params, query }) => checks.deleteCheck(actor, params.id, flag(query.get("confirm_reopen"))));
route("POST", "/checks/:id/result", async ({ actor, params, json }) => checks.recordCheckResult(actor, params.id, await json()));
route("POST", "/tasks/:id/verify-expected", async ({ actor, params, json }) => checks.verifyExpectedResult(actor, params.id, await json()));

route("POST", "/tasks/:id/links", async ({ actor, params, json }) => checks.addLink(actor, params.id, await json()));
route("POST", "/tasks/:id/probe-link", async ({ actor, params, json }) => checks.probeTaskLink(actor, params.id, await json()));
route("DELETE", "/links/:id", async ({ actor, params }) => checks.deleteLink(actor, params.id));

route("POST", "/tasks/:id/blockers", async ({ actor, params, json }) => checks.addBlocker(actor, params.id, await json()), { idempotent: true });
route("POST", "/blockers/:id/resolve", async ({ actor, params, json }) => checks.resolveBlocker(actor, params.id, await json()));
route("DELETE", "/blockers/:id", async ({ actor, params }) => checks.deleteBlocker(actor, params.id));

// ------------------------------------------------------------------ comments
route("GET", "/comments/recent", async ({ actor, query }) => R.recentComments(pool(), actor, { limit: Number(query.get("limit")) || 30, cursor: query.get("cursor") ?? undefined }));
route("GET", "/tasks/:id/comments", async ({ actor, params }) => comments.listComments(pool(), actor, params.id));
route("POST", "/tasks/:id/comments", async ({ actor, params, json }) => comments.createComment(actor, await R.resolveTaskId(pool(), actor, params.id), await json()), { idempotent: true });
route("GET", "/comments/:id", async ({ actor, params }) => comments.getCommentStatus(pool(), actor, params.id));
route("PATCH", "/comments/:id", async ({ actor, params, json }) => comments.editComment(actor, params.id, await json()));
route("DELETE", "/comments/:id", async ({ actor, params }) => comments.deleteComment(actor, params.id));
route("POST", "/comments/:id/open", async ({ actor, params, json }) => comments.openComment(actor, params.id, Number((await json()).revision)));
route("POST", "/comments/:id/read", async ({ actor, params, json }) => comments.markCommentRead(actor, params.id, Number((await json()).revision)));

// ------------------------------------------------------------------ whiteboard (task-scoped)
route("GET", "/tasks/:id/whiteboards", async ({ actor, params }) => whiteboards.listWhiteboards(actor, params.id));
route("POST", "/tasks/:id/whiteboards", async ({ actor, params, json }) =>
  whiteboards.createWhiteboard(actor, params.id, await json()),
  { idempotent: true },
);
route("GET", "/tasks/:id/whiteboards/:boardId", async ({ actor, params }) =>
  whiteboards.getWhiteboard(actor, params.id, params.boardId),
);
route("PUT", "/tasks/:id/whiteboards/:boardId", async ({ actor, params, json }) =>
  whiteboards.updateWhiteboard(actor, params.id, params.boardId, await json()),
);
route("DELETE", "/tasks/:id/whiteboards/:boardId", async ({ actor, params }) =>
  whiteboards.deleteWhiteboard(actor, params.id, params.boardId),
);
// Older singular path (pre multi-board) — keep working so stale tabs don't spam "Not found."
route("GET", "/tasks/:id/whiteboard", async ({ actor, params }) => whiteboards.getDefaultWhiteboard(actor, params.id));
route("PUT", "/tasks/:id/whiteboard", async ({ actor, params, json }) =>
  whiteboards.updateDefaultWhiteboard(actor, params.id, await json()),
);

// ------------------------------------------------------------------ whiteboard (workspace-scoped)
route("GET", "/whiteboards", async ({ actor, query }) =>
  workspaceWhiteboards.listWorkspaceWhiteboards(actor, {
    scope: query.get("scope") ?? undefined,
    q: query.get("q") ?? undefined,
    sort: query.get("sort") ?? undefined,
    favorites: query.get("favorites") ?? undefined,
  }),
);
route("POST", "/whiteboards", async ({ actor, json }) => workspaceWhiteboards.createWorkspaceWhiteboard(actor, await json()), {
  idempotent: true,
});
route("GET", "/whiteboards/:id", async ({ actor, params }) => workspaceWhiteboards.getWorkspaceWhiteboard(actor, params.id));
route("PUT", "/whiteboards/:id", async ({ actor, params, json }) =>
  workspaceWhiteboards.updateWorkspaceWhiteboard(actor, params.id, await json()),
);
route("PATCH", "/whiteboards/:id", async ({ actor, params, json }) =>
  workspaceWhiteboards.renameWorkspaceWhiteboard(actor, params.id, await json()),
);
route("DELETE", "/whiteboards/:id", async ({ actor, params }) => workspaceWhiteboards.deleteWorkspaceWhiteboard(actor, params.id));
route("POST", "/whiteboards/:id/duplicate", async ({ actor, params }) =>
  workspaceWhiteboards.duplicateWorkspaceWhiteboard(actor, params.id),
  { idempotent: true },
);
route("POST", "/whiteboards/:id/favorite", async ({ actor, params }) =>
  workspaceWhiteboards.favoriteWorkspaceWhiteboard(actor, params.id),
);
route("DELETE", "/whiteboards/:id/favorite", async ({ actor, params }) =>
  workspaceWhiteboards.unfavoriteWorkspaceWhiteboard(actor, params.id),
);

// ------------------------------------------------------------------ files
route("GET", "/tasks/:id/attachments", async ({ actor, params }) => files.listAttachments(pool(), actor, params.id));
route("POST", "/tasks/:id/attachments", async ({ actor, params, req, query }) => {
  const form = await req.formData().catch(() => null);
  const f = form?.get("file");
  if (!form || !(f instanceof File)) throw invalid("Choose a file to upload.", { fields: { file: "Required" } });
  if (f.size > LIMITS.maxUploadBytes) throw new AppError(413, "file_too_large", `This file is larger than ${LIMITS.maxUploadBytes / 1048576} MiB. Add a reference link instead.`);
  const bytes = Buffer.from(await f.arrayBuffer());
  return files.uploadAttachment(actor, params.id, { name: f.name, type: f.type, bytes }, { forComment: query.get("for") === "comment", confirmReopen: flag(query.get("confirm_reopen")) });
}, { idempotent: true });
route("POST", "/attachments/:id/replace", async ({ actor, params, req, query }) => {
  const form = await req.formData().catch(() => null);
  const f = form?.get("file");
  if (!form || !(f instanceof File)) throw invalid("Choose a file to upload.", { fields: { file: "Required" } });
  return files.replaceAttachment(actor, params.id, { name: f.name, type: f.type, bytes: Buffer.from(await f.arrayBuffer()) }, flag(query.get("confirm_reopen")));
});
route("DELETE", "/attachments/:id", async ({ actor, params, query }) => files.deleteAttachment(actor, params.id, flag(query.get("confirm_reopen"))));
route("GET", "/attachments/:id/content", async ({ actor, params, query, req }) => {
  const { attachment: a, path } = await files.openAttachment(pool(), actor, params.id);
  const size = fs.statSync(path).size;
  const inline = !flag(query.get("download")) && isPreviewable(a.mime);
  const headers: Record<string, string> = {
    "content-type": a.mime,
    "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.name)}`,
    "x-content-type-options": "nosniff",
    "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src 'self'",
    "cache-control": "private, no-store",
    "accept-ranges": "bytes",
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  let start = 0;
  let end = size - 1;
  let status = 200;
  if (range && (range[1] || range[2])) {
    if (range[1]) start = Number(range[1]);
    if (range[2]) end = Math.min(Number(range[2]), size - 1);
    if (!range[1]) {
      start = Math.max(size - Number(range[2]), 0);
      end = size - 1;
    }
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    status = 206;
    headers["content-range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["content-length"] = String(end - start + 1);
  const buf = fs.readFileSync(path).subarray(start, end + 1);
  return new Response(new Uint8Array(buf), { status, headers });
});

// ------------------------------------------------------------------ notifications, deleted items, sample data
route("GET", "/notifications", async ({ actor }) => R.listNotifications(pool(), actor));
route("POST", "/notifications/seen", async ({ actor, json }) => {
  const body = (await json().catch(() => ({}))) as { ids?: string[] };
  return trash.markNotifications(actor, "seen", body.ids);
});
route("POST", "/notifications/dismiss", async ({ actor, json }) => {
  const body = (await json().catch(() => ({}))) as { ids?: string[] };
  return trash.markNotifications(actor, "dismiss", body.ids);
});

route("GET", "/deleted", async ({ actor }) => R.listDeleted(pool(), actor));
route("POST", "/deleted/restore", async ({ actor, json }) => {
  const b = await json();
  if (!["project", "milestone", "task", "subtask", "comment"].includes(b.kind)) throw invalid("Unknown item kind.");
  return trash.restoreItem(actor, b.kind, String(b.id), { restore_parents: !!b.restore_parents, confirm_reopen: !!b.confirm_reopen });
});

route("GET", "/sample", async ({ actor }) => sample.sampleStatus(actor));
route("POST", "/sample", async ({ actor }) => (requireOwner(actor), sample.loadSampleData(actor)));
route("DELETE", "/sample", async ({ actor }) => sample.removeSampleData(actor));

// ---- departments
route("GET", "/departments", async ({ actor }) => departments.listDepartments(actor));
route("GET", "/departments/members", async ({ actor, query }) => {
  const raw = query.get("ids") || query.get("department_ids") || "";
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return departments.listMembersByDepartments(actor, ids);
});
route("GET", "/departments/unassigned-members", async ({ actor }) => departments.listUnassignedMembers(actor));
route("POST", "/departments", async ({ actor, json }) => departments.createDepartment(actor, await json()), { idempotent: true });
route("GET", "/departments/:id", async ({ actor, params }) => departments.getDepartment(actor, params.id));
route("PATCH", "/departments/:id", async ({ actor, params, json }) => departments.updateDepartment(actor, params.id, await json()));
route("POST", "/departments/:id/archive", async ({ actor, params }) => departments.archiveDepartment(actor, params.id));
route("DELETE", "/departments/:id", async ({ actor, params }) => departments.deleteDepartment(actor, params.id));
route("POST", "/departments/:id/members", async ({ actor, params, json }) =>
  departments.upsertDepartmentMember(actor, params.id, await json()),
);
route("DELETE", "/departments/:id/members/:memberId", async ({ actor, params }) =>
  departments.removeDepartmentMember(actor, params.id, params.memberId),
);
route("POST", "/departments/:id/admins/:memberId", async ({ actor, params }) =>
  departments.setDepartmentAdmin(actor, params.id, params.memberId, true),
);
route("DELETE", "/departments/:id/admins/:memberId", async ({ actor, params }) =>
  departments.setDepartmentAdmin(actor, params.id, params.memberId, false),
);

// ---- sprints
route("GET", "/sprints", async ({ actor }) => sprints.listSprints(actor));
route("POST", "/sprints", async ({ actor, json }) => sprints.createSprint(actor, await json()), { idempotent: true });
route("GET", "/sprints/:id", async ({ actor, params }) => sprints.getSprint(actor, params.id));
route("PATCH", "/sprints/:id", async ({ actor, params, json }) => sprints.updateSprint(actor, params.id, await json()));
route("DELETE", "/sprints/:id", async ({ actor, params, query }) =>
  sprints.deleteSprint(actor, params.id, flag(query.get("confirm"))),
);
route("POST", "/sprints/:id/members", async ({ actor, params, json }) => sprints.addSprintMembers(actor, params.id, await json()));
route("DELETE", "/sprints/:id/members/:memberId", async ({ actor, params }) =>
  sprints.removeSprintMember(actor, params.id, params.memberId),
);
route("POST", "/sprints/:id/admins/:memberId", async ({ actor, params }) =>
  sprints.setSprintAdmin(actor, params.id, params.memberId, true),
);
route("DELETE", "/sprints/:id/admins/:memberId", async ({ actor, params }) =>
  sprints.setSprintAdmin(actor, params.id, params.memberId, false),
);
route("GET", "/sprints/:id/member-picker", async ({ actor, params, query }) =>
  sprints.sprintMemberPicker(actor, params.id, query.get("project_id") ?? undefined),
);
route("GET", "/sprints/:id/closure-preview", async ({ actor, params }) => rollover.closurePreview(actor, params.id));
route("POST", "/sprints/:id/close", async ({ actor, params, json }) => rollover.closeSprint(actor, params.id, await json()), {
  idempotent: true,
});

// ---- project requests
route("GET", "/project-requests", async ({ actor, query }) =>
  projectRequests.listRequests(actor, { sprint_id: query.get("sprint_id") ?? undefined }),
);
route("POST", "/project-requests", async ({ actor, json }) => projectRequests.createRequest(actor, await json()), {
  idempotent: true,
});
route("POST", "/project-requests/:id/review", async ({ actor, params, json }) =>
  projectRequests.reviewRequest(actor, params.id, await json()),
);
route("PATCH", "/project-requests/:id", async ({ actor, params, json }) =>
  projectRequests.resubmitRequest(actor, params.id, await json()),
);

// ---- project members
route("POST", "/projects/:id/members", async ({ actor, params, json }) =>
  projectRequests.addProjectMemberRoute(actor, params.id, await json()),
);
route("DELETE", "/projects/:id/members/:memberId", async ({ actor, params }) =>
  projectRequests.removeProjectMemberRoute(actor, params.id, params.memberId),
);

// ---- rollover
route("POST", "/tasks/:id/rollover", async ({ actor, params, json }) => rollover.rolloverTask(actor, params.id, await json()), {
  idempotent: true,
});
route("POST", "/milestones/:id/rollover", async ({ actor, params, json }) =>
  rollover.rolloverMilestone(actor, params.id, await json()),
);

// ---- drive links
route("POST", "/tasks/:id/drive-links", async ({ actor, params, json }) =>
  projectEvents.addDriveLink(actor, params.id, await json()),
);

// ---- project / task events (meetings, visits, interviews)
route("GET", "/projects/:id/events", async ({ actor, params }) => projectEvents.listEvents(actor, params.id));
route("POST", "/projects/:id/events", async ({ actor, params, json }) =>
  projectEvents.createEvent(actor, { ...(await json()), project_id: params.id }),
);
route("GET", "/tasks/:id/events", async ({ actor, params }) =>
  projectEvents.listTaskEvents(actor, await R.resolveTaskId(pool(), actor, params.id)),
);
route("POST", "/events/:id/cancel", async ({ actor, params }) => projectEvents.cancelEvent(actor, params.id));

// ---- admin dashboard stats
adminRoute("GET", "/admin/dashboard", async ({ actor, query }) => projectEvents.adminDashboard(actor, Object.fromEntries(query.entries())));

// ------------------------------------------------------------------ My Space (personal projects, tasks, notes)
route("GET", "/personal-projects", async ({ actor, query }) =>
  mySpace.listPersonalProjects(actor, {
    archived: query.get("archived") ?? undefined,
    q: query.get("q") ?? undefined,
  }),
);
route("POST", "/personal-projects", async ({ actor, json }) => mySpace.createPersonalProject(actor, await json()), {
  idempotent: true,
});
route("GET", "/personal-projects/:id", async ({ actor, params }) => mySpace.getPersonalProject(actor, params.id));
route("PATCH", "/personal-projects/:id", async ({ actor, params, json }) =>
  mySpace.updatePersonalProject(actor, params.id, await json()),
);
route("DELETE", "/personal-projects/:id", async ({ actor, params }) => mySpace.deletePersonalProject(actor, params.id));
route("POST", "/personal-projects/:id/links", async ({ actor, params, json }) =>
  mySpace.linkWorkspaceTask(actor, params.id, await json()),
  { idempotent: true },
);
route("DELETE", "/personal-projects/:id/links/:taskId", async ({ actor, params }) =>
  mySpace.unlinkWorkspaceTask(actor, params.id, params.taskId),
);

route("GET", "/personal-tasks", async ({ actor, query }) =>
  mySpace.listPersonalTasks(actor, {
    personal_project_id: query.get("personal_project_id") ?? undefined,
    q: query.get("q") ?? undefined,
  }),
);
route("POST", "/personal-tasks", async ({ actor, json }) => mySpace.createPersonalTask(actor, await json()), {
  idempotent: true,
});
route("PATCH", "/personal-tasks/:id", async ({ actor, params, json }) =>
  mySpace.updatePersonalTask(actor, params.id, await json()),
);
route("DELETE", "/personal-tasks/:id", async ({ actor, params }) => mySpace.deletePersonalTask(actor, params.id));

route("GET", "/my-space/tasks", async ({ actor, query }) =>
  mySpace.listMySpaceTasks(actor, {
    tab: query.get("tab") ?? undefined,
    q: query.get("q") ?? undefined,
  }),
);

route("GET", "/personal-notes", async ({ actor, query }) =>
  mySpace.listPersonalNotes(actor, { q: query.get("q") ?? undefined }),
);
route("POST", "/personal-notes", async ({ actor, json }) => mySpace.createPersonalNote(actor, await json()), {
  idempotent: true,
});
route("GET", "/personal-notes/:id", async ({ actor, params }) => mySpace.getPersonalNote(actor, params.id));
route("PATCH", "/personal-notes/:id", async ({ actor, params, json }) =>
  mySpace.updatePersonalNote(actor, params.id, await json()),
);
route("DELETE", "/personal-notes/:id", async ({ actor, params }) => mySpace.deletePersonalNote(actor, params.id));

route("GET", "/shared-notes", async ({ actor, query }) =>
  mySpace.listSharedNotes(actor, { q: query.get("q") ?? undefined }),
);
route("POST", "/shared-notes", async ({ actor, json }) => mySpace.createSharedNote(actor, await json()), {
  idempotent: true,
});
route("GET", "/shared-notes/:id", async ({ actor, params }) => mySpace.getSharedNote(actor, params.id));
route("PATCH", "/shared-notes/:id", async ({ actor, params, json }) =>
  mySpace.updateSharedNote(actor, params.id, await json()),
);
route("DELETE", "/shared-notes/:id", async ({ actor, params }) => mySpace.deleteSharedNote(actor, params.id));
route("POST", "/shared-notes/:id/replies", async ({ actor, params, json }) =>
  mySpace.createSharedNoteReply(actor, params.id, await json()),
);
route("DELETE", "/shared-notes/:id/replies/:replyId", async ({ actor, params }) =>
  mySpace.deleteSharedNoteReply(actor, params.id, params.replyId),
);

// ------------------------------------------------------------------ My Space · Planning
route("GET", "/planner/setup", async ({ actor }) => planner.getPlannerSetup(actor));
route("POST", "/planner/connect", async ({ actor, json }) => planner.connectPlanner(actor, await json()), {
  idempotent: true,
});
route("GET", "/planner/events", async ({ actor, query }) =>
  planner.listPlannerEvents(actor, { from: query.get("from") ?? undefined, to: query.get("to") ?? undefined }),
);
route("POST", "/planner/events", async ({ actor, json }) => planner.createPlannerEvent(actor, await json()), {
  idempotent: true,
});
route("PATCH", "/planner/events/:id", async ({ actor, params, json }) =>
  planner.updatePlannerEvent(actor, params.id, await json()),
);
route("DELETE", "/planner/events/:id", async ({ actor, params }) => planner.deletePlannerEvent(actor, params.id));

// ------------------------------------------------------------------ team space
route("GET", "/team-space", async ({ actor, query }) =>
  teamSpace.getOverview(actor, { sprint_id: query.get("sprint_id") ?? undefined, scope: query.get("scope") ?? undefined }),
);
route("GET", "/team-space/teams", async ({ actor }) => teamSpace.listTeams(actor));
route("POST", "/team-space/teams", async ({ actor, json }) => teamSpace.createTeam(actor, await json()), { idempotent: true });
route("PATCH", "/team-space/teams/:id", async ({ actor, params, json }) => teamSpace.updateTeam(actor, params.id, await json()));
route("PUT", "/team-space/teams/:id/members", async ({ actor, params, json }) => teamSpace.setTeamMembers(actor, params.id, await json()));

// ------------------------------------------------------------------ sparks (Team Space ideas)
route("GET", "/sparks", async ({ actor }) => sparks.listSparks(actor));
route("POST", "/sparks", async ({ actor, json }) => sparks.createSpark(actor, await json()));
route("PATCH", "/sparks/:id", async ({ actor, params, json }) => sparks.updateSpark(actor, params.id, await json()));
route("DELETE", "/sparks/:id", async ({ actor, params }) => sparks.deleteSpark(actor, params.id));
route("POST", "/sparks/:id/vote", async ({ actor, params }) => sparks.voteSpark(actor, params.id, true));
route("DELETE", "/sparks/:id/vote", async ({ actor, params }) => sparks.voteSpark(actor, params.id, false));

// ------------------------------------------------------------------ channels (Team Space chat)
route("GET", "/channels", async ({ actor }) => channels.listChannels(actor));
route("GET", "/channels/stream", async ({ actor, req }) => channels.openStream(actor, req.signal));
route("POST", "/channels", async ({ actor, json }) => channels.createChannel(actor, await json()));
route("PATCH", "/channels/:id", async ({ actor, params, json }) => channels.updateChannel(actor, params.id, await json()));
route("DELETE", "/channels/:id", async ({ actor, params }) => channels.archiveChannel(actor, params.id));
route("POST", "/channels/:id/members", async ({ actor, params, json }) => channels.addChannelMembers(actor, params.id, await json()));
route("DELETE", "/channels/:id/members", async ({ actor, params, json }) => channels.removeChannelMembers(actor, params.id, await json()));
route("POST", "/channels/:id/mute", async ({ actor, params, json }) => channels.muteChannel(actor, params.id, await json()));
route("GET", "/channels/:id/messages", async ({ actor, params, query }) => channels.listMessages(actor, params.id, { parent: query.get("parent") }));
route("POST", "/channels/:id/messages", async ({ actor, params, json }) => channels.postMessage(actor, params.id, await json()));
route("POST", "/channels/:id/read", async ({ actor, params }) => channels.markRead(actor, params.id));
route("POST", "/dms", async ({ actor, json }) => channels.openDm(actor, await json()));
route("PATCH", "/messages/:id", async ({ actor, params, json }) => channels.editMessage(actor, params.id, await json()));
route("DELETE", "/messages/:id", async ({ actor, params }) => channels.deleteMessage(actor, params.id));
route("POST", "/messages/:id/reactions", async ({ actor, params, json }) => channels.react(actor, params.id, await json(), true));
route("DELETE", "/messages/:id/reactions", async ({ actor, params, query }) => channels.react(actor, params.id, { emoji: query.get("emoji") ?? "" }, false));

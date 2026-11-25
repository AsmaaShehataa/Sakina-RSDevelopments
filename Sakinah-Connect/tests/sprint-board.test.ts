import { describe, it, expect } from "vitest";
import { pool } from "@/lib/server/db";
import { createTask, attachTaskToProject, suggestProjectsForTask, updateTask } from "@/lib/server/services/tasks";
import { listTasks } from "@/lib/server/readmodels";
import { fixture, world, rejects } from "./helpers";

describe("Sprint flexible task board", () => {
  it("creates a standalone sprint task and lists it with the sprint board filter", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const standalone = await createTask(fx.owner, {
      sprint_id: w.sprint.id,
      title: "Board standup notes",
      estimate_minutes: 90,
      priority: 3,
    });
    expect(standalone.project_id).toBeNull();
    expect(standalone.milestone_id).toBeNull();
    expect(standalone.sprint_id).toBe(w.sprint.id);
    expect(standalone.key).toMatch(/^SP-\d{3}$/);
    expect(standalone.estimate_minutes).toBe(90);

    const listed = await listTasks(pool(), fx.owner, { sprint_id: w.sprint.id, limit: "100" });
    const found = listed.items.find((t: any) => t.id === standalone.id);
    expect(found).toBeTruthy();
    expect(found.project_id).toBeNull();
    expect(found.estimate_minutes).toBe(90);
    expect(found.sprint_name || found.effective_sprint_id).toBeTruthy();
  });

  it("creates a project-backed task from the sprint with optional milestone default", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const t = await createTask(fx.owner, {
      project_id: w.project.id,
      sprint_id: w.sprint.id,
      title: "From sprint into project",
      estimate_minutes: 60,
    });
    expect(t.project_id).toBe(w.project.id);
    expect(t.milestone_id).toBeTruthy();
    expect(t.sprint_id).toBe(w.sprint.id);
    expect(t.key).toMatch(new RegExp(`^${w.project.key_prefix}-\\d{3}$`));

    const listed = await listTasks(pool(), fx.owner, { sprint_id: w.sprint.id, limit: "100" });
    expect(listed.items.some((x: any) => x.id === t.id)).toBe(true);
  });

  it("attaches a standalone task to a project in the same sprint", async () => {
    const fx = await fixture();
    const w = await world(fx);
    let t = await createTask(fx.owner, { sprint_id: w.sprint.id, title: "Later attach me" });
    expect(t.project_id).toBeNull();
    t = await attachTaskToProject(fx.owner, t.id, {
      expected_version: t.version,
      project_id: w.project.id,
      milestone_id: w.milestone.id,
    });
    expect(t.project_id).toBe(w.project.id);
    expect(t.milestone_id).toBe(w.milestone.id);
    expect(t.sprint_id).toBe(w.sprint.id);
  });

  it("suggests projects by title within the sprint", async () => {
    const fx = await fixture();
    const w = await world(fx, { prefix: "SG" });
    const r = await suggestProjectsForTask(pool(), fx.owner, { q: "People", sprint_id: w.sprint.id });
    expect(r.projects.some((p: any) => p.id === w.project.id)).toBe(true);
  });

  it("sets parent_task_id on create and update within the same sprint", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const parent = await createTask(fx.owner, { sprint_id: w.sprint.id, title: "Parent epic" });
    const child = await createTask(fx.owner, {
      sprint_id: w.sprint.id,
      title: "Child story",
      parent_task_id: parent.id,
      estimate_minutes: 30,
    });
    expect(child.parent_task_id).toBe(parent.id);

    const listed = await listTasks(pool(), fx.owner, { sprint_id: w.sprint.id, limit: "100" });
    const row = listed.items.find((x: any) => x.id === child.id);
    expect(row?.parent_task_id).toBe(parent.id);
    expect(row?.parent_task_title).toBe("Parent epic");

    const cleared = await updateTask(fx.owner, child.id, {
      expected_version: child.version,
      parent_task_id: null,
    });
    expect(cleared.parent_task_id).toBeNull();
  });

  it("lets assignees see only their own sprint tasks (admins see all)", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const mine = await createTask(fx.owner, {
      sprint_id: w.sprint.id,
      title: "Engineer owned",
      assignee_id: fx.engineer.id,
      priority: 3,
    });
    const theirs = await createTask(fx.owner, {
      sprint_id: w.sprint.id,
      title: "Owner owned",
      assignee_id: fx.owner.id,
      priority: 3,
    });

    const asAdmin = await listTasks(pool(), fx.owner, { sprint_id: w.sprint.id, limit: "100" });
    expect(asAdmin.items.some((t: any) => t.id === mine.id)).toBe(true);
    expect(asAdmin.items.some((t: any) => t.id === theirs.id)).toBe(true);

    const asAssignee = await listTasks(pool(), fx.engineer, { sprint_id: w.sprint.id, limit: "100" });
    expect(asAssignee.items.some((t: any) => t.id === mine.id)).toBe(true);
    expect(asAssignee.items.some((t: any) => t.id === theirs.id)).toBe(false);
  });

  it("rejects creating a task with neither project nor sprint", async () => {
    const fx = await fixture();
    const e = await rejects(createTask(fx.owner, { title: "Orphan board task" }));
    expect(e.status).toBe(422);
  });

  it("rejects attaching to a project in a different sprint", async () => {
    const fx = await fixture();
    const a = await world(fx, { prefix: "A1" });
    // Only one Current sprint is allowed — park A, create B as current, then park B and restore A.
    await pool().query(`update sprints set status='planning' where id=$1`, [a.sprint.id]);
    const b = await world(fx, { prefix: "B1" });
    await pool().query(`update sprints set status='planning' where id=$1`, [b.sprint.id]);
    await pool().query(`update sprints set status='current' where id=$1`, [a.sprint.id]);
    const t = await createTask(fx.owner, { sprint_id: a.sprint.id, title: "Stay in A" });
    const e = await rejects(
      attachTaskToProject(fx.owner, t.id, {
        expected_version: t.version,
        project_id: b.project.id,
      }),
    );
    expect(e.status).toBe(422);
  });
});

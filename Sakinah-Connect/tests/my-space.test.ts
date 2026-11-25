import { describe, expect, it } from "vitest";
import { fixture, makeTask, world } from "./helpers";
import {
  createPersonalNote,
  createPersonalProject,
  createPersonalTask,
  getPersonalNote,
  getPersonalProject,
  linkWorkspaceTask,
  listMySpaceTasks,
  listPersonalNotes,
  listPersonalProjects,
  updatePersonalNote,
  updatePersonalProject,
} from "@/lib/server/services/my-space";
import { AppError } from "@/lib/server/errors";

describe("My Space owner isolation + notes save", () => {
  it("keeps personal projects, tasks, and notes private to the owner", async () => {
    const a = await fixture();
    const b = await fixture();

    const project = await createPersonalProject(a.engineer, { name: "Atelier A", purpose: "Private" });
    const note = await createPersonalNote(a.engineer, { title: "Draft" });
    const task = await createPersonalTask(a.engineer, {
      title: "Personal chore",
      personal_project_id: project.id,
    });

    const listed = await listPersonalProjects(a.engineer);
    expect(listed.items.some((p) => p.id === project.id)).toBe(true);

    const otherList = await listPersonalProjects(b.engineer);
    expect(otherList.items.some((p) => p.id === project.id)).toBe(false);

    await expect(getPersonalProject(b.engineer, project.id)).rejects.toMatchObject({ status: 404 });
    await expect(getPersonalNote(b.engineer, note.id)).rejects.toMatchObject({ status: 404 });

    const notes = await listPersonalNotes(a.engineer);
    expect(notes.items.some((n) => n.id === note.id)).toBe(true);

    const feed = await listMySpaceTasks(a.engineer, { tab: "personal" });
    expect(feed.items.some((t: any) => t.id === task.id && t.source === "personal")).toBe(true);

    const foreignFeed = await listMySpaceTasks(b.engineer, { tab: "personal" });
    expect(foreignFeed.items.some((t: any) => t.id === task.id)).toBe(false);
  });

  it("saves personal note documents with optimistic versioning", async () => {
    const fx = await fixture();
    const note = await createPersonalNote(fx.engineer, { title: "Spec" });
    const doc = {
      type: "doc" as const,
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hello My Space" }] }],
    };
    const updated = await updatePersonalNote(fx.engineer, note.id, {
      expected_version: note.version,
      notes_doc: doc,
      title: "Spec v2",
    });
    expect(updated.version).toBe(note.version + 1);
    expect(updated.title).toBe("Spec v2");
    expect(updated.notes_doc).toMatchObject(doc);

    await expect(
      updatePersonalNote(fx.engineer, note.id, {
        expected_version: note.version,
        title: "stale",
      }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("links only assigned workspace tasks into a personal project", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const assigned = await makeTask(fx, w);
    const project = await createPersonalProject(fx.engineer, { name: "Focus" });

    const linked = await linkWorkspaceTask(fx.engineer, project.id, { workspace_task_id: assigned.id });
    expect(linked.linked_tasks.some((t: any) => t.id === assigned.id)).toBe(true);

    // Owner is not the assignee of a freshly created owner-only attempt: create another member's task
    // by assigning to owner instead of engineer — engineer must not link it.
    const other = await makeTask(fx, w, { assignee_id: fx.owner.id, title: "Owner task" });
    await expect(
      linkWorkspaceTask(fx.engineer, project.id, { workspace_task_id: other.id }),
    ).rejects.toMatchObject({ status: 403 });

    // Notes on personal project save
    const withNotes = await updatePersonalProject(fx.engineer, project.id, {
      expected_version: linked.project.version,
      notes_doc: {
        type: "doc",
        content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Plan" }] }],
      },
    });
    expect(withNotes.project.version).toBeGreaterThan(linked.project.version);
  });
});

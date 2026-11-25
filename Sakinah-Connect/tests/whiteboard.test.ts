import { describe, it, expect } from "vitest";
import { pool, one } from "@/lib/server/db";
import {
  listWhiteboards,
  getWhiteboard,
  createWhiteboard,
  updateWhiteboard,
  deleteWhiteboard,
} from "@/lib/server/services/whiteboards";
import { createDepartment, setDepartmentAdmin } from "@/lib/server/services/departments";
import { createTask } from "@/lib/server/services/tasks";
import { hashPassword, rowToActor } from "@/lib/server/auth";
import { fixture, rejects, world, TEST_PASSWORD } from "./helpers";

describe("task whiteboard", () => {
  it("creates named boards, saves scenes, renames, and deletes", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const task = await createTask(fx.owner, {
      project_id: w.project.id,
      milestone_id: w.milestone.id,
      title: "Sketch auth flow",
      expected_result: "Diagram exists",
      assignee_id: fx.engineer.id,
      use_expected_as_check: true,
    });

    const empty = await listWhiteboards(fx.owner, task.id);
    expect(empty.items).toHaveLength(0);
    expect(empty.can_edit).toBe(true);

    const board = await createWhiteboard(fx.owner, task.id, { name: "Auth flow" });
    expect(board.name).toBe("Auth flow");
    expect(board.version).toBe(1);
    expect(Array.isArray((board.scene as any).elements)).toBe(true);

    const listed = await listWhiteboards(fx.owner, task.id);
    expect(listed.items.map((b) => b.name)).toEqual(["Auth flow"]);

    const loaded = await getWhiteboard(fx.owner, task.id, board.id);
    expect(loaded.id).toBe(board.id);

    const saved = await updateWhiteboard(fx.owner, task.id, board.id, {
      expected_version: 1,
      scene: {
        type: "excalidraw",
        version: 2,
        source: "sakinah-connect",
        elements: [{ id: "a", type: "rectangle", x: 0, y: 0, width: 40, height: 20 }],
        appState: { viewBackgroundColor: "#ffffff" },
        files: {},
      },
    });
    expect(saved.version).toBe(2);
    expect((saved.scene as any).elements).toHaveLength(1);

    const stale = await rejects(
      updateWhiteboard(fx.engineer, task.id, board.id, {
        expected_version: 1,
        scene: { type: "excalidraw", elements: [], appState: {}, files: {} },
      }),
    );
    expect(stale.code).toBe("conflict");

    const renamed = await updateWhiteboard(fx.owner, task.id, board.id, {
      expected_version: 2,
      name: "Login diagram",
    });
    expect(renamed.name).toBe("Login diagram");
    expect(renamed.version).toBe(3);

    const dup = await rejects(createWhiteboard(fx.owner, task.id, { name: "login diagram" }));
    expect(dup.code === "duplicate_name" || dup.status === 409).toBe(true);

    await deleteWhiteboard(fx.owner, task.id, board.id);
    const after = await listWhiteboards(fx.owner, task.id);
    expect(after.items).toHaveLength(0);
  });

  it("hides boards from outsiders and blocks edits when sprint is closed", async () => {
    const fx = await fixture();
    const w = await world(fx);
    const task = await createTask(fx.owner, {
      project_id: w.project.id,
      milestone_id: w.milestone.id,
      title: "Private sketch",
      expected_result: "ok",
      assignee_id: fx.engineer.id,
      use_expected_as_check: true,
    });
    const board = await createWhiteboard(fx.owner, task.id, { name: "Private" });

    const outsiderRow = await one(
      pool(),
      `insert into members (workspace_id, display_name, email, role, state, password_hash)
       values ($1,'Outsider',$2,'employee','active',$3) returning *`,
      [fx.workspaceId, `out-${Date.now()}@test.local`, await hashPassword(TEST_PASSWORD)],
    );
    const outsiderDept = await createDepartment(fx.owner, { name: "Other Dept" });
    await setDepartmentAdmin(fx.owner, outsiderDept.id, outsiderRow.id, true);
    const outsider = rowToActor(outsiderRow);

    const denied = await rejects(listWhiteboards(outsider, task.id));
    expect(denied.status).toBeGreaterThanOrEqual(400);

    await pool().query(`update sprints set status='closed', closed_at=now() where id=$1`, [w.sprint.id]);
    const closedView = await listWhiteboards(fx.owner, task.id);
    expect(closedView.can_edit).toBe(false);

    const blocked = await rejects(
      updateWhiteboard(fx.owner, task.id, board.id, {
        expected_version: board.version,
        scene: { type: "excalidraw", elements: [], appState: {}, files: {} },
      }),
    );
    expect(blocked.code === "sprint_closed" || blocked.status === 403).toBe(true);
  });
});

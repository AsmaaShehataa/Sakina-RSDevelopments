import { describe, it, expect } from "vitest";
import { pool, q } from "@/lib/server/db";
import { loadSampleData, removeSampleData, sampleStatus } from "@/lib/server/services/sample";
import { listProjects, listTasks, recentComments, todaySummary } from "@/lib/server/readmodels";
import { fixture, rejects } from "./helpers";

describe("Sample workspace data", () => {
  it("matches the PRD fixture counts and is removable and reloadable", async () => {
    const fx = await fixture();
    expect((await rejects(loadSampleData(fx.engineer))).status).toBe(403);
    await loadSampleData(fx.owner);
    expect((await rejects(loadSampleData(fx.owner))).code).toBe("sample_loaded");

    const all = await listTasks(pool(), fx.owner, { limit: "200" });
    expect(all.total).toBe(19);
    expect(all.stage_counts).toMatchObject({ successfully_done: 8, ready_for_review: 3, in_review: 1, in_progress: 5, needs_changes: 2, todo: 0 });

    const projects = await listProjects(pool(), fx.owner, {});
    const by = Object.fromEntries(projects.items.map((p: any) => [p.name, p]));
    expect([by["People / HR"].task_approved, by["People / HR"].task_total]).toEqual([4, 8]);
    expect([by["Collections"].task_approved, by["Collections"].task_total]).toEqual([3, 6]);
    expect([by["Lead intake automation"].task_approved, by["Lead intake automation"].task_total]).toEqual([1, 5]);
    expect(by["Employee portal"]).toMatchObject({ status: "planned", milestone_count: 0, task_total: 0 });
    expect(projects.counts).toMatchObject({ software: 3, automation: 3, total: 6 });

    const today = await todaySummary(pool(), fx.owner);
    expect(today.counts).toMatchObject({ ready_for_review: 3, in_review: 1, in_progress: 5, needs_changes: 2 });
    expect(today.needs_attention.some((t: any) => t.overdue)).toBe(true);
    expect(today.needs_attention.some((t: any) => t.has_blocker)).toBe(true);
    expect((await recentComments(pool(), fx.engineer, { limit: 3 })).total).toBeGreaterThan(3);
    expect((await recentComments(pool(), fx.owner, { limit: 3 })).total).toBeGreaterThan(3);

    const ready = all.items.find((t: any) => t.title === "Attendance import preview");
    expect(ready).toMatchObject({ key: "HR-005", stage: "ready_for_review", sub_done: 5, sub_total: 5 });
    const partial = all.items.find((t: any) => t.title === "Import error report");
    expect([partial.sub_done, partial.sub_total]).toEqual([1, 3]);

    await removeSampleData(fx.owner);
    expect((await listTasks(pool(), fx.owner, {})).total).toBe(0);
    expect((await sampleStatus(fx.owner)).loaded).toBe(false);
    await loadSampleData(fx.owner); // restores the same records
    expect((await listTasks(pool(), fx.owner, {})).total).toBe(19);
    expect((await q(pool(), `select 1 from projects where workspace_id=$1 and is_sample`, [fx.workspaceId])).length).toBe(6);
  });
});

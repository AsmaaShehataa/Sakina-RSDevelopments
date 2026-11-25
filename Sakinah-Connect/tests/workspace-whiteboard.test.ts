import { describe, it, expect } from "vitest";
import {
  listWorkspaceWhiteboards,
  getWorkspaceWhiteboard,
  createWorkspaceWhiteboard,
  updateWorkspaceWhiteboard,
  renameWorkspaceWhiteboard,
  deleteWorkspaceWhiteboard,
  duplicateWorkspaceWhiteboard,
  favoriteWorkspaceWhiteboard,
  unfavoriteWorkspaceWhiteboard,
} from "@/lib/server/services/workspace-whiteboards";
import { fixture, rejects } from "./helpers";

describe("workspace whiteboard", () => {
  it("creates blank and template boards, lists, favorites, saves, and deletes", async () => {
    const fx = await fixture();

    const blank = await createWorkspaceWhiteboard(fx.owner, { name: "Blank Board" });
    expect(blank.name).toBe("Blank Board");
    expect(blank.version).toBe(1);
    expect(blank.template_key).toBeNull();
    expect(Array.isArray((blank.scene as any).elements)).toBe(true);

    const templated = await createWorkspaceWhiteboard(fx.owner, { template_key: "org_chart" });
    expect(templated.template_key).toBe("org_chart");
    expect(templated.name).toBe("Organizational Chart");
    expect(((templated.scene as any).elements as any[]).length).toBeGreaterThan(0);

    const listed = await listWorkspaceWhiteboards(fx.owner, { scope: "all", sort: "name" });
    expect(listed.items.map((b) => b.name).sort()).toEqual(["Blank Board", "Organizational Chart"].sort());
    expect(listed.templates).toHaveLength(3);
    expect(listed.recents.length).toBeGreaterThanOrEqual(2);

    await favoriteWorkspaceWhiteboard(fx.owner, blank.id);
    const favListed = await listWorkspaceWhiteboards(fx.owner, { favorites: "1" });
    expect(favListed.items.map((b) => b.id)).toContain(blank.id);
    expect(favListed.favorites.map((b) => b.id)).toContain(blank.id);

    const mine = await listWorkspaceWhiteboards(fx.owner, { scope: "mine" });
    expect(mine.items.every((b) => b.created_by === fx.owner.id)).toBe(true);

    const saved = await updateWorkspaceWhiteboard(fx.owner, blank.id, {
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
      updateWorkspaceWhiteboard(fx.owner, blank.id, {
        expected_version: 1,
        scene: { type: "excalidraw", elements: [], appState: {}, files: {} },
      }),
    );
    expect(stale.code).toBe("conflict");

    const renamed = await renameWorkspaceWhiteboard(fx.owner, blank.id, { name: "Renamed Board" });
    expect(renamed.name).toBe("Renamed Board");

    const loaded = await getWorkspaceWhiteboard(fx.owner, blank.id);
    expect(loaded.name).toBe("Renamed Board");
    expect(loaded.favorited).toBe(true);

    await unfavoriteWorkspaceWhiteboard(fx.owner, blank.id);
    const afterUnfav = await getWorkspaceWhiteboard(fx.owner, blank.id);
    expect(afterUnfav.favorited).toBe(false);

    const duped = await duplicateWorkspaceWhiteboard(fx.owner, blank.id);
    expect(duped.id).not.toBe(blank.id);
    expect(duped.name).toContain("copy");

    await deleteWorkspaceWhiteboard(fx.owner, blank.id);
    const after = await listWorkspaceWhiteboards(fx.owner, {});
    expect(after.items.find((b) => b.id === blank.id)).toBeUndefined();
    expect(after.items.find((b) => b.id === duped.id)?.name).toContain("copy");
  });

  it("rejects duplicate names case-insensitively on rename", async () => {
    const fx = await fixture();
    const a = await createWorkspaceWhiteboard(fx.owner, { name: "Alpha" });
    await createWorkspaceWhiteboard(fx.owner, { name: "Beta" });
    const dup = await rejects(renameWorkspaceWhiteboard(fx.owner, a.id, { name: "beta" }));
    expect(dup.code === "duplicate_name" || dup.status === 409).toBe(true);
  });
});

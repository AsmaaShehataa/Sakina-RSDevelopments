import { describe, expect, it } from "vitest";
import { resolveSettingsLocation, settingsHref } from "@/lib/client/settings-nav";
import { homePathForRole } from "@/lib/shared/roles";

describe("settings deep links", () => {
  it("defaults to General settings", () => {
    expect(resolveSettingsLocation(null, null, true)).toEqual({ tab: "general", section: "" });
    expect(resolveSettingsLocation("general", "account", false)).toEqual({ tab: "general", section: "account" });
  });
  it("opens Admin settings sections for Super Admins", () => {
    expect(resolveSettingsLocation("admin", null, true)).toEqual({ tab: "admin", section: "overview" });
    expect(resolveSettingsLocation("admin", "members", true)).toEqual({ tab: "admin", section: "members" });
    expect(resolveSettingsLocation("admin", "nope", true)).toEqual({ tab: "admin", section: "overview" });
  });
  it("never shows Admin settings to non-admins", () => {
    expect(resolveSettingsLocation("admin", "members", false)).toEqual({ tab: "general", section: "" });
    expect(resolveSettingsLocation("members", null, false)).toEqual({ tab: "general", section: "" });
  });
  it("maps legacy ?tab= links", () => {
    expect(resolveSettingsLocation("members", null, true)).toEqual({ tab: "admin", section: "members" });
    expect(resolveSettingsLocation("workspace", null, true)).toEqual({ tab: "admin", section: "workspace" });
    expect(resolveSettingsLocation("deleted", null, true)).toEqual({ tab: "admin", section: "deleted" });
    expect(resolveSettingsLocation("account", null, false)).toEqual({ tab: "general", section: "account" });
  });
  it("builds hrefs", () => {
    expect(settingsHref("admin", "departments")).toBe("/settings?tab=admin&section=departments");
    expect(settingsHref("general")).toBe("/settings?tab=general");
  });
});

describe("home path", () => {
  it("sends every role to /today now that /admin is gone", () => {
    expect(homePathForRole("super_admin")).toBe("/today");
    expect(homePathForRole("manager")).toBe("/today");
    expect(homePathForRole("employee")).toBe("/today");
  });
});

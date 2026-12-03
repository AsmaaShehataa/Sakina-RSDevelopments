// Settings deep links: /settings?tab=general|admin&section=...
// Legacy links (/settings?tab=workspace|members|deleted|account) still resolve to their new home.
export type SettingsTab = "general" | "admin";
export const GENERAL_SECTIONS = ["appearance", "language", "account"] as const;
export const ADMIN_SECTIONS = ["overview", "departments", "workspace", "members", "deleted"] as const;
export type GeneralSection = (typeof GENERAL_SECTIONS)[number];
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

const LEGACY_TABS: Record<string, { tab: SettingsTab; section: string }> = {
  workspace: { tab: "admin", section: "workspace" },
  members: { tab: "admin", section: "members" },
  deleted: { tab: "admin", section: "deleted" },
  departments: { tab: "admin", section: "departments" },
  overview: { tab: "admin", section: "overview" },
  account: { tab: "general", section: "account" },
  appearance: { tab: "general", section: "appearance" },
  language: { tab: "general", section: "language" },
};

export function resolveSettingsLocation(
  tabParam: string | null | undefined,
  sectionParam: string | null | undefined,
  isAdmin: boolean,
): { tab: SettingsTab; section: string } {
  let tab: SettingsTab = "general";
  let section = sectionParam ?? "";
  if (tabParam === "admin") tab = "admin";
  else if (tabParam && LEGACY_TABS[tabParam]) {
    tab = LEGACY_TABS[tabParam].tab;
    section = LEGACY_TABS[tabParam].section;
  }
  if (tab === "admin" && !isAdmin) return { tab: "general", section: "" };
  if (tab === "admin") {
    return { tab, section: (ADMIN_SECTIONS as readonly string[]).includes(section) ? section : "overview" };
  }
  return { tab, section: (GENERAL_SECTIONS as readonly string[]).includes(section) ? section : "" };
}

export function settingsHref(tab: SettingsTab, section?: string): string {
  const q = new URLSearchParams({ tab });
  if (section) q.set("section", section);
  return `/settings?${q.toString()}`;
}

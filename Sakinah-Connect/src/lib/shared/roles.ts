import type { Role } from "./constants";

/** Company-wide Super Admin only. Manager no longer grants global power. */
export function isSuperAdmin(role: Role | string): boolean {
  return role === "super_admin";
}

/** @deprecated Do not use for domain authorization — scoped membership only. */
export function isAdminRole(role: Role | string): boolean {
  return role === "super_admin";
}

export function isEmployeeRole(role: Role | string): boolean {
  return role === "employee" || role === "manager";
}

/** @deprecated Review eligibility is project-scoped via authz. */
export function canReviewStages(role: Role | string): boolean {
  return role === "super_admin";
}

export function canManageWorkspace(role: Role | string): boolean {
  return role === "super_admin";
}

export function canLoadSampleData(role: Role | string): boolean {
  return role === "super_admin";
}

export function canManageMembers(role: Role | string): boolean {
  return role === "super_admin";
}

export function canAssignRoles(role: Role | string): boolean {
  return role === "super_admin";
}

export function isProtectedAdmin(role: Role | string, isProtected?: boolean): boolean {
  return role === "super_admin" || !!isProtected;
}

/** Roles a Super Admin may assign to others (workspace account role only). */
export const ASSIGNABLE_ROLES = ["employee", "manager", "super_admin"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export function homePathForRole(role: Role | string): string {
  // The standalone /admin page was removed; everyone lands on Today. Admin tools live in /settings?tab=admin.
  void role;
  return "/today";
}

export const ROLE_RANK: Record<string, number> = {
  super_admin: 3,
  manager: 1,
  employee: 1,
};

import type { Role } from "./constants";

/** Admin console (workspace oversight). */
export function isAdminRole(role: Role): boolean {
  return role === "super_admin" || role === "manager";
}

/** User / employee console. */
export function isEmployeeRole(role: Role): boolean {
  return role === "employee";
}

/** Final review stages: In Review / Needs Changes / Approved. */
export function canReviewStages(role: Role): boolean {
  return role === "super_admin" || role === "manager";
}

/** Workspace settings, sample data, Super Admin recovery. */
export function canManageWorkspace(role: Role): boolean {
  return role === "super_admin" || role === "manager";
}

export function canLoadSampleData(role: Role): boolean {
  return role === "super_admin";
}

/** Create / deactivate members and prepare access links. */
export function canManageMembers(role: Role): boolean {
  return role === "super_admin" || role === "manager";
}

/** Assign Manager or Employee (never Super Admin). */
export function canAssignRoles(role: Role): boolean {
  return role === "super_admin";
}

export function isProtectedAdmin(role: Role, isProtected?: boolean): boolean {
  return role === "super_admin" || !!isProtected;
}

/** Roles a Super Admin may assign to others. */
export const ASSIGNABLE_ROLES = ["manager", "employee"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export function homePathForRole(role: Role): string {
  return isAdminRole(role) ? "/admin" : "/today";
}

export const ROLE_RANK: Record<Role, number> = {
  super_admin: 3,
  manager: 2,
  employee: 1,
};

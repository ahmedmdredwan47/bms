export const COMPANY_ROLES = ["OWNER", "ADMIN", "MANAGER", "STAFF"] as const;

export type CompanyRole = (typeof COMPANY_ROLES)[number];

export const COMPANY_PERMISSIONS = [
  "company:read",
  "company:update",
  "company:archive",
  "company:transfer_ownership",
  "branch:read",
  "branch:create",
  "branch:update",
  "branch:deactivate",
  "member:read",
  "member:invite",
  "member:update_role",
  "member:update_branches",
  "member:remove",
  "audit:read",
  "operations:read",
  "operations:write",
  "operations:approve",
  "operations:archive",
  "inventory:adjust",
  "inventory:transfer",
  "accounting:read",
  "accounting:post",
  "accounting:manage",
] as const;

export type CompanyPermission = (typeof COMPANY_PERMISSIONS)[number];

const ROLE_RANK: Record<CompanyRole, number> = {
  OWNER: 4,
  ADMIN: 3,
  MANAGER: 2,
  STAFF: 1,
};

const ROLE_PERMISSIONS: Record<CompanyRole, ReadonlySet<CompanyPermission>> = {
  OWNER: new Set(COMPANY_PERMISSIONS),
  ADMIN: new Set([
    "company:read",
    "company:update",
    "branch:read",
    "branch:create",
    "branch:update",
    "branch:deactivate",
    "member:read",
    "member:invite",
    "member:update_role",
    "member:update_branches",
    "member:remove",
    "audit:read",
    "operations:read",
    "operations:write",
    "operations:approve",
    "operations:archive",
    "inventory:adjust",
    "inventory:transfer",
    "accounting:read",
    "accounting:post",
    "accounting:manage",
  ]),
  MANAGER: new Set([
    "company:read",
    "branch:read",
    "member:read",
    "member:invite",
    "operations:read",
    "operations:write",
    "operations:approve",
    "operations:archive",
    "inventory:adjust",
    "inventory:transfer",
    "accounting:read",
    "accounting:post",
  ]),
  STAFF: new Set(["company:read", "branch:read", "operations:read", "operations:write"]),
};

export interface CompanyRoleMetadata {
  role: CompanyRole;
  label: string;
  summary: string;
  capabilities: readonly string[];
}

export const COMPANY_ROLE_METADATA: Record<CompanyRole, CompanyRoleMetadata> = {
  OWNER: {
    role: "OWNER",
    label: "Owner",
    summary:
      "Unrestricted control over the company, billing identity, branches, and team.",
    capabilities: [
      "Manage company profile, currency, timezone, and archive state",
      "Create, edit, and deactivate branches",
      "Invite, promote, demote, and remove any member including Admins",
      "View audit logs and approve all operational records",
    ],
  },
  ADMIN: {
    role: "ADMIN",
    label: "Admin",
    summary: "Operational and workspace administrator with branch and member controls.",
    capabilities: [
      "Update company profile, address, currency, and timezone",
      "Create, edit, and deactivate branches",
      "Invite and manage Admins, Managers, and Staff",
      "View audit logs and approve operational records",
    ],
  },
  MANAGER: {
    role: "MANAGER",
    label: "Manager",
    summary: "Branch and operations lead with approval rights and staff onboarding.",
    capabilities: [
      "View company profile, branches, and team directory",
      "Invite Staff members to accessible branches",
      "Create and approve orders, expenses, inventory, and customers",
    ],
  },
  STAFF: {
    role: "STAFF",
    label: "Staff",
    summary: "Day-to-day operational access scoped to assigned company branches.",
    capabilities: [
      "View company profile and assigned branches",
      "Create and view orders, inventory, expenses, and customers",
      "Manage personal user profile and active sessions",
    ],
  },
};

export function hasCompanyPermission(
  role: CompanyRole,
  permission: CompanyPermission
): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function getCompanyPermissionsForRole(role: CompanyRole): CompanyPermission[] {
  return Array.from(ROLE_PERMISSIONS[role]);
}

export function hasMinimumCompanyRole(
  role: CompanyRole,
  minimumRole: CompanyRole
): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimumRole];
}

export function getAssignableRoles(actorRole: CompanyRole): CompanyRole[] {
  switch (actorRole) {
    case "OWNER":
      return ["OWNER", "ADMIN", "MANAGER", "STAFF"];
    case "ADMIN":
      return ["ADMIN", "MANAGER", "STAFF"];
    case "MANAGER":
      return ["STAFF"];
    case "STAFF":
      return [];
  }
}

export function canAssignCompanyRole(
  actorRole: CompanyRole,
  targetRole: CompanyRole
): boolean {
  return getAssignableRoles(actorRole).includes(targetRole);
}

/**
 * Enforces non-escalation and role hierarchy when updating or removing an existing member.
 * Last-owner protection is enforced transactionally in the service layer.
 */
export function canManageCompanyMember(
  actorRole: CompanyRole,
  targetCurrentRole: CompanyRole,
  nextRole?: CompanyRole
): boolean {
  if (actorRole !== "OWNER" && actorRole !== "ADMIN") {
    return false;
  }

  if (actorRole === "ADMIN" && targetCurrentRole === "OWNER") {
    return false;
  }

  if (nextRole && !canAssignCompanyRole(actorRole, nextRole)) {
    return false;
  }

  return true;
}

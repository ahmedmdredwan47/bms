import { describe, expect, it } from "vitest";
import {
  canAssignCompanyRole,
  canManageCompanyMember,
  COMPANY_ROLES,
  getAssignableRoles,
  getCompanyPermissionsForRole,
  hasCompanyPermission,
  hasMinimumCompanyRole,
} from "@/lib/rbac";

describe("Company RBAC matrix", () => {
  it("grants full permissions to OWNER", () => {
    expect(hasCompanyPermission("OWNER", "company:archive")).toBe(true);
    expect(hasCompanyPermission("OWNER", "company:transfer_ownership")).toBe(true);
    expect(hasCompanyPermission("OWNER", "company:update")).toBe(true);
    expect(hasCompanyPermission("OWNER", "branch:create")).toBe(true);
    expect(hasCompanyPermission("OWNER", "member:update_role")).toBe(true);
    expect(hasCompanyPermission("OWNER", "audit:read")).toBe(true);
    expect(hasCompanyPermission("OWNER", "operations:archive")).toBe(true);
  });

  it("grants administrative permissions to ADMIN without owner-only archive/transfer rights", () => {
    expect(hasCompanyPermission("ADMIN", "company:update")).toBe(true);
    expect(hasCompanyPermission("ADMIN", "branch:create")).toBe(true);
    expect(hasCompanyPermission("ADMIN", "branch:update")).toBe(true);
    expect(hasCompanyPermission("ADMIN", "member:invite")).toBe(true);
    expect(hasCompanyPermission("ADMIN", "member:update_role")).toBe(true);
    expect(hasCompanyPermission("ADMIN", "audit:read")).toBe(true);
    expect(hasCompanyPermission("ADMIN", "operations:archive")).toBe(true);
    expect(hasCompanyPermission("ADMIN", "company:archive")).toBe(false);
    expect(hasCompanyPermission("ADMIN", "company:transfer_ownership")).toBe(false);
  });

  it("restricts MANAGER to operational approvals, member reads, and staff invites", () => {
    expect(hasCompanyPermission("MANAGER", "operations:approve")).toBe(true);
    expect(hasCompanyPermission("MANAGER", "operations:archive")).toBe(true);
    expect(hasCompanyPermission("MANAGER", "member:read")).toBe(true);
    expect(hasCompanyPermission("MANAGER", "member:invite")).toBe(true);
    expect(hasCompanyPermission("MANAGER", "company:update")).toBe(false);
    expect(hasCompanyPermission("MANAGER", "branch:create")).toBe(false);
    expect(hasCompanyPermission("MANAGER", "member:update_role")).toBe(false);
    expect(hasCompanyPermission("MANAGER", "audit:read")).toBe(false);
  });

  it("restricts STAFF to day-to-day operational read/write only", () => {
    expect(hasCompanyPermission("STAFF", "company:read")).toBe(true);
    expect(hasCompanyPermission("STAFF", "branch:read")).toBe(true);
    expect(hasCompanyPermission("STAFF", "operations:read")).toBe(true);
    expect(hasCompanyPermission("STAFF", "operations:write")).toBe(true);
    expect(hasCompanyPermission("STAFF", "operations:approve")).toBe(false);
    expect(hasCompanyPermission("STAFF", "operations:archive")).toBe(false);
    expect(hasCompanyPermission("STAFF", "member:read")).toBe(false);
    expect(hasCompanyPermission("STAFF", "member:invite")).toBe(false);
    expect(hasCompanyPermission("STAFF", "company:update")).toBe(false);
    expect(getCompanyPermissionsForRole("STAFF")).toHaveLength(4);
  });

  it("enforces role hierarchy and prevents privilege escalation", () => {
    expect(hasMinimumCompanyRole("OWNER", "ADMIN")).toBe(true);
    expect(hasMinimumCompanyRole("MANAGER", "ADMIN")).toBe(false);

    expect(getAssignableRoles("OWNER")).toEqual(COMPANY_ROLES);
    expect(getAssignableRoles("ADMIN")).toEqual(["ADMIN", "MANAGER", "STAFF"]);
    expect(getAssignableRoles("MANAGER")).toEqual(["STAFF"]);
    expect(getAssignableRoles("STAFF")).toEqual([]);

    expect(canAssignCompanyRole("ADMIN", "OWNER")).toBe(false);
    expect(canAssignCompanyRole("MANAGER", "ADMIN")).toBe(false);
    expect(canAssignCompanyRole("MANAGER", "STAFF")).toBe(true);

    expect(canManageCompanyMember("ADMIN", "OWNER", "STAFF")).toBe(false);
    expect(canManageCompanyMember("ADMIN", "STAFF", "OWNER")).toBe(false);
    expect(canManageCompanyMember("ADMIN", "STAFF", "MANAGER")).toBe(true);
    expect(canManageCompanyMember("OWNER", "ADMIN", "OWNER")).toBe(true);
    expect(canManageCompanyMember("MANAGER", "STAFF", "STAFF")).toBe(false);
  });
});

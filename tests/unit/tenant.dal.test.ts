import { describe, expect, it, vi } from "vitest";
import {
  canMemberAccessBranch,
  getUserWorkspaceContext,
  requireBranchInCompany,
  requireCompanyMembership,
  requireCompanyPermission,
  TenantAuthorizationError,
  type TenantDalClient,
  type VerifiedMembershipRecord,
} from "@/lib/auth/tenant";

function makeMembership(
  overrides?: Partial<VerifiedMembershipRecord>
): VerifiedMembershipRecord {
  return {
    id: "mem_1",
    userId: "usr_1",
    companyId: "comp_a",
    role: "MANAGER",
    status: "ACTIVE",
    defaultBranchId: "br_a1",
    allBranches: false,
    isDefault: true,
    company: {
      id: "comp_a",
      name: "Company A",
      slug: "company-a",
      isActive: true,
      currency: "USD",
      timezone: "UTC",
    },
    branchAssignments: [{ branchId: "br_a1" }],
    ...overrides,
  };
}

describe("Tenant Data Access Layer (isolation & permissions)", () => {
  it("rejects access when user has no membership in requested company", async () => {
    const mockDb: TenantDalClient = {
      companyMembership: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn(),
      },
      branch: { findFirst: vi.fn() },
    };

    await expect(
      requireCompanyMembership("usr_1", "comp_other", mockDb)
    ).rejects.toMatchObject({
      name: "TenantAuthorizationError",
      code: "FORBIDDEN_COMPANY_ACCESS",
      status: 403,
    });
  });

  it("rejects suspended memberships and inactive companies", async () => {
    const suspendedDb: TenantDalClient = {
      companyMembership: {
        findUnique: vi.fn().mockResolvedValue(makeMembership({ status: "SUSPENDED" })),
        findMany: vi.fn(),
      },
      branch: { findFirst: vi.fn() },
    };

    await expect(
      requireCompanyMembership("usr_1", "comp_a", suspendedDb)
    ).rejects.toMatchObject({
      code: "FORBIDDEN_COMPANY_ACCESS",
      status: 403,
    });

    const inactiveCompanyDb: TenantDalClient = {
      companyMembership: {
        findUnique: vi.fn().mockResolvedValue(
          makeMembership({
            company: {
              id: "comp_a",
              name: "Company A",
              slug: "company-a",
              isActive: false,
              currency: "USD",
              timezone: "UTC",
            },
          })
        ),
        findMany: vi.fn(),
      },
      branch: { findFirst: vi.fn() },
    };

    await expect(
      requireCompanyMembership("usr_1", "comp_a", inactiveCompanyDb)
    ).rejects.toBeInstanceOf(TenantAuthorizationError);
  });

  it("enforces role permissions for company-specific operations", async () => {
    const mockDb: TenantDalClient = {
      companyMembership: {
        findUnique: vi.fn().mockResolvedValue(makeMembership({ role: "STAFF" })),
        findMany: vi.fn(),
      },
      branch: { findFirst: vi.fn() },
    };

    await expect(
      requireCompanyPermission("usr_1", "comp_a", "company:update", mockDb)
    ).rejects.toMatchObject({
      code: "FORBIDDEN_PERMISSION",
      status: 403,
    });

    const allowed = await requireCompanyPermission(
      "usr_1",
      "comp_a",
      "operations:write",
      mockDb
    );
    expect(allowed.companyId).toBe("comp_a");
  });

  it("blocks cross-company branch IDOR and restricts unassigned branches", async () => {
    const branchQuery = vi.fn().mockResolvedValue(null);
    const mockDb: TenantDalClient = {
      companyMembership: { findUnique: vi.fn(), findMany: vi.fn() },
      branch: { findFirst: branchQuery },
    };

    const staffMembership = makeMembership({
      role: "STAFF",
      allBranches: false,
      branchAssignments: [{ branchId: "br_a1" }],
    });

    await expect(
      requireBranchInCompany("comp_a", "br_from_comp_b", staffMembership, mockDb)
    ).rejects.toMatchObject({
      code: "BRANCH_NOT_FOUND",
      status: 404,
    });
    expect(branchQuery).toHaveBeenCalledWith({
      where: { id: "br_from_comp_b", companyId: "comp_a" },
      select: expect.any(Object),
    });

    branchQuery.mockResolvedValueOnce({
      id: "br_a2",
      companyId: "comp_a",
      name: "Restricted Branch",
      code: "RES",
      isActive: true,
      isHeadquarters: false,
    });

    await expect(
      requireBranchInCompany("comp_a", "br_a2", staffMembership, mockDb)
    ).rejects.toMatchObject({
      code: "FORBIDDEN_BRANCH_ACCESS",
      status: 403,
    });

    expect(
      canMemberAccessBranch(
        makeMembership({ role: "OWNER", allBranches: false }),
        "br_a2"
      )
    ).toBe(true);
  });

  it("filters workspace context to authorized companies and branches only", async () => {
    const mockDb: TenantDalClient = {
      companyMembership: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([
          {
            id: "mem_1",
            userId: "usr_1",
            companyId: "comp_a",
            role: "STAFF",
            status: "ACTIVE",
            jobTitle: "Coordinator",
            isDefault: true,
            allBranches: false,
            defaultBranchId: "br_a1",
            branchAssignments: [{ branchId: "br_a1" }],
            company: {
              id: "comp_a",
              name: "Company A",
              slug: "company-a",
              legalName: null,
              industry: "Retail",
              logoUrl: null,
              email: null,
              phone: null,
              website: null,
              taxId: null,
              addressLine1: null,
              addressLine2: null,
              city: null,
              state: null,
              postalCode: null,
              country: null,
              currency: "USD",
              timezone: "UTC",
              fiscalYearStartMonth: 1,
              isActive: true,
              onboardingCompletedAt: null,
              branches: [
                {
                  id: "br_a1",
                  companyId: "comp_a",
                  name: "Allowed Branch",
                  code: "ALW",
                  email: null,
                  phone: null,
                  addressLine1: null,
                  addressLine2: null,
                  city: null,
                  state: null,
                  postalCode: null,
                  country: null,
                  timezone: null,
                  isHeadquarters: true,
                  isActive: true,
                },
                {
                  id: "br_a2",
                  companyId: "comp_a",
                  name: "Unassigned Branch",
                  code: "UNA",
                  email: null,
                  phone: null,
                  addressLine1: null,
                  addressLine2: null,
                  city: null,
                  state: null,
                  postalCode: null,
                  country: null,
                  timezone: null,
                  isHeadquarters: false,
                  isActive: true,
                },
              ],
              _count: { memberships: 4 },
            },
          },
        ]),
      },
      branch: { findFirst: vi.fn() },
    };

    const workspace = await getUserWorkspaceContext(
      "usr_1",
      "unauthorized_comp_b",
      "br_a2",
      mockDb
    );

    expect(workspace.companies).toHaveLength(1);
    expect(workspace.activeCompany?.id).toBe("comp_a");
    expect(workspace.activeCompany?.branches.map((b) => b.id)).toEqual(["br_a1"]);
    expect(workspace.activeBranch?.id).toBe("br_a1");
  });
});

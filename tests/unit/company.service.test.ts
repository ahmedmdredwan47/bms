import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";

const tenantMocks = vi.hoisted(() => ({
  requireCompanyMembership: vi.fn(),
  requireCompanyPermission: vi.fn(),
  requireBranchInCompany: vi.fn(),
  canMemberAccessBranch: vi.fn(),
}));

vi.mock("@/lib/auth/tenant", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/tenant")>();
  return {
    ...actual,
    requireCompanyMembership: tenantMocks.requireCompanyMembership,
    requireCompanyPermission: tenantMocks.requireCompanyPermission,
    requireBranchInCompany: tenantMocks.requireBranchInCompany,
    canMemberAccessBranch: tenantMocks.canMemberAccessBranch,
  };
});

import { TenantAuthorizationError } from "@/lib/auth/tenant";
import {
  CompanyServiceError,
  createCompanyBranch,
  createCompanyInvitation,
  createCompanyWithOwner,
  removeCompanyMember,
  switchActiveCompany,
  updateCompanyBranch,
  updateCompanyMember,
} from "@/services/company.service";

describe("Company service (onboarding, branches, RBAC, tenant isolation)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates company, HQ branch, OWNER membership, audit log, and updates active session", async () => {
    const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const auditCreate = vi.fn().mockResolvedValue({ id: "audit_1" });

    const tx = {
      companyMembership: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({
          id: "mem_1",
          role: "OWNER",
          companyId: "comp_1",
          userId: "usr_1",
        }),
      },
      company: {
        create: vi.fn().mockResolvedValue({
          id: "comp_1",
          name: "Acme Trade",
          slug: "acme-trade",
          currency: "EUR",
          timezone: "Europe/Berlin",
        }),
      },
      branch: {
        create: vi.fn().mockResolvedValue({
          id: "br_1",
          companyId: "comp_1",
          name: "Berlin HQ",
          code: "HQ",
          isHeadquarters: true,
        }),
      },
      auditLog: { create: auditCreate },
      session: { updateMany: sessionUpdateMany },
    };

    const prisma = {
      company: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaClient;

    const result = await createCompanyWithOwner(
      "usr_1",
      {
        name: "Acme Trade",
        currency: "EUR",
        timezone: "Europe/Berlin",
        branchName: "Berlin HQ",
        branchCode: "hq",
      },
      { sessionId: "sess_1", prisma }
    );

    expect(result.company.slug).toBe("acme-trade");
    expect(result.membership.role).toBe("OWNER");
    expect(tx.companyMembership.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "usr_1",
          role: "OWNER",
          isDefault: true,
          allBranches: true,
        }),
      })
    );
    expect(sessionUpdateMany).toHaveBeenCalledWith({
      where: { id: "sess_1", userId: "usr_1" },
      data: { activeCompanyId: "comp_1", activeBranchId: "br_1" },
    });
    expect(auditCreate).toHaveBeenCalledTimes(1);
  });

  it("refuses switching active company when user is not an authorized member", async () => {
    tenantMocks.requireCompanyMembership.mockRejectedValueOnce(
      new TenantAuthorizationError("FORBIDDEN_COMPANY_ACCESS", "Forbidden", 403)
    );

    const prisma = {
      session: { updateMany: vi.fn() },
    } as unknown as PrismaClient;

    await expect(
      switchActiveCompany("usr_1", "sess_1", "comp_other", prisma)
    ).rejects.toMatchObject({
      code: "FORBIDDEN_COMPANY_ACCESS",
      status: 403,
    });
    expect(prisma.session.updateMany).not.toHaveBeenCalled();
  });

  it("prevents deactivating the last active branch in a company", async () => {
    tenantMocks.requireCompanyPermission.mockResolvedValueOnce({
      id: "mem_1",
      role: "OWNER",
    });
    tenantMocks.requireBranchInCompany.mockResolvedValueOnce({
      id: "br_1",
      companyId: "comp_1",
    });

    const prisma = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          branch: {
            count: vi.fn().mockResolvedValue(0),
          },
        })
      ),
    } as unknown as PrismaClient;

    await expect(
      updateCompanyBranch(
        "usr_1",
        "comp_1",
        "br_1",
        {
          name: "HQ",
          code: "HQ",
          isActive: false,
          isHeadquarters: true,
        },
        prisma
      )
    ).rejects.toMatchObject({
      code: "CANNOT_DEACTIVATE_LAST_BRANCH",
      status: 400,
    });
  });

  it("prevents Manager from inviting Admin or Owner (privilege escalation)", async () => {
    tenantMocks.requireCompanyPermission.mockResolvedValueOnce({
      id: "mem_mgr",
      role: "MANAGER",
      companyId: "comp_1",
    });

    await expect(
      createCompanyInvitation("usr_mgr", "comp_1", {
        email: "new.admin@company.com",
        role: "ADMIN",
        allBranches: true,
      })
    ).rejects.toMatchObject({
      code: "FORBIDDEN_ROLE_ESCALATION",
      status: 403,
    });
  });

  it("protects the last active Owner from demotion or removal", async () => {
    tenantMocks.requireCompanyPermission.mockResolvedValue({
      id: "mem_owner",
      role: "OWNER",
      companyId: "comp_1",
    });

    const tx = {
      companyMembership: {
        findFirst: vi.fn().mockResolvedValue({
          id: "mem_owner",
          userId: "usr_owner",
          companyId: "comp_1",
          role: "OWNER",
          status: "ACTIVE",
        }),
        count: vi.fn().mockResolvedValue(1),
      },
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaClient;

    await expect(
      updateCompanyMember("usr_owner", "comp_1", "mem_owner", { role: "ADMIN" }, prisma)
    ).rejects.toMatchObject({
      code: "LAST_OWNER_PROTECTED",
      status: 400,
    });

    await expect(
      removeCompanyMember("usr_owner", "comp_1", "mem_owner", prisma)
    ).rejects.toMatchObject({
      code: "LAST_OWNER_PROTECTED",
      status: 400,
    });
  });

  it("prevents Admin from modifying an Owner membership", async () => {
    tenantMocks.requireCompanyPermission.mockResolvedValueOnce({
      id: "mem_admin",
      role: "ADMIN",
      companyId: "comp_1",
    });

    const tx = {
      companyMembership: {
        findFirst: vi.fn().mockResolvedValue({
          id: "mem_owner",
          userId: "usr_owner",
          companyId: "comp_1",
          role: "OWNER",
          status: "ACTIVE",
        }),
      },
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaClient;

    await expect(
      updateCompanyMember("usr_admin", "comp_1", "mem_owner", { role: "STAFF" }, prisma)
    ).rejects.toBeInstanceOf(CompanyServiceError);
  });

  it("maps duplicate branch code P2002 to 409 conflict", async () => {
    tenantMocks.requireCompanyPermission.mockResolvedValueOnce({
      id: "mem_owner",
      role: "OWNER",
      companyId: "comp_1",
    });

    const prisma = {
      $transaction: vi
        .fn()
        .mockRejectedValue(
          Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
        ),
    } as unknown as PrismaClient;

    await expect(
      createCompanyBranch(
        "usr_owner",
        "comp_1",
        { name: "North", code: "NORTH", isHeadquarters: false },
        prisma
      )
    ).rejects.toMatchObject({
      code: "BRANCH_CODE_EXISTS",
      status: 409,
    });
  });
});

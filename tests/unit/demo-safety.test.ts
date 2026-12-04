import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEMO_ACCOUNTS,
  DEMO_COMPANY_SLUGS,
  isDemoCompanySlug,
  isDemoUserEmail,
} from "@/lib/demo-accounts";

vi.mock("@/lib/auth/tenant", () => ({
  requireCompanyPermission: vi.fn(),
  requireBranchInCompany: vi.fn(),
  TenantAuthorizationError: class extends Error {},
}));

vi.mock("@/lib/auth/auth", () => ({
  getAuth: vi.fn(),
}));

import { requireBranchInCompany, requireCompanyPermission } from "@/lib/auth/tenant";
import {
  CompanyServiceError,
  removeCompanyMember,
  updateCompanyBranch,
  updateCompanyMember,
} from "@/services/company.service";
import { changeUserPassword, ProfileServiceError } from "@/services/profile.service";
import { SEED_COMPANIES, SEED_USERS } from "@/services/seed.service";

describe("Demo accounts metadata and safety guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("matches SEED_COMPANIES and SEED_USERS definitions", () => {
    expect(DEMO_COMPANY_SLUGS).toEqual(SEED_COMPANIES.map((c) => c.slug));
    expect(DEMO_ACCOUNTS.map((a) => a.email)).toEqual(SEED_USERS.map((u) => u.email));
    expect(isDemoCompanySlug("northstar-supply")).toBe(true);
    expect(isDemoCompanySlug("my-private-company")).toBe(false);
    expect(isDemoUserEmail("owner@northstar.demo")).toBe(true);
    expect(isDemoUserEmail("private.admin@company.com")).toBe(false);
  });

  it("blocks password changes for public demo accounts", async () => {
    const fakePrisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({ email: "owner@northstar.demo" }),
      },
    } as never;

    await expect(
      changeUserPassword(
        "user-demo-owner",
        new Headers(),
        {
          currentPassword: "CoreBmsDemo!2026",
          newPassword: "NewPassword123!",
          confirmNewPassword: "NewPassword123!",
          revokeOtherSessions: false,
        },
        fakePrisma
      )
    ).rejects.toMatchObject({
      name: "ProfileServiceError",
      code: "DEMO_ACCOUNT_PROTECTED",
      status: 403,
    } satisfies Partial<ProfileServiceError>);
  });

  it("blocks deactivating branches in a demo company", async () => {
    vi.mocked(requireCompanyPermission).mockResolvedValue({ role: "OWNER" } as never);
    vi.mocked(requireBranchInCompany).mockResolvedValue({ id: "b-hq" } as never);

    const tx = {
      company: {
        findUnique: vi.fn().mockResolvedValue({ slug: "northstar-supply" }),
      },
    };
    const fakePrisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
    } as never;

    await expect(
      updateCompanyBranch(
        "user-owner",
        "comp-northstar",
        "b-hq",
        {
          name: "Chicago HQ",
          code: "HQ",
          country: "United States",
          timezone: "America/Chicago",
          isHeadquarters: true,
          isWarehouse: true,
          isActive: false,
        },
        fakePrisma
      )
    ).rejects.toMatchObject({
      name: "CompanyServiceError",
      code: "DEMO_RECORD_PROTECTED",
      status: 403,
    } satisfies Partial<CompanyServiceError>);
  });

  it("blocks suspending or changing roles of core demo members", async () => {
    vi.mocked(requireCompanyPermission).mockResolvedValue({ role: "OWNER" } as never);

    const tx = {
      companyMembership: {
        findFirst: vi.fn().mockResolvedValue({
          id: "mem-staff",
          userId: "user-staff",
          role: "STAFF",
          status: "ACTIVE",
        }),
      },
      company: {
        findUnique: vi.fn().mockResolvedValue({ slug: "northstar-supply" }),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue({ email: "staff@northstar.demo" }),
      },
    };
    const fakePrisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
    } as never;

    await expect(
      updateCompanyMember(
        "user-owner",
        "comp-northstar",
        "mem-staff",
        { status: "SUSPENDED" },
        fakePrisma
      )
    ).rejects.toMatchObject({
      name: "CompanyServiceError",
      code: "DEMO_RECORD_PROTECTED",
      status: 403,
    } satisfies Partial<CompanyServiceError>);
  });

  it("blocks removing core demo members", async () => {
    vi.mocked(requireCompanyPermission).mockResolvedValue({ role: "OWNER" } as never);

    const tx = {
      companyMembership: {
        findFirst: vi.fn().mockResolvedValue({
          id: "mem-manager",
          userId: "user-manager",
          role: "MANAGER",
          status: "ACTIVE",
        }),
      },
      company: {
        findUnique: vi.fn().mockResolvedValue({ slug: "northstar-supply" }),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue({ email: "manager@northstar.demo" }),
      },
    };
    const fakePrisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
    } as never;

    await expect(
      removeCompanyMember("user-owner", "comp-northstar", "mem-manager", fakePrisma)
    ).rejects.toMatchObject({
      name: "CompanyServiceError",
      code: "DEMO_RECORD_PROTECTED",
      status: 403,
    } satisfies Partial<CompanyServiceError>);
  });
});

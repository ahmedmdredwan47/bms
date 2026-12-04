import { beforeEach, describe, expect, it, vi } from "vitest";
import { TenantAuthorizationError } from "@/lib/auth/tenant";

const tenantMocks = vi.hoisted(() => ({
  requireApiSession: vi.fn(),
  requireApiCompanyPermission: vi.fn(),
}));

const companyServiceMocks = vi.hoisted(() => ({
  switchActiveCompany: vi.fn(),
  createCompanyBranch: vi.fn(),
  updateCompanyProfile: vi.fn(),
  removeCompanyMember: vi.fn(),
}));

vi.mock("@/lib/auth/tenant", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/tenant")>();
  return {
    ...actual,
    requireApiSession: tenantMocks.requireApiSession,
    requireApiCompanyPermission: tenantMocks.requireApiCompanyPermission,
  };
});

vi.mock("@/services/company.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/company.service")>();
  return {
    ...actual,
    switchActiveCompany: companyServiceMocks.switchActiveCompany,
    createCompanyBranch: companyServiceMocks.createCompanyBranch,
    updateCompanyProfile: companyServiceMocks.updateCompanyProfile,
    removeCompanyMember: companyServiceMocks.removeCompanyMember,
  };
});

import { POST as switchCompanyPost } from "@/app/api/companies/active/route";
import { PATCH as companyPatch } from "@/app/api/companies/[companyId]/route";
import { POST as branchesPost } from "@/app/api/companies/[companyId]/branches/route";
import { DELETE as memberDelete } from "@/app/api/companies/[companyId]/members/[membershipId]/route";

describe("Company & tenant isolation API route handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated caller requests active company switch", async () => {
    tenantMocks.requireApiSession.mockRejectedValueOnce(
      new TenantAuthorizationError("UNAUTHORIZED", "Authentication required.", 401)
    );

    const req = new Request("http://localhost:3000/api/companies/active", {
      method: "POST",
      body: JSON.stringify({ companyId: "comp_a" }),
    });
    const res = await switchCompanyPost(req);

    expect(res.status).toBe(401);
  });

  it("returns 403 when switching to a company the user does not belong to", async () => {
    tenantMocks.requireApiSession.mockResolvedValueOnce({
      sessionId: "sess_1",
      user: { id: "usr_a", email: "a@northstar.demo" },
    });
    companyServiceMocks.switchActiveCompany.mockRejectedValueOnce(
      new TenantAuthorizationError(
        "FORBIDDEN_COMPANY_ACCESS",
        "You do not have active access to this company.",
        403
      )
    );

    const req = new Request("http://localhost:3000/api/companies/active", {
      method: "POST",
      body: JSON.stringify({ companyId: "comp_harbor_unauthorized" }),
    });
    const res = await switchCompanyPost(req);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.code).toBe("FORBIDDEN_COMPANY_ACCESS");
  });

  it("returns 403 when STAFF or cross-tenant user tries to update company profile", async () => {
    tenantMocks.requireApiCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError(
        "FORBIDDEN_PERMISSION",
        "Role STAFF is not authorized to perform company:update.",
        403
      )
    );

    const req = new Request("http://localhost:3000/api/companies/comp_b", {
      method: "PATCH",
      body: JSON.stringify({ name: "Hijacked Corp", currency: "USD", timezone: "UTC" }),
    });
    const res = await companyPatch(req, {
      params: Promise.resolve({ companyId: "comp_b" }),
    });

    expect(res.status).toBe(403);
    expect(companyServiceMocks.updateCompanyProfile).not.toHaveBeenCalled();
  });

  it("checks branch:create permission for target companyId from URL params", async () => {
    tenantMocks.requireApiCompanyPermission.mockResolvedValueOnce({
      session: { sessionId: "sess_1", user: { id: "usr_admin" } },
      membership: { companyId: "comp_a", role: "ADMIN" },
    });
    companyServiceMocks.createCompanyBranch.mockResolvedValueOnce({
      id: "br_new",
      companyId: "comp_a",
      name: "West Depot",
      code: "WEST",
    });

    const req = new Request("http://localhost:3000/api/companies/comp_a/branches", {
      method: "POST",
      body: JSON.stringify({ name: "West Depot", code: "WEST" }),
    });
    const res = await branchesPost(req, {
      params: Promise.resolve({ companyId: "comp_a" }),
    });

    expect(res.status).toBe(201);
    expect(tenantMocks.requireApiCompanyPermission).toHaveBeenCalledWith(
      "branch:create",
      "comp_a"
    );
  });

  it("checks member:remove permission before removing a member", async () => {
    tenantMocks.requireApiCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError("FORBIDDEN_PERMISSION", "Forbidden", 403)
    );

    const req = new Request("http://localhost:3000/api/companies/comp_a/members/mem_2", {
      method: "DELETE",
    });
    const res = await memberDelete(req, {
      params: Promise.resolve({ companyId: "comp_a", membershipId: "mem_2" }),
    });

    expect(res.status).toBe(403);
    expect(companyServiceMocks.removeCompanyMember).not.toHaveBeenCalled();
  });
});

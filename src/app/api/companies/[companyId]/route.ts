import { NextResponse } from "next/server";
import { getPrismaClient } from "@/db/prisma";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { updateCompanyProfile } from "@/services/company.service";
import type { UpdateCompanyProfileInput } from "@/validation/company.schema";

export async function GET(
  _request: Request,
  context: { params: Promise<{ companyId: string }> }
) {
  try {
    const { companyId } = await context.params;
    const { membership } = await requireApiCompanyPermission("company:read", companyId);
    const prisma = getPrismaClient();

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      include: {
        branches: {
          orderBy: [{ isHeadquarters: "desc" }, { createdAt: "asc" }],
        },
        _count: {
          select: {
            memberships: { where: { status: "ACTIVE" } },
          },
        },
      },
    });

    if (!company) {
      return NextResponse.json(
        { error: "Company not found", code: "COMPANY_NOT_FOUND" },
        { status: 404 }
      );
    }

    const canSeeAllBranches =
      membership.role === "OWNER" ||
      membership.role === "ADMIN" ||
      membership.allBranches;
    const assignedBranchIds = new Set(
      membership.branchAssignments.map((b) => b.branchId)
    );

    return NextResponse.json({
      company: {
        id: company.id,
        name: company.name,
        slug: company.slug,
        legalName: company.legalName,
        industry: company.industry,
        logoUrl: company.logoUrl,
        email: company.email,
        phone: company.phone,
        website: company.website,
        taxId: company.taxId,
        addressLine1: company.addressLine1,
        addressLine2: company.addressLine2,
        city: company.city,
        state: company.state,
        postalCode: company.postalCode,
        country: company.country,
        currency: company.currency,
        timezone: company.timezone,
        fiscalYearStartMonth: company.fiscalYearStartMonth,
        isActive: company.isActive,
        memberCount: company._count.memberships,
        role: membership.role,
        branches: company.branches.filter(
          (branch) =>
            (canSeeAllBranches || assignedBranchIds.has(branch.id)) &&
            (membership.role === "OWNER" ||
              membership.role === "ADMIN" ||
              branch.isActive)
        ),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/companies/[companyId] GET");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ companyId: string }> }
) {
  try {
    const { companyId } = await context.params;
    const { session } = await requireApiCompanyPermission("company:update", companyId);
    const body = (await parseJsonBody(request)) as UpdateCompanyProfileInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const updated = await updateCompanyProfile(session.user.id, companyId, body);
    return NextResponse.json({ company: updated });
  } catch (error) {
    return handleApiError(error, "api/companies/[companyId] PATCH");
  }
}

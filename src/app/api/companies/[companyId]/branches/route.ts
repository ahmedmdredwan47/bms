import { NextResponse } from "next/server";
import { getPrismaClient } from "@/db/prisma";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { canMemberAccessBranch, requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createCompanyBranch } from "@/services/company.service";
import type { CreateBranchInput } from "@/validation/company.schema";

export async function GET(
  _request: Request,
  context: { params: Promise<{ companyId: string }> }
) {
  try {
    const { companyId } = await context.params;
    const { membership } = await requireApiCompanyPermission("branch:read", companyId);
    const prisma = getPrismaClient();

    const branches = await prisma.branch.findMany({
      where: { companyId },
      orderBy: [{ isHeadquarters: "desc" }, { createdAt: "asc" }],
    });

    const filtered = branches.filter(
      (branch) =>
        canMemberAccessBranch(membership, branch.id) &&
        (membership.role === "OWNER" || membership.role === "ADMIN" || branch.isActive)
    );

    return NextResponse.json({ branches: filtered });
  } catch (error) {
    return handleApiError(error, "api/companies/[companyId]/branches GET");
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ companyId: string }> }
) {
  try {
    const { companyId } = await context.params;
    const { session } = await requireApiCompanyPermission("branch:create", companyId);
    const body = (await parseJsonBody(request)) as CreateBranchInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const branch = await createCompanyBranch(session.user.id, companyId, body);
    return NextResponse.json({ branch }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/companies/[companyId]/branches POST");
  }
}

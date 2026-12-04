import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { updateCompanyBranch } from "@/services/company.service";
import type { UpdateBranchInput } from "@/validation/company.schema";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ companyId: string; branchId: string }> }
) {
  try {
    const { companyId, branchId } = await context.params;
    const { session } = await requireApiCompanyPermission("branch:update", companyId);
    const body = (await parseJsonBody(request)) as UpdateBranchInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const branch = await updateCompanyBranch(session.user.id, companyId, branchId, body);
    return NextResponse.json({ branch });
  } catch (error) {
    return handleApiError(error, "api/companies/[companyId]/branches/[branchId] PATCH");
  }
}

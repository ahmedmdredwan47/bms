import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { switchActiveBranch } from "@/services/company.service";
import { switchBranchSchema } from "@/validation/company.schema";

export async function POST(request: Request) {
  try {
    const body = (await parseJsonBody(request)) as {
      companyId?: string;
      branchId?: string;
    } | null;

    const { session, membership } = await requireApiCompanyPermission(
      "branch:read",
      body?.companyId
    );

    const parsed = switchBranchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid branch ID" },
        { status: 400 }
      );
    }

    const result = await switchActiveBranch(
      session.user.id,
      session.sessionId,
      membership.companyId,
      parsed.data.branchId
    );

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/companies/active-branch POST");
  }
}

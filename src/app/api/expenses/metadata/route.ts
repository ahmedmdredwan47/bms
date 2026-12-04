import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getExpenseMetadata } from "@/services/accounting.service";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const metadata = await getExpenseMetadata(session.user.id, membership.companyId);
    return NextResponse.json(metadata);
  } catch (error) {
    return handleApiError(error, "api/expenses/metadata GET");
  }
}

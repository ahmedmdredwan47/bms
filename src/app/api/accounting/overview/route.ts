import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getAccountingOverviewMetrics } from "@/services/financial-reports.service";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const result = await getAccountingOverviewMetrics(
      session.user.id,
      membership.companyId
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/accounting/overview GET");
  }
}

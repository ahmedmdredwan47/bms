import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getCompanyAccessOverview } from "@/services/company.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ companyId: string }> }
) {
  try {
    const { companyId } = await context.params;
    const { session } = await requireApiCompanyPermission("member:read", companyId);
    const overview = await getCompanyAccessOverview(session.user.id, companyId);
    return NextResponse.json(overview);
  } catch (error) {
    return handleApiError(error, "api/companies/[companyId]/members GET");
  }
}

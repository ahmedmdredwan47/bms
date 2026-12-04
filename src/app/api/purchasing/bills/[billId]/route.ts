import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getSupplierBillById } from "@/services/purchasing.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ billId: string }> }
) {
  try {
    const { billId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const bill = await getSupplierBillById(session.user.id, membership.companyId, billId);
    return NextResponse.json({ bill });
  } catch (error) {
    return handleApiError(error, "api/purchasing/bills/[billId] GET");
  }
}

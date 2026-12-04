import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getSalesInvoiceById } from "@/services/sales.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ invoiceId: string }> }
) {
  try {
    const { invoiceId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const invoice = await getSalesInvoiceById(
      session.user.id,
      membership.companyId,
      invoiceId
    );
    return NextResponse.json({ invoice });
  } catch (error) {
    return handleApiError(error, "api/sales/invoices/[invoiceId] GET");
  }
}

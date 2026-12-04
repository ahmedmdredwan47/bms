import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { exportSalesInvoiceDocument } from "@/services/sales.service";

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
    const query = extractQueryParams(request);
    const format = query.format === "csv" ? "csv" : "html";
    const exported = await exportSalesInvoiceDocument(
      session.user.id,
      membership.companyId,
      invoiceId,
      format
    );

    return new NextResponse(exported.content, {
      status: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="${exported.filename}"`,
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error, "api/sales/invoices/[invoiceId]/export GET");
  }
}

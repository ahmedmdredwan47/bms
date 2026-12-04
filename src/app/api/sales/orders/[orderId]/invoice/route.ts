import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { convertSalesOrderToInvoice } from "@/services/sales.service";
import type { ConvertSalesOrderToInvoiceInput } from "@/validation/sales.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:approve",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as ConvertSalesOrderToInvoiceInput | null;

    const invoice = await convertSalesOrderToInvoice(
      session.user.id,
      membership.companyId,
      orderId,
      body ?? {}
    );
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/sales/orders/[orderId]/invoice POST");
  }
}

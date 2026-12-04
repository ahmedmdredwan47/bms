import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { convertQuotationToSalesOrder } from "@/services/sales.service";
import type { ConvertQuotationToOrderInput } from "@/validation/sales.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ quotationId: string }> }
) {
  try {
    const { quotationId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as ConvertQuotationToOrderInput | null;

    const order = await convertQuotationToSalesOrder(
      session.user.id,
      membership.companyId,
      quotationId,
      body ?? {}
    );
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/sales/quotations/[quotationId]/convert POST");
  }
}

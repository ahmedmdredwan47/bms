import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getSalesQuotationById, updateSalesQuotation } from "@/services/sales.service";
import type { SalesQuotationInput } from "@/validation/sales.schema";

export async function GET(
  request: Request,
  context: { params: Promise<{ quotationId: string }> }
) {
  try {
    const { quotationId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const quotation = await getSalesQuotationById(
      session.user.id,
      membership.companyId,
      quotationId
    );
    return NextResponse.json({ quotation });
  } catch (error) {
    return handleApiError(error, "api/sales/quotations/[quotationId] GET");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ quotationId: string }> }
) {
  try {
    const { quotationId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as SalesQuotationInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const quotation = await updateSalesQuotation(
      session.user.id,
      membership.companyId,
      quotationId,
      body
    );
    return NextResponse.json({ quotation });
  } catch (error) {
    return handleApiError(error, "api/sales/quotations/[quotationId] PATCH");
  }
}

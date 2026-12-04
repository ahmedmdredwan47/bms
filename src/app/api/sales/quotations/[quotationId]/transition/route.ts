import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { transitionSalesQuotation } from "@/services/sales.service";
import type { SalesQuotationTransitionInput } from "@/validation/sales.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ quotationId: string }> }
) {
  try {
    const { quotationId } = await context.params;
    const body = (await parseJsonBody(request)) as SalesQuotationTransitionInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const requiredPermission =
      body.action === "SEND" ? "operations:write" : "operations:approve";
    const { session, membership } = await requireApiCompanyPermission(
      requiredPermission,
      resolveRequestedCompanyId(request)
    );

    const quotation = await transitionSalesQuotation(
      session.user.id,
      membership.companyId,
      quotationId,
      body
    );
    return NextResponse.json({ quotation });
  } catch (error) {
    return handleApiError(error, "api/sales/quotations/[quotationId]/transition POST");
  }
}

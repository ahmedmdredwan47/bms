import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createSalesQuotation, listSalesQuotations } from "@/services/sales.service";
import type {
  SalesQuotationInput,
  SalesQuotationQueryInput,
} from "@/validation/sales.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as SalesQuotationQueryInput;
    const result = await listSalesQuotations(
      session.user.id,
      membership.companyId,
      query
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/sales/quotations GET");
  }
}

export async function POST(request: Request) {
  try {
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

    const quotation = await createSalesQuotation(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ quotation }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/sales/quotations POST");
  }
}

import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createDirectSalesInvoice, listSalesInvoices } from "@/services/sales.service";
import type {
  DirectSalesInvoiceInput,
  SalesInvoiceQueryInput,
} from "@/validation/sales.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as SalesInvoiceQueryInput;
    const result = await listSalesInvoices(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/sales/invoices GET");
  }
}

export async function POST(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:approve",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as DirectSalesInvoiceInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const invoice = await createDirectSalesInvoice(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/sales/invoices POST");
  }
}

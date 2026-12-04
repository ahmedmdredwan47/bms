import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { recordCustomerPayment } from "@/services/sales.service";
import type { CustomerPaymentInput } from "@/validation/sales.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ invoiceId: string }> }
) {
  try {
    const { invoiceId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:approve",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as CustomerPaymentInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const invoice = await recordCustomerPayment(
      session.user.id,
      membership.companyId,
      invoiceId,
      body
    );
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/sales/invoices/[invoiceId]/payments POST");
  }
}

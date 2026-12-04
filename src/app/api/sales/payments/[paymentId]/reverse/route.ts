import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { reverseCustomerPayment } from "@/services/sales.service";
import type { VoidDocumentInput } from "@/validation/sales.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ paymentId: string }> }
) {
  try {
    const { paymentId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:approve",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as VoidDocumentInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const invoice = await reverseCustomerPayment(
      session.user.id,
      membership.companyId,
      paymentId,
      body
    );
    return NextResponse.json({ invoice });
  } catch (error) {
    return handleApiError(error, "api/sales/payments/[paymentId]/reverse POST");
  }
}

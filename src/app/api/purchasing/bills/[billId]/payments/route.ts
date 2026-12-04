import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { recordSupplierPayment } from "@/services/purchasing.service";
import type { SupplierPaymentInput } from "@/validation/purchasing.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ billId: string }> }
) {
  try {
    const { billId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:approve",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as SupplierPaymentInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const bill = await recordSupplierPayment(
      session.user.id,
      membership.companyId,
      billId,
      body
    );
    return NextResponse.json({ bill }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/purchasing/bills/[billId]/payments POST");
  }
}

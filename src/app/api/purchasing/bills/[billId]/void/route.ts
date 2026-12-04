import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { voidSupplierBill } from "@/services/purchasing.service";
import type { VoidDocumentInput } from "@/validation/sales.schema";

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
    const body = (await parseJsonBody(request)) as VoidDocumentInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const bill = await voidSupplierBill(
      session.user.id,
      membership.companyId,
      billId,
      body
    );
    return NextResponse.json({ bill });
  } catch (error) {
    return handleApiError(error, "api/purchasing/bills/[billId]/void POST");
  }
}

import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createCashTransfer } from "@/services/accounting.service";
import type { CashTransferInput } from "@/validation/accounting.schema";

export async function POST(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:post",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as CashTransferInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const transfer = await createCashTransfer(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ transfer }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/accounting/transfers POST");
  }
}

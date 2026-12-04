import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { updateFinancialAccount } from "@/services/accounting.service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ accountId: string }> }
) {
  try {
    const { accountId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:manage",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const account = await updateFinancialAccount(
      session.user.id,
      membership.companyId,
      accountId,
      body
    );
    return NextResponse.json({ account });
  } catch (error) {
    return handleApiError(error, "api/accounting/financial-accounts/[accountId] PATCH");
  }
}

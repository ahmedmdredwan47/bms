import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { voidExpense } from "@/services/accounting.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { expenseId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:post",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as { reason?: string } | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const expense = await voidExpense(
      session.user.id,
      membership.companyId,
      expenseId,
      String(body.reason ?? "")
    );
    return NextResponse.json({ expense });
  } catch (error) {
    return handleApiError(error, "api/expenses/[expenseId]/void POST");
  }
}

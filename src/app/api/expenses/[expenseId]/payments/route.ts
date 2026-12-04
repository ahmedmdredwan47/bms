import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { recordExpensePayment } from "@/services/accounting.service";
import type { ExpensePaymentInput } from "@/validation/accounting.schema";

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
    const body = (await parseJsonBody(request)) as ExpensePaymentInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const expense = await recordExpensePayment(
      session.user.id,
      membership.companyId,
      expenseId,
      body
    );
    return NextResponse.json({ expense }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/expenses/[expenseId]/payments POST");
  }
}

import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { postDraftExpense } from "@/services/accounting.service";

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
    const expense = await postDraftExpense(
      session.user.id,
      membership.companyId,
      expenseId
    );
    return NextResponse.json({ expense });
  } catch (error) {
    return handleApiError(error, "api/expenses/[expenseId]/post POST");
  }
}

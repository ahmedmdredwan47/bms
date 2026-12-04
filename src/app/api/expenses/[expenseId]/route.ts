import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getExpenseById } from "@/services/accounting.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const { expenseId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const expense = await getExpenseById(
      session.user.id,
      membership.companyId,
      expenseId
    );
    return NextResponse.json({ expense });
  } catch (error) {
    return handleApiError(error, "api/expenses/[expenseId] GET");
  }
}

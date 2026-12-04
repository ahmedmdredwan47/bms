import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { transitionAccountingPeriod } from "@/services/accounting.service";
import type { AccountingPeriodActionInput } from "@/validation/accounting.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ periodId: string }> }
) {
  try {
    const { periodId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:manage",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as AccountingPeriodActionInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const period = await transitionAccountingPeriod(
      session.user.id,
      membership.companyId,
      periodId,
      body
    );
    return NextResponse.json({ period });
  } catch (error) {
    return handleApiError(error, "api/accounting/periods/[periodId] POST");
  }
}

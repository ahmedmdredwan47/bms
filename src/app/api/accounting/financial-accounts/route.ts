import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import {
  createFinancialAccount,
  listFinancialAccounts,
} from "@/services/accounting.service";
import type { FinancialAccountInput } from "@/validation/accounting.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const result = await listFinancialAccounts(session.user.id, membership.companyId);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/accounting/financial-accounts GET");
  }
}

export async function POST(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:manage",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as FinancialAccountInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const account = await createFinancialAccount(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ account }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/accounting/financial-accounts POST");
  }
}

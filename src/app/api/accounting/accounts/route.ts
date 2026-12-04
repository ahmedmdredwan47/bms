import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createLedgerAccount, listLedgerAccounts } from "@/services/accounting.service";
import type {
  LedgerAccountInput,
  LedgerAccountQueryInput,
} from "@/validation/accounting.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as Partial<LedgerAccountQueryInput>;
    const result = await listLedgerAccounts(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/accounting/accounts GET");
  }
}

export async function POST(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:manage",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as LedgerAccountInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const account = await createLedgerAccount(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ account }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/accounting/accounts POST");
  }
}

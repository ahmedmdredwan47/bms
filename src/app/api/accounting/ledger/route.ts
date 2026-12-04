import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getGeneralLedger } from "@/services/accounting.service";
import type { GeneralLedgerQueryInput } from "@/validation/accounting.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as Partial<GeneralLedgerQueryInput>;
    const result = await getGeneralLedger(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/accounting/ledger GET");
  }
}

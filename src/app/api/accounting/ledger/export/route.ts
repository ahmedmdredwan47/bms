import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { exportGeneralLedgerCsv } from "@/services/accounting.service";
import type { GeneralLedgerQueryInput } from "@/validation/accounting.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as Partial<GeneralLedgerQueryInput>;
    const csv = await exportGeneralLedgerCsv(
      session.user.id,
      membership.companyId,
      query
    );
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="general-ledger.csv"',
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error, "api/accounting/ledger/export GET");
  }
}

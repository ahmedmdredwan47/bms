import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import {
  exportArApAgingCsv,
  getArApAgingReport,
} from "@/services/financial-reports.service";
import type { FinancialReportQueryInput } from "@/validation/accounting.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as Partial<FinancialReportQueryInput> & {
      format?: string;
      kind?: string;
    };
    if (query.format === "csv") {
      const kind = query.kind === "ar" || query.kind === "ap" ? query.kind : "all";
      const csv = await exportArApAgingCsv(
        session.user.id,
        membership.companyId,
        kind,
        query
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="aging-${kind}.csv"`,
        },
      });
    }
    const report = await getArApAgingReport(session.user.id, membership.companyId, query);
    return NextResponse.json(report);
  } catch (error) {
    return handleApiError(error, "api/accounting/reports/aging GET");
  }
}

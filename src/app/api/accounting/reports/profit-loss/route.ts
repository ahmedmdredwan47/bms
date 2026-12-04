import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import {
  exportProfitAndLossDocument,
  getProfitAndLossReport,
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
    };
    if (query.format === "csv" || query.format === "html") {
      const doc = await exportProfitAndLossDocument(
        session.user.id,
        membership.companyId,
        query.format,
        query
      );
      return new NextResponse(doc.content, {
        status: 200,
        headers: {
          "Content-Type": doc.contentType,
          "Content-Disposition": `attachment; filename="${doc.filename}"`,
        },
      });
    }
    const report = await getProfitAndLossReport(
      session.user.id,
      membership.companyId,
      query
    );
    return NextResponse.json(report);
  } catch (error) {
    return handleApiError(error, "api/accounting/reports/profit-loss GET");
  }
}

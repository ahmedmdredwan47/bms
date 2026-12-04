import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { escapeCsvCell } from "@/services/commercial.shared";
import { getStockMovementReport } from "@/services/inventory.service";
import type { StockReportQueryInput } from "@/validation/inventory.schema";

const MAX_CSV_EXPORT_PAGES = 50; // Up to 5,000 rows (50 * 100)

export async function GET(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      requestedCompanyId
    );
    const queryParams = extractQueryParams(request);
    const { format, ...reportQuery } = queryParams;

    if (format === "csv") {
      const allItems = [];
      let page = 1;
      let totalPages = 1;

      while (page <= totalPages && page <= MAX_CSV_EXPORT_PAGES) {
        const report = await getStockMovementReport(
          session.user.id,
          membership.companyId,
          {
            ...(reportQuery as StockReportQueryInput),
            page,
            pageSize: 100,
          }
        );
        allItems.push(...report.items);
        totalPages = report.pagination?.totalPages ?? 1;
        page += 1;
      }

      const headers = [
        "SKU",
        "Product",
        "Category",
        "Unit",
        "Opening Qty",
        "Inbound Qty",
        "Outbound Qty",
        "Net Change",
        "Closing Qty",
        "Average Cost",
        "Closing Valuation",
      ];
      const rows = allItems.map((item) =>
        [
          item.sku,
          item.productName,
          item.categoryName ?? "",
          item.unitCode ?? "",
          item.openingQty,
          item.inboundQty,
          item.outboundQty,
          item.netChange,
          item.closingQty,
          item.averageCost,
          item.closingValue,
        ]
          .map(escapeCsvCell)
          .join(",")
      );
      const csv = [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");

      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="stock-movement-report.csv"',
          "Cache-Control": "no-store, private",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const report = await getStockMovementReport(
      session.user.id,
      membership.companyId,
      reportQuery as StockReportQueryInput
    );
    return NextResponse.json(report);
  } catch (error) {
    return handleApiError(error, "api/inventory/reports GET");
  }
}

import { Suspense } from "react";
import type { Metadata } from "next";
import { StockReportsView } from "@/components/modules/inventory/stock-reports-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import {
  getInventoryFormMetadata,
  getStockMovementReport,
  listLowStockAlerts,
} from "@/services/inventory.service";
import { stockReportQuerySchema } from "@/validation/inventory.schema";

export const metadata: Metadata = {
  title: "Inventory Reports",
};

async function StockReportsServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(stockReportQuerySchema, rawQuery);
  const [report, metadata, alertSummary] = await Promise.all([
    getStockMovementReport(userId, company.id, filters),
    getInventoryFormMetadata(userId, company.id),
    listLowStockAlerts(userId, company.id, { page: 1, pageSize: 1 }),
  ]);

  return (
    <StockReportsView
      companyName={company.name}
      companyCurrency={company.currency}
      report={report}
      metadata={metadata}
      alertCount={alertSummary.summary.totalAlerts}
      currentFilters={{
        search: filters.search,
        warehouseId: filters.warehouseId ?? "ALL",
        dateFrom: filters.dateFrom ?? "",
        dateTo: filters.dateTo ?? "",
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
    />
  );
}

export default function InventoryReportsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <StockReportsServer searchParams={searchParams} />
    </Suspense>
  );
}

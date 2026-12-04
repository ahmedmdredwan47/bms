import { Suspense } from "react";
import type { Metadata } from "next";
import { StockTransfersView } from "@/components/modules/inventory/stock-transfers-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import {
  getInventoryFormMetadata,
  listLowStockAlerts,
  listStockTransfers,
} from "@/services/inventory.service";
import { stockTransferQuerySchema } from "@/validation/inventory.schema";

export const metadata: Metadata = {
  title: "Stock Transfers",
};

async function StockTransfersServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canTransferInventory }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(stockTransferQuerySchema, rawQuery);
  const [result, metadata, alertSummary] = await Promise.all([
    listStockTransfers(userId, company.id, filters),
    getInventoryFormMetadata(userId, company.id),
    listLowStockAlerts(userId, company.id, { page: 1, pageSize: 1 }),
  ]);

  return (
    <StockTransfersView
      companyName={company.name}
      companyCurrency={company.currency}
      items={result.items}
      pagination={result.pagination}
      summary={result.summary}
      metadata={metadata}
      alertCount={alertSummary.summary.totalAlerts}
      currentFilters={{
        search: filters.search,
        warehouseId: filters.warehouseId ?? "ALL",
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
      canTransferInventory={canTransferInventory}
    />
  );
}

export default function InventoryTransfersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <StockTransfersServer searchParams={searchParams} />
    </Suspense>
  );
}

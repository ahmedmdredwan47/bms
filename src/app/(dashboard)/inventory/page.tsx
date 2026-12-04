import { Suspense } from "react";
import type { Metadata } from "next";
import { StockLevelsView } from "@/components/modules/inventory/stock-levels-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import {
  getInventoryFormMetadata,
  listLowStockAlerts,
  listStockBalances,
} from "@/services/inventory.service";
import { stockListQuerySchema } from "@/validation/inventory.schema";

export const metadata: Metadata = {
  title: "Inventory",
};

async function InventoryOverviewServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canAdjustInventory, canTransferInventory }, rawQuery] =
    await Promise.all([requireAuthorizedModuleContext("operations:read"), searchParams]);

  const filters = safeParseSearchQuery(stockListQuerySchema, rawQuery);
  const [stockResult, metadata, alertSummary] = await Promise.all([
    listStockBalances(userId, company.id, filters),
    getInventoryFormMetadata(userId, company.id),
    listLowStockAlerts(userId, company.id, { page: 1, pageSize: 1 }),
  ]);

  return (
    <StockLevelsView
      companyName={company.name}
      companyCurrency={company.currency}
      items={stockResult.items}
      pagination={stockResult.pagination}
      summary={stockResult.summary}
      allowNegativeStock={stockResult.allowNegativeStock}
      metadata={metadata}
      alertCount={alertSummary.summary.totalAlerts}
      currentFilters={{
        search: filters.search,
        warehouseId: filters.warehouseId ?? "ALL",
        categoryId: filters.categoryId ?? "ALL",
        stockStatus: filters.stockStatus,
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
      canAdjustInventory={canAdjustInventory}
      canTransferInventory={canTransferInventory}
    />
  );
}

export default function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <InventoryOverviewServer searchParams={searchParams} />
    </Suspense>
  );
}

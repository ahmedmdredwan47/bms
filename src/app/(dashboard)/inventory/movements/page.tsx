import { Suspense } from "react";
import type { Metadata } from "next";
import { StockMovementsView } from "@/components/modules/inventory/stock-movements-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import {
  getInventoryFormMetadata,
  listLowStockAlerts,
  listStockMovements,
} from "@/services/inventory.service";
import { stockMovementQuerySchema } from "@/validation/inventory.schema";

export const metadata: Metadata = {
  title: "Stock Movement History",
};

async function StockMovementsServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canAdjustInventory }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(stockMovementQuerySchema, rawQuery);
  const [result, metadata, alertSummary] = await Promise.all([
    listStockMovements(userId, company.id, filters),
    getInventoryFormMetadata(userId, company.id),
    listLowStockAlerts(userId, company.id, { page: 1, pageSize: 1 }),
  ]);

  return (
    <StockMovementsView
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
        productId: filters.productId ?? "ALL",
        movementType: filters.movementType,
        dateFrom: filters.dateFrom ?? "",
        dateTo: filters.dateTo ?? "",
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
      canAdjustInventory={canAdjustInventory}
    />
  );
}

export default function InventoryMovementsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <StockMovementsServer searchParams={searchParams} />
    </Suspense>
  );
}

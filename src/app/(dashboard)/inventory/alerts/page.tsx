import { Suspense } from "react";
import type { Metadata } from "next";
import { LowStockAlertsView } from "@/components/modules/inventory/low-stock-alerts-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import {
  getInventoryFormMetadata,
  listLowStockAlerts,
} from "@/services/inventory.service";
import { lowStockAlertQuerySchema } from "@/validation/inventory.schema";

export const metadata: Metadata = {
  title: "Low-Stock Alerts",
};

async function LowStockAlertsServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canAdjustInventory }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(lowStockAlertQuerySchema, rawQuery);
  const [result, metadata] = await Promise.all([
    listLowStockAlerts(userId, company.id, filters),
    getInventoryFormMetadata(userId, company.id),
  ]);

  return (
    <LowStockAlertsView
      companyName={company.name}
      companyCurrency={company.currency}
      items={result.items}
      pagination={result.pagination}
      summary={result.summary}
      metadata={metadata}
      currentFilters={{
        search: filters.search,
        warehouseId: filters.warehouseId ?? "ALL",
        severity: filters.severity,
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
      canAdjustInventory={canAdjustInventory}
    />
  );
}

export default function InventoryAlertsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <LowStockAlertsServer searchParams={searchParams} />
    </Suspense>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import { PurchaseOrdersView } from "@/components/modules/purchasing/purchase-orders-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listPurchaseOrders } from "@/services/purchasing.service";
import { purchaseOrderQuerySchema } from "@/validation/purchasing.schema";

export const metadata: Metadata = {
  title: "Purchase Orders",
};

async function PurchaseOrdersServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canWrite }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(purchaseOrderQuerySchema, rawQuery);
  const result = await listPurchaseOrders(userId, company.id, filters);

  return (
    <PurchaseOrdersView
      companyName={company.name}
      companyCurrency={company.currency}
      items={result.items}
      pagination={result.pagination}
      summary={result.summary}
      currentFilters={{
        search: filters.search,
        status: filters.status,
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
      canWrite={canWrite}
    />
  );
}

export default function PurchasingPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <PurchaseOrdersServer searchParams={searchParams} />
    </Suspense>
  );
}

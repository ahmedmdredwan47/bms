import { Suspense } from "react";
import type { Metadata } from "next";
import { SalesOrdersView } from "@/components/modules/sales/sales-orders-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listSalesOrders } from "@/services/sales.service";
import { salesOrderQuerySchema } from "@/validation/sales.schema";

export const metadata: Metadata = {
  title: "Sales Orders",
};

async function SalesOrdersServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canWrite }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(salesOrderQuerySchema, rawQuery);
  const result = await listSalesOrders(userId, company.id, filters);

  return (
    <SalesOrdersView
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

export default function SalesPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SalesOrdersServer searchParams={searchParams} />
    </Suspense>
  );
}

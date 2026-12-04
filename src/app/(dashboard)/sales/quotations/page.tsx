import { Suspense } from "react";
import type { Metadata } from "next";
import { SalesQuotationsView } from "@/components/modules/sales/sales-quotations-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listSalesQuotations } from "@/services/sales.service";
import { salesQuotationQuerySchema } from "@/validation/sales.schema";

export const metadata: Metadata = {
  title: "Sales Quotations",
};

async function SalesQuotationsServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canWrite }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(salesQuotationQuerySchema, rawQuery);
  const result = await listSalesQuotations(userId, company.id, filters);

  return (
    <SalesQuotationsView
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

export default function SalesQuotationsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SalesQuotationsServer searchParams={searchParams} />
    </Suspense>
  );
}

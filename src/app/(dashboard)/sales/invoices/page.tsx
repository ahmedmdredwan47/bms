import { Suspense } from "react";
import type { Metadata } from "next";
import { SalesInvoicesView } from "@/components/modules/sales/sales-invoices-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listSalesInvoices } from "@/services/sales.service";
import { salesInvoiceQuerySchema } from "@/validation/sales.schema";

export const metadata: Metadata = {
  title: "Sales Invoices",
};

async function SalesInvoicesServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canApprove }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(salesInvoiceQuerySchema, rawQuery);
  const result = await listSalesInvoices(userId, company.id, filters);

  return (
    <SalesInvoicesView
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
      canApprove={canApprove}
    />
  );
}

export default function SalesInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SalesInvoicesServer searchParams={searchParams} />
    </Suspense>
  );
}

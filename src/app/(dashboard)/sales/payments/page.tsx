import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerPaymentsView } from "@/components/modules/sales/customer-payments-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listCustomerPayments } from "@/services/sales.service";
import { customerPaymentQuerySchema } from "@/validation/sales.schema";

export const metadata: Metadata = {
  title: "Customer Payments",
};

async function CustomerPaymentsServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(customerPaymentQuerySchema, rawQuery);
  const result = await listCustomerPayments(userId, company.id, filters);

  return (
    <CustomerPaymentsView
      companyName={company.name}
      companyCurrency={company.currency}
      items={result.items}
      pagination={result.pagination}
      summary={result.summary}
      currentFilters={{
        search: filters.search,
        paymentMethod: filters.paymentMethod,
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
    />
  );
}

export default function CustomerPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <CustomerPaymentsServer searchParams={searchParams} />
    </Suspense>
  );
}

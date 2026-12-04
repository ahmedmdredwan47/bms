import { Suspense } from "react";
import type { Metadata } from "next";
import { SupplierPaymentsView } from "@/components/modules/purchasing/supplier-payments-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listSupplierPayments } from "@/services/purchasing.service";
import { supplierPaymentQuerySchema } from "@/validation/purchasing.schema";

export const metadata: Metadata = {
  title: "Supplier Payments",
};

async function SupplierPaymentsServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(supplierPaymentQuerySchema, rawQuery);
  const result = await listSupplierPayments(userId, company.id, filters);

  return (
    <SupplierPaymentsView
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

export default function SupplierPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SupplierPaymentsServer searchParams={searchParams} />
    </Suspense>
  );
}

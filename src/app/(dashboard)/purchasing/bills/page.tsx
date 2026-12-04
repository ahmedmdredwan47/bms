import { Suspense } from "react";
import type { Metadata } from "next";
import { SupplierBillsView } from "@/components/modules/purchasing/supplier-bills-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listSupplierBills } from "@/services/purchasing.service";
import { supplierBillQuerySchema } from "@/validation/purchasing.schema";

export const metadata: Metadata = {
  title: "Supplier Bills",
};

async function SupplierBillsServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canApprove }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(supplierBillQuerySchema, rawQuery);
  const result = await listSupplierBills(userId, company.id, filters);

  return (
    <SupplierBillsView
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

export default function SupplierBillsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SupplierBillsServer searchParams={searchParams} />
    </Suspense>
  );
}

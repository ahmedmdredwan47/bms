import { Suspense } from "react";
import type { Metadata } from "next";
import { SupplierListView } from "@/components/modules/suppliers/supplier-list-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listSuppliers } from "@/services/supplier.service";
import { supplierListQuerySchema } from "@/validation/supplier.schema";

export const metadata: Metadata = {
  title: "Suppliers",
};

async function SuppliersListServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canWrite, canArchive }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(supplierListQuerySchema, rawQuery);
  const result = await listSuppliers(userId, company.id, filters);

  return (
    <SupplierListView
      companyName={company.name}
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
      canArchive={canArchive}
    />
  );
}

export default function SuppliersPage(props: PageProps<"/suppliers">) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SuppliersListServer searchParams={props.searchParams} />
    </Suspense>
  );
}

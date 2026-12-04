import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerListView } from "@/components/modules/customers/customer-list-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listCustomers } from "@/services/customer.service";
import { customerListQuerySchema } from "@/validation/customer.schema";

export const metadata: Metadata = {
  title: "Customers",
};

async function CustomersListServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canWrite, canArchive }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(customerListQuerySchema, rawQuery);
  const result = await listCustomers(userId, company.id, filters);

  return (
    <CustomerListView
      companyName={company.name}
      items={result.items}
      pagination={result.pagination}
      summary={result.summary}
      currentFilters={{
        search: filters.search,
        status: filters.status,
        type: filters.type,
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
      canWrite={canWrite}
      canArchive={canArchive}
    />
  );
}

export default function CustomersPage(props: PageProps<"/customers">) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <CustomersListServer searchParams={props.searchParams} />
    </Suspense>
  );
}

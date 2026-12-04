import { Suspense } from "react";
import type { Metadata } from "next";
import { ProductListView } from "@/components/modules/products/product-list-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { getProductMetadata, listProducts } from "@/services/product.service";
import { productListQuerySchema } from "@/validation/product.schema";

export const metadata: Metadata = {
  title: "Products",
};

async function ProductsListServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company, canWrite, canArchive }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(productListQuerySchema, rawQuery);
  const [result, metadataResult] = await Promise.all([
    listProducts(userId, company.id, filters),
    getProductMetadata(userId, company.id),
  ]);

  return (
    <ProductListView
      companyName={company.name}
      companyCurrency={company.currency}
      items={result.items}
      categories={metadataResult.categories}
      pagination={result.pagination}
      summary={result.summary}
      currentFilters={{
        search: filters.search,
        status: filters.status,
        categoryId: filters.categoryId ?? "ALL",
        trackInventory: filters.trackInventory,
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
      canWrite={canWrite}
      canArchive={canArchive}
    />
  );
}

export default function ProductsPage(props: PageProps<"/products">) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <ProductsListServer searchParams={props.searchParams} />
    </Suspense>
  );
}

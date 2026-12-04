import { Suspense } from "react";
import type { Metadata } from "next";
import { PurchaseReceiptsView } from "@/components/modules/purchasing/purchase-receipts-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { safeParseSearchQuery, type RawSearchParams } from "@/lib/search-params";
import { listPurchaseReceipts } from "@/services/purchasing.service";
import { purchaseReceiptQuerySchema } from "@/validation/purchasing.schema";

export const metadata: Metadata = {
  title: "Goods Receipts",
};

async function PurchaseReceiptsServer({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ userId, company }, rawQuery] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    searchParams,
  ]);

  const filters = safeParseSearchQuery(purchaseReceiptQuerySchema, rawQuery);
  const result = await listPurchaseReceipts(userId, company.id, filters);

  return (
    <PurchaseReceiptsView
      companyName={company.name}
      companyCurrency={company.currency}
      items={result.items}
      pagination={result.pagination}
      summary={result.summary}
      currentFilters={{
        search: filters.search,
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }}
    />
  );
}

export default function PurchaseReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <PurchaseReceiptsServer searchParams={searchParams} />
    </Suspense>
  );
}

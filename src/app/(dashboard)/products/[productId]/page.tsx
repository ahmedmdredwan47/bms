import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductDetailView } from "@/components/modules/products/product-detail-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getProductInventorySnapshot } from "@/services/inventory.service";
import { CatalogServiceError } from "@/services/master-data.shared";
import { getProductById } from "@/services/product.service";

export const metadata: Metadata = {
  title: "Product Details",
};

async function ProductDetailServer({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const [{ userId, company, canWrite, canArchive }, { productId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    params,
  ]);

  let product;
  try {
    product = await getProductById(userId, company.id, productId);
  } catch (error) {
    if (error instanceof CatalogServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  const inventorySnapshot = product.trackInventory
    ? await getProductInventorySnapshot(userId, company.id, productId)
    : undefined;

  return (
    <ProductDetailView
      companyName={company.name}
      companyCurrency={company.currency}
      product={product}
      inventorySnapshot={inventorySnapshot}
      canWrite={canWrite}
      canArchive={canArchive}
    />
  );
}

export default function ProductDetailPage(props: PageProps<"/products/[productId]">) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <ProductDetailServer params={props.params} />
    </Suspense>
  );
}

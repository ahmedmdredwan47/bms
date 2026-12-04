import { Suspense } from "react";
import type { Metadata } from "next";
import { ProductForm } from "@/components/modules/products/product-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getProductMetadata } from "@/services/product.service";

export const metadata: Metadata = {
  title: "New Product",
};

async function NewProductServer() {
  const { userId, company } = await requireAuthorizedModuleContext("operations:write");
  const metadataResult = await getProductMetadata(userId, company.id);

  return (
    <ProductForm
      mode="create"
      companyName={company.name}
      companyCurrency={company.currency}
      metadata={metadataResult}
    />
  );
}

export default function NewProductPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <NewProductServer />
    </Suspense>
  );
}

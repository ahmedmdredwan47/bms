import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ProductForm } from "@/components/modules/products/product-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CatalogServiceError } from "@/services/master-data.shared";
import { getProductById, getProductMetadata } from "@/services/product.service";

export const metadata: Metadata = {
  title: "Edit Product",
};

async function EditProductServer({ params }: { params: Promise<{ productId: string }> }) {
  const [{ userId, company }, { productId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:write"),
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

  if (product.status === "ARCHIVED") {
    redirect(`/products/${product.id}`);
  }

  const metadataResult = await getProductMetadata(userId, company.id);

  return (
    <ProductForm
      mode="edit"
      companyName={company.name}
      companyCurrency={company.currency}
      metadata={metadataResult}
      initialProduct={product}
    />
  );
}

export default function EditProductPage(props: PageProps<"/products/[productId]/edit">) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <EditProductServer params={props.params} />
    </Suspense>
  );
}

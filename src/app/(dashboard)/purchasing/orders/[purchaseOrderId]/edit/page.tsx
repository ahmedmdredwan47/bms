import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CommercialDocumentForm } from "@/components/modules/commercial/line-items-document-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CommercialServiceError } from "@/services/commercial.shared";
import {
  getPurchaseOrderById,
  getPurchasingFormMetadata,
} from "@/services/purchasing.service";

export const metadata: Metadata = {
  title: "Edit Purchase Order",
};

async function EditPurchaseOrderServer({
  params,
}: {
  params: Promise<{ purchaseOrderId: string }>;
}) {
  const [{ userId, company }, { purchaseOrderId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:write"),
    params,
  ]);

  let purchaseOrder;
  try {
    purchaseOrder = await getPurchaseOrderById(userId, company.id, purchaseOrderId);
  } catch (error) {
    if (error instanceof CommercialServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  if (purchaseOrder.status !== "DRAFT") {
    redirect(`/purchasing/orders/${purchaseOrder.id}`);
  }

  const metadata = await getPurchasingFormMetadata(userId, company.id);

  return (
    <CommercialDocumentForm
      kind="purchase_order"
      mode="edit"
      companyName={company.name}
      companyCurrency={purchaseOrder.currency}
      backHref={`/purchasing/orders/${purchaseOrder.id}`}
      backLabel={`Back to ${purchaseOrder.poNumber}`}
      eyebrow={`${company.name} · Purchasing`}
      title={`Edit ${purchaseOrder.poNumber}`}
      description="Update draft purchase order quantities, supplier pricing, discounts, or taxes before issuing."
      submitLabel="Save purchase order"
      counterparties={metadata.suppliers}
      warehouses={metadata.warehouses}
      products={metadata.products.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        unitCode: p.unitCode,
        defaultUnitPrice: p.purchasePrice,
        taxRate: p.taxRate,
        trackInventory: p.trackInventory,
      }))}
      initialData={{
        id: purchaseOrder.id,
        counterpartyId: purchaseOrder.supplierId,
        branchId: purchaseOrder.branchId,
        documentNumber: purchaseOrder.poNumber,
        primaryDate: purchaseOrder.orderDate.slice(0, 10),
        secondaryDate: purchaseOrder.expectedDate
          ? purchaseOrder.expectedDate.slice(0, 10)
          : "",
        discountType: purchaseOrder.discountType,
        discountValue: String(purchaseOrder.discountValue),
        notes: purchaseOrder.notes ?? "",
        terms: purchaseOrder.terms ?? "",
        items: purchaseOrder.items.map((item) => ({
          productId: item.productId,
          description: item.description ?? "",
          quantity: String(item.orderedQty),
          unitPrice: String(item.unitCost),
          discountType: item.discountType,
          discountValue: String(item.discountValue),
          taxRate: String(item.taxRate),
        })),
      }}
    />
  );
}

export default function EditPurchaseOrderPage({
  params,
}: {
  params: Promise<{ purchaseOrderId: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <EditPurchaseOrderServer params={params} />
    </Suspense>
  );
}

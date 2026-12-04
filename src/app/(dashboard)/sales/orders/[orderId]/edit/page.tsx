import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CommercialDocumentForm } from "@/components/modules/commercial/line-items-document-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CommercialServiceError } from "@/services/commercial.shared";
import { getSalesFormMetadata, getSalesOrderById } from "@/services/sales.service";

export const metadata: Metadata = {
  title: "Edit Sales Order",
};

async function EditSalesOrderServer({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const [{ userId, company }, { orderId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:write"),
    params,
  ]);

  let order;
  try {
    order = await getSalesOrderById(userId, company.id, orderId);
  } catch (error) {
    if (error instanceof CommercialServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  if (order.status !== "DRAFT") {
    redirect(`/sales/orders/${order.id}`);
  }

  const metadata = await getSalesFormMetadata(userId, company.id);

  return (
    <CommercialDocumentForm
      kind="sales_order"
      mode="edit"
      companyName={company.name}
      companyCurrency={order.currency}
      allowNegativeStock={metadata.allowNegativeStock}
      backHref={`/sales/orders/${order.id}`}
      backLabel={`Back to ${order.orderNumber}`}
      eyebrow={`${company.name} · Sales`}
      title={`Edit ${order.orderNumber}`}
      description="Update draft line items, pricing, discounts, or taxes before approval."
      submitLabel="Save order changes"
      counterparties={metadata.customers}
      warehouses={metadata.warehouses}
      products={metadata.products.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        unitCode: p.unitCode,
        defaultUnitPrice: p.sellingPrice,
        taxRate: p.taxRate,
        trackInventory: p.trackInventory,
        balancesByWarehouse: p.balancesByWarehouse,
      }))}
      initialData={{
        id: order.id,
        counterpartyId: order.customerId,
        branchId: order.branchId,
        documentNumber: order.orderNumber,
        primaryDate: order.orderDate.slice(0, 10),
        secondaryDate: order.expectedDeliveryDate
          ? order.expectedDeliveryDate.slice(0, 10)
          : "",
        discountType: order.discountType,
        discountValue: String(order.discountValue),
        notes: order.notes ?? "",
        terms: order.terms ?? "",
        items: order.items.map((item) => ({
          productId: item.productId,
          description: item.description ?? "",
          quantity: String(item.quantity),
          unitPrice: String(item.unitPrice),
          discountType: item.discountType,
          discountValue: String(item.discountValue),
          taxRate: String(item.taxRate),
        })),
      }}
    />
  );
}

export default function EditSalesOrderPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <EditSalesOrderServer params={params} />
    </Suspense>
  );
}

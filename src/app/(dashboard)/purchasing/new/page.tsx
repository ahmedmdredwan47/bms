import { Suspense } from "react";
import type { Metadata } from "next";
import { CommercialDocumentForm } from "@/components/modules/commercial/line-items-document-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getPurchasingFormMetadata } from "@/services/purchasing.service";

export const metadata: Metadata = {
  title: "New Purchase Order",
};

async function NewPurchaseOrderServer() {
  const { userId, company } = await requireAuthorizedModuleContext("operations:write");
  const metadata = await getPurchasingFormMetadata(userId, company.id);

  return (
    <CommercialDocumentForm
      kind="purchase_order"
      mode="create"
      companyName={company.name}
      companyCurrency={metadata.companyCurrency}
      backHref="/purchasing"
      backLabel="Back to purchase orders"
      eyebrow={`${company.name} · Purchasing`}
      title="Create Purchase Order"
      description="Create a supplier purchase order with landed unit costs, discounts, taxes, and destination warehouse."
      submitLabel="Create purchase order"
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
    />
  );
}

export default function NewPurchaseOrderPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <NewPurchaseOrderServer />
    </Suspense>
  );
}

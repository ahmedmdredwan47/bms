import { Suspense } from "react";
import type { Metadata } from "next";
import { CommercialDocumentForm } from "@/components/modules/commercial/line-items-document-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getPurchasingFormMetadata } from "@/services/purchasing.service";

export const metadata: Metadata = {
  title: "Post Supplier Bill",
};

async function NewSupplierBillServer() {
  const { userId, company } = await requireAuthorizedModuleContext("operations:approve");
  const metadata = await getPurchasingFormMetadata(userId, company.id);

  return (
    <CommercialDocumentForm
      kind="supplier_bill"
      mode="create"
      companyName={company.name}
      companyCurrency={metadata.companyCurrency}
      backHref="/purchasing/bills"
      backLabel="Back to supplier bills"
      eyebrow={`${company.name} · Purchasing`}
      title="Post Supplier Bill"
      description="Record a direct supplier bill for expenses, services, or non-PO purchases with discounts and taxes."
      submitLabel="Post supplier bill"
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

export default function NewSupplierBillPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <NewSupplierBillServer />
    </Suspense>
  );
}

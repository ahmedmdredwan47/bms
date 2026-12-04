import { Suspense } from "react";
import type { Metadata } from "next";
import { CommercialDocumentForm } from "@/components/modules/commercial/line-items-document-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getSalesFormMetadata } from "@/services/sales.service";

export const metadata: Metadata = {
  title: "New Direct Invoice",
};

async function NewDirectInvoiceServer() {
  const { userId, company } = await requireAuthorizedModuleContext("operations:approve");
  const metadata = await getSalesFormMetadata(userId, company.id);

  return (
    <CommercialDocumentForm
      kind="sales_invoice"
      mode="create"
      companyName={company.name}
      companyCurrency={metadata.companyCurrency}
      allowNegativeStock={metadata.allowNegativeStock}
      backHref="/sales/invoices"
      backLabel="Back to invoices"
      eyebrow={`${company.name} · Sales`}
      title="Issue Direct Invoice"
      description="Create and immediately issue an invoice with atomic warehouse stock deduction."
      submitLabel="Issue invoice"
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
    />
  );
}

export default function NewDirectInvoicePage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <NewDirectInvoiceServer />
    </Suspense>
  );
}

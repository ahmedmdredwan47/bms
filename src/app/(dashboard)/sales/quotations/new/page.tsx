import { Suspense } from "react";
import type { Metadata } from "next";
import { CommercialDocumentForm } from "@/components/modules/commercial/line-items-document-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getSalesFormMetadata } from "@/services/sales.service";

export const metadata: Metadata = {
  title: "New Sales Quotation",
};

async function NewQuotationServer() {
  const { userId, company } = await requireAuthorizedModuleContext("operations:write");
  const metadata = await getSalesFormMetadata(userId, company.id);

  return (
    <CommercialDocumentForm
      kind="sales_quotation"
      mode="create"
      companyName={company.name}
      companyCurrency={metadata.companyCurrency}
      allowNegativeStock={metadata.allowNegativeStock}
      backHref="/sales/quotations"
      backLabel="Back to quotations"
      eyebrow={`${company.name} · Sales`}
      title="Create Sales Quotation"
      description="Prepare a customer quote with line discounts, document discounts, and applicable taxes."
      submitLabel="Create quotation"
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

export default function NewQuotationPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <NewQuotationServer />
    </Suspense>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import { CommercialDocumentForm } from "@/components/modules/commercial/line-items-document-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getSalesFormMetadata } from "@/services/sales.service";

export const metadata: Metadata = {
  title: "New Sales Order",
};

async function NewSalesOrderServer() {
  const { userId, company } = await requireAuthorizedModuleContext("operations:write");
  const metadata = await getSalesFormMetadata(userId, company.id);

  return (
    <CommercialDocumentForm
      kind="sales_order"
      mode="create"
      companyName={company.name}
      companyCurrency={metadata.companyCurrency}
      allowNegativeStock={metadata.allowNegativeStock}
      backHref="/sales"
      backLabel="Back to sales orders"
      eyebrow={`${company.name} · Sales`}
      title="Create Sales Order"
      description="Create a customer sales order with discounts, taxes, and fulfillment warehouse."
      submitLabel="Create sales order"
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

export default function NewSalesOrderPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <NewSalesOrderServer />
    </Suspense>
  );
}

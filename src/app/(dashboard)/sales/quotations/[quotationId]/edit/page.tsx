import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CommercialDocumentForm } from "@/components/modules/commercial/line-items-document-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CommercialServiceError } from "@/services/commercial.shared";
import { getSalesFormMetadata, getSalesQuotationById } from "@/services/sales.service";

export const metadata: Metadata = {
  title: "Edit Sales Quotation",
};

async function EditQuotationServer({
  params,
}: {
  params: Promise<{ quotationId: string }>;
}) {
  const [{ userId, company }, { quotationId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:write"),
    params,
  ]);

  let quotation;
  try {
    quotation = await getSalesQuotationById(userId, company.id, quotationId);
  } catch (error) {
    if (error instanceof CommercialServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  if (quotation.status !== "DRAFT") {
    redirect(`/sales/quotations/${quotation.id}`);
  }

  const metadata = await getSalesFormMetadata(userId, company.id);

  return (
    <CommercialDocumentForm
      kind="sales_quotation"
      mode="edit"
      companyName={company.name}
      companyCurrency={quotation.currency}
      allowNegativeStock={metadata.allowNegativeStock}
      backHref={`/sales/quotations/${quotation.id}`}
      backLabel={`Back to ${quotation.quotationNumber}`}
      eyebrow={`${company.name} · Sales`}
      title={`Edit ${quotation.quotationNumber}`}
      description="Update draft quotation items and pricing before sending."
      submitLabel="Save quotation changes"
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
        id: quotation.id,
        counterpartyId: quotation.customerId,
        branchId: quotation.branchId,
        documentNumber: quotation.quotationNumber,
        primaryDate: quotation.quoteDate.slice(0, 10),
        secondaryDate: quotation.validUntil ? quotation.validUntil.slice(0, 10) : "",
        discountType: quotation.discountType,
        discountValue: String(quotation.discountValue),
        notes: quotation.notes ?? "",
        terms: quotation.terms ?? "",
        items: quotation.items.map((item) => ({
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

export default function EditQuotationPage({
  params,
}: {
  params: Promise<{ quotationId: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <EditQuotationServer params={params} />
    </Suspense>
  );
}

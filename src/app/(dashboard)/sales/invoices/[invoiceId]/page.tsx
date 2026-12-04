import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SalesInvoiceDetailView } from "@/components/modules/sales/sales-invoice-detail-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CommercialServiceError } from "@/services/commercial.shared";
import { getSalesInvoiceById } from "@/services/sales.service";

export const metadata: Metadata = {
  title: "Sales Invoice Details",
};

async function SalesInvoiceDetailServer({
  params,
}: {
  params: Promise<{ invoiceId: string }>;
}) {
  const [{ userId, company, canApprove }, { invoiceId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    params,
  ]);

  let invoice;
  try {
    invoice = await getSalesInvoiceById(userId, company.id, invoiceId);
  } catch (error) {
    if (error instanceof CommercialServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  return (
    <SalesInvoiceDetailView
      companyName={company.name}
      invoice={invoice}
      canApprove={canApprove}
    />
  );
}

export default function SalesInvoiceDetailPage({
  params,
}: {
  params: Promise<{ invoiceId: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SalesInvoiceDetailServer params={params} />
    </Suspense>
  );
}

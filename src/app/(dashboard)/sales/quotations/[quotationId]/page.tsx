import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SalesQuotationDetailView } from "@/components/modules/sales/sales-quotation-detail-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CommercialServiceError } from "@/services/commercial.shared";
import { getSalesQuotationById } from "@/services/sales.service";

export const metadata: Metadata = {
  title: "Quotation Details",
};

async function SalesQuotationDetailServer({
  params,
}: {
  params: Promise<{ quotationId: string }>;
}) {
  const [{ userId, company, canWrite, canApprove }, { quotationId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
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

  return (
    <SalesQuotationDetailView
      companyName={company.name}
      quotation={quotation}
      canWrite={canWrite}
      canApprove={canApprove}
    />
  );
}

export default function SalesQuotationDetailPage({
  params,
}: {
  params: Promise<{ quotationId: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SalesQuotationDetailServer params={params} />
    </Suspense>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SupplierBillDetailView } from "@/components/modules/purchasing/supplier-bill-detail-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CommercialServiceError } from "@/services/commercial.shared";
import { getSupplierBillById } from "@/services/purchasing.service";

export const metadata: Metadata = {
  title: "Supplier Bill Details",
};

async function SupplierBillDetailServer({
  params,
}: {
  params: Promise<{ billId: string }>;
}) {
  const [{ userId, company, canApprove }, { billId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    params,
  ]);

  let bill;
  try {
    bill = await getSupplierBillById(userId, company.id, billId);
  } catch (error) {
    if (error instanceof CommercialServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  return (
    <SupplierBillDetailView
      companyName={company.name}
      bill={bill}
      canApprove={canApprove}
    />
  );
}

export default function SupplierBillDetailPage({
  params,
}: {
  params: Promise<{ billId: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SupplierBillDetailServer params={params} />
    </Suspense>
  );
}

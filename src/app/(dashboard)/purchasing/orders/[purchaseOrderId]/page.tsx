import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PurchaseOrderDetailView } from "@/components/modules/purchasing/purchase-order-detail-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CommercialServiceError } from "@/services/commercial.shared";
import { getPurchaseOrderById } from "@/services/purchasing.service";

export const metadata: Metadata = {
  title: "Purchase Order Details",
};

async function PurchaseOrderDetailServer({
  params,
}: {
  params: Promise<{ purchaseOrderId: string }>;
}) {
  const [{ userId, company, canWrite, canApprove }, { purchaseOrderId }] =
    await Promise.all([requireAuthorizedModuleContext("operations:read"), params]);

  let purchaseOrder;
  try {
    purchaseOrder = await getPurchaseOrderById(userId, company.id, purchaseOrderId);
  } catch (error) {
    if (error instanceof CommercialServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  return (
    <PurchaseOrderDetailView
      companyName={company.name}
      purchaseOrder={purchaseOrder}
      canWrite={canWrite}
      canApprove={canApprove}
    />
  );
}

export default function PurchaseOrderDetailPage({
  params,
}: {
  params: Promise<{ purchaseOrderId: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <PurchaseOrderDetailServer params={params} />
    </Suspense>
  );
}

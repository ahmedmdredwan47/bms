import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SalesOrderDetailView } from "@/components/modules/sales/sales-order-detail-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CommercialServiceError } from "@/services/commercial.shared";
import { getSalesOrderById } from "@/services/sales.service";

export const metadata: Metadata = {
  title: "Sales Order Details",
};

async function SalesOrderDetailServer({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const [{ userId, company, canWrite, canApprove }, { orderId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    params,
  ]);

  let order;
  try {
    order = await getSalesOrderById(userId, company.id, orderId);
  } catch (error) {
    if (error instanceof CommercialServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  return (
    <SalesOrderDetailView
      companyName={company.name}
      order={order}
      canWrite={canWrite}
      canApprove={canApprove}
    />
  );
}

export default function SalesOrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SalesOrderDetailServer params={params} />
    </Suspense>
  );
}

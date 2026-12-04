import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomerDetailView } from "@/components/modules/customers/customer-detail-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getCustomerById } from "@/services/customer.service";
import { CatalogServiceError } from "@/services/master-data.shared";

export const metadata: Metadata = {
  title: "Customer Details",
};

async function CustomerDetailServer({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const [{ userId, company, canWrite, canArchive }, { customerId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
    params,
  ]);

  let customer;
  try {
    customer = await getCustomerById(userId, company.id, customerId);
  } catch (error) {
    if (error instanceof CatalogServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  return (
    <CustomerDetailView
      companyName={company.name}
      companyCurrency={company.currency}
      customer={customer}
      canWrite={canWrite}
      canArchive={canArchive}
    />
  );
}

export default function CustomerDetailPage(props: PageProps<"/customers/[customerId]">) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <CustomerDetailServer params={props.params} />
    </Suspense>
  );
}

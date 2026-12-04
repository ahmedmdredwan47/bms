import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CustomerForm } from "@/components/modules/customers/customer-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getCustomerById } from "@/services/customer.service";
import { CatalogServiceError } from "@/services/master-data.shared";

export const metadata: Metadata = {
  title: "Edit Customer",
};

async function EditCustomerServer({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const [{ userId, company }, { customerId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:write"),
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

  if (customer.status === "ARCHIVED") {
    redirect(`/customers/${customer.id}`);
  }

  return (
    <CustomerForm
      mode="edit"
      companyName={company.name}
      companyCurrency={company.currency}
      branches={company.branches.filter((b) => b.isActive)}
      initialCustomer={customer}
    />
  );
}

export default function EditCustomerPage(
  props: PageProps<"/customers/[customerId]/edit">
) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <EditCustomerServer params={props.params} />
    </Suspense>
  );
}

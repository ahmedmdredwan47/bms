import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerForm } from "@/components/modules/customers/customer-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";

export const metadata: Metadata = {
  title: "New Customer",
};

async function NewCustomerServer() {
  const { company } = await requireAuthorizedModuleContext("operations:write");

  return (
    <CustomerForm
      mode="create"
      companyName={company.name}
      companyCurrency={company.currency}
      branches={company.branches.filter((b) => b.isActive)}
    />
  );
}

export default function NewCustomerPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <NewCustomerServer />
    </Suspense>
  );
}

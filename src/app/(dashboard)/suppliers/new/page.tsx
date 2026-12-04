import { Suspense } from "react";
import type { Metadata } from "next";
import { SupplierForm } from "@/components/modules/suppliers/supplier-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";

export const metadata: Metadata = {
  title: "New Supplier",
};

async function NewSupplierServer() {
  const { company } = await requireAuthorizedModuleContext("operations:write");

  return (
    <SupplierForm
      mode="create"
      companyName={company.name}
      companyCurrency={company.currency}
      branches={company.branches.filter((b) => b.isActive)}
    />
  );
}

export default function NewSupplierPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <NewSupplierServer />
    </Suspense>
  );
}

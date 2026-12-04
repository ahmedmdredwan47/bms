import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SupplierForm } from "@/components/modules/suppliers/supplier-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CatalogServiceError } from "@/services/master-data.shared";
import { getSupplierById } from "@/services/supplier.service";

export const metadata: Metadata = {
  title: "Edit Supplier",
};

async function EditSupplierServer({
  params,
}: {
  params: Promise<{ supplierId: string }>;
}) {
  const [{ userId, company }, { supplierId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:write"),
    params,
  ]);

  let supplier;
  try {
    supplier = await getSupplierById(userId, company.id, supplierId);
  } catch (error) {
    if (error instanceof CatalogServiceError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  if (supplier.status === "ARCHIVED") {
    redirect(`/suppliers/${supplier.id}`);
  }

  return (
    <SupplierForm
      mode="edit"
      companyName={company.name}
      companyCurrency={company.currency}
      branches={company.branches.filter((b) => b.isActive)}
      initialSupplier={supplier}
    />
  );
}

export default function EditSupplierPage(
  props: PageProps<"/suppliers/[supplierId]/edit">
) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <EditSupplierServer params={props.params} />
    </Suspense>
  );
}

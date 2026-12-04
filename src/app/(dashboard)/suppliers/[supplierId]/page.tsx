import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SupplierDetailView } from "@/components/modules/suppliers/supplier-detail-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { CatalogServiceError } from "@/services/master-data.shared";
import { getSupplierById } from "@/services/supplier.service";

export const metadata: Metadata = {
  title: "Supplier Details",
};

async function SupplierDetailServer({
  params,
}: {
  params: Promise<{ supplierId: string }>;
}) {
  const [{ userId, company, canWrite, canArchive }, { supplierId }] = await Promise.all([
    requireAuthorizedModuleContext("operations:read"),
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

  return (
    <SupplierDetailView
      companyName={company.name}
      companyCurrency={company.currency}
      supplier={supplier}
      canWrite={canWrite}
      canArchive={canArchive}
    />
  );
}

export default function SupplierDetailPage(props: PageProps<"/suppliers/[supplierId]">) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <SupplierDetailServer params={props.params} />
    </Suspense>
  );
}

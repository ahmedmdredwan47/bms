import { Suspense } from "react";
import type { Metadata } from "next";
import { WarehousesView } from "@/components/modules/inventory/warehouses-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import {
  listLowStockAlerts,
  listWarehousesWithInventory,
} from "@/services/inventory.service";

export const metadata: Metadata = {
  title: "Warehouses & Stock Policy",
};

async function InventoryWarehousesServer() {
  const { userId, company, canManageBranches, canUpdateCompany } =
    await requireAuthorizedModuleContext("operations:read");

  const [warehouses, alertSummary] = await Promise.all([
    listWarehousesWithInventory(userId, company.id),
    listLowStockAlerts(userId, company.id, { page: 1, pageSize: 1 }),
  ]);

  return (
    <WarehousesView
      companyId={company.id}
      companyName={company.name}
      companyCurrency={company.currency}
      allowNegativeStock={company.allowNegativeStock ?? false}
      warehouses={warehouses}
      alertCount={alertSummary.summary.totalAlerts}
      canManageBranches={canManageBranches}
      canUpdateCompany={canUpdateCompany}
    />
  );
}

export default function InventoryWarehousesPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <InventoryWarehousesServer />
    </Suspense>
  );
}

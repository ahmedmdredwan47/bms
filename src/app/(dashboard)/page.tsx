import { Suspense } from "react";
import type { Metadata } from "next";
import { ProtectedPageGate } from "@/components/auth/protected-page-gate";
import {
  DashboardOverviewClient,
  type LiveDashboardOverviewPayload,
} from "@/components/dashboard/dashboard-overview-client";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { LivePlatformStrip } from "@/components/system/live-platform-strip";
import { Skeleton } from "@/components/ui/skeleton";
import { getPrismaClient } from "@/db/prisma";
import { requireWorkspaceContext } from "@/lib/auth/tenant";
import { hasCompanyPermission } from "@/lib/rbac";
import { getAccountingOverviewMetrics } from "@/services/financial-reports.service";

export const metadata: Metadata = {
  title: "Dashboard",
};

async function DashboardLiveServer({
  platformStatusSlot,
}: {
  platformStatusSlot: React.ReactNode;
}) {
  const { session, workspace } = await requireWorkspaceContext();
  let liveOverview: LiveDashboardOverviewPayload | undefined;

  if (workspace.activeCompany) {
    const companyId = workspace.activeCompany.id;
    const prisma = getPrismaClient();
    const canReadAccounting = hasCompanyPermission(
      workspace.activeCompany.role,
      "accounting:read"
    );
    const canWriteOperations = hasCompanyPermission(
      workspace.activeCompany.role,
      "operations:write"
    );

    const [ordersCount, totalSkus, lowStockBalances] = await Promise.all([
      prisma.salesOrder.count({
        where: { companyId, status: { not: "CANCELLED" } },
      }),
      prisma.product.count({
        where: { companyId, status: "ACTIVE" },
      }),
      prisma.stockBalance.count({
        where: { companyId, quantityOnHand: { lte: 5 } },
      }),
    ]);

    if (canReadAccounting) {
      const overview = await getAccountingOverviewMetrics(session.user.id, companyId);
      liveOverview = {
        hasAccountingAccess: true,
        canWriteOperations,
        company: overview.company,
        kpis: overview.kpis,
        dailySeries: overview.dailySeries,
        expenseBreakdown: overview.expenseBreakdown,
        recentTransactions: overview.recentTransactions,
        recentActivity: overview.recentActivity,
        ordersCount,
        totalSkus,
        lowStockCount: lowStockBalances,
      };
    } else {
      const recentAuditLogs = await prisma.auditLog.findMany({
        where: { companyId },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          action: true,
          targetType: true,
          targetId: true,
          createdAt: true,
          actor: { select: { name: true } },
        },
      });

      liveOverview = {
        hasAccountingAccess: false,
        canWriteOperations,
        company: {
          id: workspace.activeCompany.id,
          name: workspace.activeCompany.name,
          currency: workspace.activeCompany.currency,
        },
        kpis: {
          cashAndBank: 0,
          accountsReceivable: 0,
          inventoryAsset: 0,
          accountsPayable: 0,
          grniAccrued: 0,
          totalRevenue: 0,
          totalCogs: 0,
          totalOperatingExpenses: 0,
          netProfit: 0,
          currentMonthRevenue: 0,
          previousMonthRevenue: 0,
          currentMonthExpenses: 0,
          previousMonthExpenses: 0,
        },
        dailySeries: [],
        expenseBreakdown: [],
        recentTransactions: [],
        recentActivity: recentAuditLogs.map((log) => ({
          id: log.id,
          action: log.action,
          targetType: log.targetType,
          targetId: log.targetId,
          actorName: log.actor?.name ?? "System",
          createdAt: log.createdAt.toISOString(),
        })),
        ordersCount,
        totalSkus,
        lowStockCount: lowStockBalances,
      };
    }
  }

  return (
    <DashboardOverviewClient
      liveOverview={liveOverview}
      platformStatusSlot={platformStatusSlot}
    />
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <ProtectedPageGate permission="operations:read">
        <DashboardLiveServer
          platformStatusSlot={
            <Suspense
              fallback={
                <Skeleton
                  className="h-12 w-full rounded-xl"
                  aria-label="Checking live platform readiness"
                />
              }
            >
              <LivePlatformStrip />
            </Suspense>
          }
        />
      </ProtectedPageGate>
    </Suspense>
  );
}

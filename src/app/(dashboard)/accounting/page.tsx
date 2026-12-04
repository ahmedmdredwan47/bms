import { Suspense } from "react";
import { AccountingOverviewView } from "@/components/modules/accounting/accounting-overview-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import {
  getAccountingOverviewMetrics,
  getArApAgingReport,
} from "@/services/financial-reports.service";

async function AccountingOverviewContent() {
  const ctx = await requireAuthorizedModuleContext("accounting:read");
  const [overview, reconciliation] = await Promise.all([
    getAccountingOverviewMetrics(ctx.userId, ctx.company.id),
    getArApAgingReport(ctx.userId, ctx.company.id),
  ]);

  return (
    <AccountingOverviewView
      overview={overview}
      reconciliation={reconciliation}
      canPost={ctx.canPostAccounting}
    />
  );
}

export default function AccountingPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <AccountingOverviewContent />
    </Suspense>
  );
}

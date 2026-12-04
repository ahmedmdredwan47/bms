import { Suspense } from "react";
import { AccountingPeriodsView } from "@/components/modules/accounting/accounting-periods-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { listAccountingPeriods } from "@/services/accounting.service";

async function PeriodsContent() {
  const ctx = await requireAuthorizedModuleContext("accounting:read");
  const data = await listAccountingPeriods(ctx.userId, ctx.company.id);
  return (
    <AccountingPeriodsView
      company={data.company}
      initialPeriods={data.periods}
      canManage={ctx.canManageAccounting}
    />
  );
}

export default function AccountingPeriodsPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <PeriodsContent />
    </Suspense>
  );
}

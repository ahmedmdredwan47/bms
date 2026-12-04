import { Suspense } from "react";
import { ReceivablesPayablesView } from "@/components/modules/accounting/receivables-payables-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getArApAgingReport } from "@/services/financial-reports.service";

async function AgingContent() {
  const ctx = await requireAuthorizedModuleContext("accounting:read");
  const report = await getArApAgingReport(ctx.userId, ctx.company.id);
  return <ReceivablesPayablesView report={report} />;
}

export default function ReceivablesPayablesPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <AgingContent />
    </Suspense>
  );
}

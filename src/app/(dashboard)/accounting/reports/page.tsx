import { Suspense } from "react";
import { FinancialReportsView } from "@/components/modules/accounting/financial-reports-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import {
  getBalanceSheetReport,
  getCashFlowReport,
  getProfitAndLossReport,
  getTrialBalanceReport,
} from "@/services/financial-reports.service";

async function FinancialReportsContent() {
  const ctx = await requireAuthorizedModuleContext("accounting:read");
  const [profitLoss, balanceSheet, trialBalance, cashFlow] = await Promise.all([
    getProfitAndLossReport(ctx.userId, ctx.company.id),
    getBalanceSheetReport(ctx.userId, ctx.company.id),
    getTrialBalanceReport(ctx.userId, ctx.company.id),
    getCashFlowReport(ctx.userId, ctx.company.id),
  ]);

  return (
    <FinancialReportsView
      initialBundle={{
        company: profitLoss.company,
        profitLoss,
        balanceSheet,
        trialBalance,
        cashFlow,
      }}
    />
  );
}

export default function AccountingReportsPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <FinancialReportsContent />
    </Suspense>
  );
}

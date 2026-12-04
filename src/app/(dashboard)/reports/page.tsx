import { Suspense } from "react";
import type { Metadata } from "next";
import { ReportsView } from "@/components/modules/reports-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import {
  getBalanceSheetReport,
  getCashFlowReport,
  getProfitAndLossReport,
  getTrialBalanceReport,
} from "@/services/financial-reports.service";

export const metadata: Metadata = {
  title: "Financial Reports",
};

async function ReportsServer() {
  const ctx = await requireAuthorizedModuleContext("accounting:read");
  const [profitLoss, balanceSheet, trialBalance, cashFlow] = await Promise.all([
    getProfitAndLossReport(ctx.userId, ctx.company.id),
    getBalanceSheetReport(ctx.userId, ctx.company.id),
    getTrialBalanceReport(ctx.userId, ctx.company.id),
    getCashFlowReport(ctx.userId, ctx.company.id),
  ]);

  return (
    <ReportsView
      liveBundle={{
        company: profitLoss.company,
        profitLoss,
        balanceSheet,
        trialBalance,
        cashFlow,
      }}
    />
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <ReportsServer />
    </Suspense>
  );
}

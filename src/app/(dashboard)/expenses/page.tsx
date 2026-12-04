import { Suspense } from "react";
import type { Metadata } from "next";
import { ExpensesView } from "@/components/modules/expenses-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getExpenseMetadata, listExpenses } from "@/services/accounting.service";

export const metadata: Metadata = {
  title: "Expenses",
};

async function ExpensesServer() {
  const ctx = await requireAuthorizedModuleContext("accounting:read");
  const [expensesResult, metadata] = await Promise.all([
    listExpenses(ctx.userId, ctx.company.id, { pageSize: 50 }),
    getExpenseMetadata(ctx.userId, ctx.company.id),
  ]);

  return (
    <ExpensesView
      liveData={{
        company: metadata.company,
        items: expensesResult.items,
        summary: expensesResult.summary,
        metadata: {
          branches: metadata.branches,
          suppliers: metadata.suppliers,
          expenseAccounts: metadata.expenseAccounts,
          financialAccounts: metadata.financialAccounts,
        },
      }}
      canPost={ctx.canPostAccounting}
    />
  );
}

export default function ExpensesPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <ExpensesServer />
    </Suspense>
  );
}

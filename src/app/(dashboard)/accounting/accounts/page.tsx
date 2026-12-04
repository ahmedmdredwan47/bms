import { Suspense } from "react";
import { ChartOfAccountsView } from "@/components/modules/accounting/chart-of-accounts-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { listLedgerAccounts } from "@/services/accounting.service";

async function AccountsContent() {
  const ctx = await requireAuthorizedModuleContext("accounting:read");
  const data = await listLedgerAccounts(ctx.userId, ctx.company.id);
  return (
    <ChartOfAccountsView
      company={data.company}
      initialAccounts={data.accounts}
      canManage={ctx.canManageAccounting}
    />
  );
}

export default function AccountingAccountsPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <AccountsContent />
    </Suspense>
  );
}

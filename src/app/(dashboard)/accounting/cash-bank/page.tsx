import { Suspense } from "react";
import { CashBankView } from "@/components/modules/accounting/cash-bank-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { listFinancialAccounts } from "@/services/accounting.service";

async function CashBankContent() {
  const ctx = await requireAuthorizedModuleContext("accounting:read");
  const data = await listFinancialAccounts(ctx.userId, ctx.company.id);
  return (
    <CashBankView
      initialData={data}
      canPost={ctx.canPostAccounting}
      canManage={ctx.canManageAccounting}
    />
  );
}

export default function CashBankPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <CashBankContent />
    </Suspense>
  );
}

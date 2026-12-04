import { Suspense } from "react";
import { GeneralLedgerView } from "@/components/modules/accounting/general-ledger-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getGeneralLedger, listLedgerAccounts } from "@/services/accounting.service";

async function GeneralLedgerContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    accountId?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
}) {
  const [searchParams, ctx] = await Promise.all([
    searchParamsPromise,
    requireAuthorizedModuleContext("accounting:read"),
  ]);

  const [ledger, coa] = await Promise.all([
    getGeneralLedger(ctx.userId, ctx.company.id, {
      accountId: searchParams.accountId,
      dateFrom: searchParams.dateFrom,
      dateTo: searchParams.dateTo,
      pageSize: 100,
    }),
    listLedgerAccounts(ctx.userId, ctx.company.id),
  ]);

  return (
    <GeneralLedgerView
      initialData={ledger}
      accounts={coa.accounts}
      initialAccountId={searchParams.accountId}
      initialDateFrom={searchParams.dateFrom}
      initialDateTo={searchParams.dateTo}
    />
  );
}

export default function GeneralLedgerPage(props: {
  searchParams: Promise<{ accountId?: string; dateFrom?: string; dateTo?: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <GeneralLedgerContent searchParamsPromise={props.searchParams} />
    </Suspense>
  );
}

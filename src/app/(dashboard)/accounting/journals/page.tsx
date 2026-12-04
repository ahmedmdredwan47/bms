import { Suspense } from "react";
import { JournalEntriesView } from "@/components/modules/accounting/journal-entries-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { listJournalEntries } from "@/services/accounting.service";

async function JournalsContent() {
  const ctx = await requireAuthorizedModuleContext("accounting:read");
  const data = await listJournalEntries(ctx.userId, ctx.company.id, { pageSize: 50 });
  return (
    <JournalEntriesView
      company={{
        id: ctx.company.id,
        name: ctx.company.name,
        currency: ctx.company.currency,
      }}
      initialItems={data.items}
      canPost={ctx.canPostAccounting}
    />
  );
}

export default function AccountingJournalsPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <JournalsContent />
    </Suspense>
  );
}

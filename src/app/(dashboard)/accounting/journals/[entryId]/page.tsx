import { Suspense } from "react";
import { JournalEntryDetailView } from "@/components/modules/accounting/journal-entry-detail-view";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { getJournalEntryById } from "@/services/accounting.service";

async function JournalDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ entryId: string }>;
}) {
  const [{ entryId }, ctx] = await Promise.all([
    paramsPromise,
    requireAuthorizedModuleContext("accounting:read"),
  ]);

  const entry = await getJournalEntryById(ctx.userId, ctx.company.id, entryId);
  return <JournalEntryDetailView entry={entry} canPost={ctx.canPostAccounting} />;
}

export default function JournalEntryDetailPage(props: {
  params: Promise<{ entryId: string }>;
}) {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <JournalDetailContent paramsPromise={props.params} />
    </Suspense>
  );
}

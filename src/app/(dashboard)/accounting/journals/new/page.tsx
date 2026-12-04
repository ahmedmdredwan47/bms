import { Suspense } from "react";
import { JournalEntryForm } from "@/components/modules/accounting/journal-entry-form";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";
import { getPrismaClient } from "@/db/prisma";
import { requireAuthorizedModuleContext } from "@/lib/auth/page-context";
import { listLedgerAccounts } from "@/services/accounting.service";

async function NewJournalContent() {
  const ctx = await requireAuthorizedModuleContext("accounting:post");
  const prisma = getPrismaClient();
  const [coa, branches] = await Promise.all([
    listLedgerAccounts(ctx.userId, ctx.company.id, { isActive: "ACTIVE" }),
    prisma.branch.findMany({
      where: { companyId: ctx.company.id, isActive: true },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const directAccounts = coa.accounts.filter((a) => a.allowDirectPosting);

  return (
    <JournalEntryForm
      company={coa.company}
      accounts={directAccounts}
      branches={branches}
    />
  );
}

export default function NewJournalEntryPage() {
  return (
    <Suspense fallback={<DashboardLoadingSkeleton />}>
      <NewJournalContent />
    </Suspense>
  );
}

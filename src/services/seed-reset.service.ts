import "server-only";

import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import { SEED_COMPANIES, SEED_USERS } from "@/services/seed.service";

export interface ResetDemoSummary {
  companiesDeleted: number;
  usersDeleted: number;
}

/**
 * Explicitly removes only the deterministic demo companies and demo users created by `db:seed`.
 * Non-demo companies and real/bootstrap administrator accounts are never touched.
 */
export async function resetDemoData(options?: {
  prisma?: PrismaClient;
}): Promise<ResetDemoSummary> {
  const prisma = options?.prisma ?? getPrismaClient();

  const demoSlugs = SEED_COMPANIES.map((c) => c.slug);
  const demoEmails = SEED_USERS.map((u) => u.email);

  const companies = await prisma.company.findMany({
    where: { slug: { in: demoSlugs } },
    select: { id: true },
  });
  const demoCompanyIds = companies.map((c) => c.id);

  const users = await prisma.user.findMany({
    where: { email: { in: demoEmails } },
    select: { id: true },
  });
  const demoUserIds = users.map((u) => u.id);

  await prisma.$transaction(
    async (tx) => {
      if (demoCompanyIds.length > 0) {
        // Clear Restrict FKs on operational/financial tables before deleting companies
        await tx.cashTransfer.deleteMany({
          where: { companyId: { in: demoCompanyIds } },
        });
        await tx.expensePayment.deleteMany({
          where: { companyId: { in: demoCompanyIds } },
        });
        await tx.expense.deleteMany({
          where: { companyId: { in: demoCompanyIds } },
        });
        await tx.customerPayment.deleteMany({
          where: { companyId: { in: demoCompanyIds } },
        });
        await tx.supplierPayment.deleteMany({
          where: { companyId: { in: demoCompanyIds } },
        });
        await tx.supplierBillItem.deleteMany({
          where: { companyId: { in: demoCompanyIds } },
        });
        await tx.supplierBill.deleteMany({
          where: { companyId: { in: demoCompanyIds } },
        });
        await tx.financialAccount.deleteMany({
          where: { companyId: { in: demoCompanyIds } },
        });

        await tx.accountingPeriod.updateMany({
          where: { companyId: { in: demoCompanyIds } },
          data: { closingEntryId: null },
        });
        await tx.journalEntry.updateMany({
          where: { companyId: { in: demoCompanyIds }, status: "DRAFT" },
          data: { reversalOfId: null },
        });

        // Deleting the company row triggers cascade cleanup; the DB immutability trigger
        // explicitly permits journal entry deletion when the parent company is being removed.
        await tx.company.deleteMany({
          where: { id: { in: demoCompanyIds } },
        });
      }

      if (demoUserIds.length > 0) {
        await tx.user.deleteMany({
          where: { id: { in: demoUserIds } },
        });
      }
    },
    { timeout: 30_000 }
  );

  return {
    companiesDeleted: demoCompanyIds.length,
    usersDeleted: demoUserIds.length,
  };
}

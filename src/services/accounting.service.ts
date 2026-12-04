import "server-only";

import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import { getPrismaClient } from "@/db/prisma";
import {
  canMemberAccessBranch,
  requireCompanyPermission,
  TenantAuthorizationError,
  type VerifiedMembershipRecord,
} from "@/lib/auth/tenant";
import { computePaginationWindow } from "@/services/master-data.shared";
import { escapeCsvCell } from "@/services/commercial.shared";
import { resolveAccessibleBranchScope } from "@/services/inventory.service";
import {
  AccountingServiceError,
  assertBalancedJournalLines,
  buildDateRangeFilter,
  computeSignedBalance,
  defaultCashFlowCategoryForSubType,
  defaultNormalBalanceForType,
  normalizeAccountingCode,
  roundMoney,
  toDec,
  toMoneyNumber,
  ZERO_DEC,
} from "@/services/accounting.shared";
import {
  allocateUniqueEntryNumberInTx,
  computeFiscalPeriodSlot,
  ensureCompanyAccountingSetupInTx,
  getSystemAccountsMapInTx,
  postReversalJournalEntryInTx,
  postSystemJournalEntryInTx,
  resolveOpenAccountingPeriodInTx,
} from "@/services/accounting-posting.service";
import {
  accountingPeriodActionSchema,
  accountingPeriodCreateSchema,
  generalLedgerQuerySchema,
  journalEntryQuerySchema,
  ledgerAccountInputSchema,
  ledgerAccountQuerySchema,
  ledgerAccountUpdateSchema,
  manualJournalEntryInputSchema,
  reverseJournalEntrySchema,
  type AccountingPeriodActionInput,
  type AccountingPeriodCreateInput,
  type GeneralLedgerQueryInput,
  type JournalEntryQueryInput,
  type LedgerAccountInput,
  type LedgerAccountQueryInput,
  type LedgerAccountUpdateInput,
  type ManualJournalEntryInput,
  type ReverseJournalEntryInput,
} from "@/validation/accounting.schema";

export * from "@/services/expenses-cash.service";

function assertRecordBranchAccess(
  membership: VerifiedMembershipRecord,
  branchId: string
): void {
  if (!canMemberAccessBranch(membership, branchId)) {
    throw new TenantAuthorizationError(
      "FORBIDDEN_BRANCH_ACCESS",
      "You do not have access to this branch.",
      403
    );
  }
}

function parseSchemaInput<TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown,
  fallbackMessage: string
): z.output<TSchema> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldIssues: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const pathKey = issue.path.length > 0 ? issue.path.join(".") : "_form";
      fieldIssues[pathKey] = [...(fieldIssues[pathKey] ?? []), issue.message];
    }
    throw new AccountingServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? fallbackMessage,
      400,
      fieldIssues
    );
  }
  return parsed.data;
}

export async function listLedgerAccounts(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<LedgerAccountQueryInput>,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:read");
  const query = parseSchemaInput(
    ledgerAccountQuerySchema,
    rawQuery ?? {},
    "Invalid ledger account query."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const existingCount = await prisma.ledgerAccount.count({ where: { companyId } });
  if (existingCount === 0) {
    await prisma.$transaction((tx) =>
      ensureCompanyAccountingSetupInTx(tx, companyId, actorUserId)
    );
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, currency: true, fiscalYearStartMonth: true },
  });
  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const asOfEnd = query.asOfDate
    ? new Date(`${query.asOfDate.slice(0, 10)}T23:59:59.999Z`)
    : null;

  const [allAccounts, lineAggs] = await Promise.all([
    prisma.ledgerAccount.findMany({
      where: {
        companyId,
        ...(query.type !== "ALL" ? { type: query.type } : {}),
        ...(query.isActive !== "ALL" ? { isActive: query.isActive === "ACTIVE" } : {}),
        ...(query.search
          ? {
              OR: [
                { code: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
                { description: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        parentAccount: { select: { id: true, code: true, name: true } },
        financialAccounts: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ code: "asc" }],
    }),
    prisma.journalEntryLine.groupBy({
      by: ["accountId"],
      where: {
        companyId,
        journalEntry: {
          companyId,
          status: "POSTED",
          ...(asOfEnd ? { entryDate: { lte: asOfEnd } } : {}),
        },
      },
      _sum: { debit: true, credit: true },
      _count: { _all: true },
    }),
  ]);

  const statsMap = new Map(lineAggs.map((row) => [row.accountId, row]));

  const accounts = allAccounts.map((acc) => {
    const agg = statsMap.get(acc.id);
    const debitTotal = roundMoney(toDec(agg?._sum.debit));
    const creditTotal = roundMoney(toDec(agg?._sum.credit));
    const netBalance = computeSignedBalance(acc.normalBalance, debitTotal, creditTotal);
    return {
      id: acc.id,
      code: acc.code,
      name: acc.name,
      description: acc.description,
      type: acc.type,
      subType: acc.subType,
      normalBalance: acc.normalBalance,
      cashFlowCategory: acc.cashFlowCategory,
      systemCode: acc.systemCode,
      isSystem: acc.isSystem,
      allowDirectPosting: acc.allowDirectPosting,
      isActive: acc.isActive,
      parentAccountId: acc.parentAccount?.id ?? null,
      parentAccountLabel: acc.parentAccount
        ? `${acc.parentAccount.code} ${acc.parentAccount.name}`
        : null,
      financialAccountNames: acc.financialAccounts.map((f) => `${f.code} ${f.name}`),
      debitTotal: toMoneyNumber(debitTotal),
      creditTotal: toMoneyNumber(creditTotal),
      balance: toMoneyNumber(netBalance),
      entryCount: agg?._count._all ?? 0,
    };
  });

  const typeCounts = {
    ASSET: 0,
    LIABILITY: 0,
    EQUITY: 0,
    REVENUE: 0,
    EXPENSE: 0,
  };
  for (const acc of accounts) {
    typeCounts[acc.type] += 1;
  }

  return {
    company,
    accounts,
    summary: {
      totalAccounts: accounts.length,
      activeAccounts: accounts.filter((a) => a.isActive).length,
      typeCounts,
    },
  };
}

export async function createLedgerAccount(
  actorUserId: string,
  companyId: string,
  input: LedgerAccountInput,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:manage");
  const data = parseSchemaInput(
    ledgerAccountInputSchema,
    input,
    "Invalid ledger account payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const codeNormalized = normalizeAccountingCode(data.code);
    const dup = await tx.ledgerAccount.findUnique({
      where: { companyId_codeNormalized: { companyId, codeNormalized } },
      select: { id: true },
    });
    if (dup) {
      throw new AccountingServiceError(
        "DUPLICATE_CODE",
        `Account code "${data.code}" already exists in this company.`,
        409,
        { code: [`Code "${data.code}" is already in use.`] }
      );
    }

    if (data.parentAccountId) {
      const parent = await tx.ledgerAccount.findFirst({
        where: { id: data.parentAccountId, companyId },
        select: { id: true, type: true },
      });
      if (!parent) {
        throw new AccountingServiceError(
          "NOT_FOUND",
          "Parent ledger account was not found.",
          404
        );
      }
      if (parent.type !== data.type) {
        throw new AccountingServiceError(
          "INVALID_ACCOUNT_TYPE",
          "Parent account must have the same account type.",
          400
        );
      }
    }

    const account = await tx.ledgerAccount.create({
      data: {
        companyId,
        code: data.code.trim().toUpperCase(),
        codeNormalized,
        name: data.name,
        description: data.description,
        type: data.type,
        subType: data.subType,
        normalBalance: defaultNormalBalanceForType(data.type),
        cashFlowCategory:
          data.cashFlowCategory ?? defaultCashFlowCategoryForSubType(data.subType),
        parentAccountId: data.parentAccountId ?? null,
        isSystem: false,
        allowDirectPosting: data.allowDirectPosting,
        isActive: data.isActive,
        createdById: actorUserId,
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "LEDGER_ACCOUNT_CREATED",
        targetType: "LedgerAccount",
        targetId: account.id,
        metadata: {
          code: account.code,
          name: account.name,
          type: account.type,
          subType: account.subType,
        },
      },
    });

    return account;
  });
}

export async function updateLedgerAccount(
  actorUserId: string,
  companyId: string,
  accountId: string,
  input: LedgerAccountUpdateInput,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:manage");
  const data = parseSchemaInput(
    ledgerAccountUpdateSchema,
    input,
    "Invalid ledger account update payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.ledgerAccount.findFirst({
      where: { id: accountId, companyId },
      include: { _count: { select: { journalLines: true } } },
    });
    if (!existing) {
      throw new AccountingServiceError("NOT_FOUND", "Ledger account was not found.", 404);
    }

    if (existing.isSystem) {
      if (data.isActive === false) {
        throw new AccountingServiceError(
          "SYSTEM_ACCOUNT_PROTECTED",
          `System account ${existing.code} (${existing.name}) cannot be deactivated because automated postings depend on it.`,
          409
        );
      }
      if (data.subType && data.subType !== existing.subType) {
        throw new AccountingServiceError(
          "SYSTEM_ACCOUNT_PROTECTED",
          `System account classification (${existing.subType}) cannot be altered.`,
          409
        );
      }
    }

    if (
      !existing.isSystem &&
      existing._count.journalLines > 0 &&
      data.subType &&
      data.subType !== existing.subType
    ) {
      throw new AccountingServiceError(
        "ACCOUNT_HAS_ENTRIES",
        "Cannot change account sub-type after journal entries have posted to this account.",
        409
      );
    }

    let nextCode = existing.code;
    let nextCodeNormalized = existing.codeNormalized;
    if (data.code) {
      const normalized = normalizeAccountingCode(data.code);
      if (normalized !== existing.codeNormalized) {
        const dup = await tx.ledgerAccount.findUnique({
          where: { companyId_codeNormalized: { companyId, codeNormalized: normalized } },
          select: { id: true },
        });
        if (dup && dup.id !== existing.id) {
          throw new AccountingServiceError(
            "DUPLICATE_CODE",
            `Account code "${data.code}" is already in use.`,
            409,
            { code: [`Code "${data.code}" is already in use.`] }
          );
        }
        nextCode = data.code.trim().toUpperCase();
        nextCodeNormalized = normalized;
      }
    }

    if (data.parentAccountId !== undefined && data.parentAccountId !== null) {
      if (data.parentAccountId === existing.id) {
        throw new AccountingServiceError(
          "INVALID_INPUT",
          "An account cannot be its own parent.",
          400
        );
      }
      const parent = await tx.ledgerAccount.findFirst({
        where: { id: data.parentAccountId, companyId },
        select: { id: true, type: true },
      });
      if (!parent || parent.type !== existing.type) {
        throw new AccountingServiceError(
          "INVALID_ACCOUNT_TYPE",
          "Parent account must exist in the company with the same account type.",
          400
        );
      }
    }

    const updated = await tx.ledgerAccount.update({
      where: { id_companyId: { id: accountId, companyId } },
      data: {
        code: nextCode,
        codeNormalized: nextCodeNormalized,
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.subType !== undefined ? { subType: data.subType } : {}),
        ...(data.cashFlowCategory !== undefined
          ? { cashFlowCategory: data.cashFlowCategory }
          : {}),
        ...(data.parentAccountId !== undefined
          ? { parentAccountId: data.parentAccountId }
          : {}),
        ...(data.allowDirectPosting !== undefined
          ? { allowDirectPosting: data.allowDirectPosting }
          : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "LEDGER_ACCOUNT_UPDATED",
        targetType: "LedgerAccount",
        targetId: updated.id,
        metadata: {
          code: updated.code,
          name: updated.name,
          isActive: updated.isActive,
        },
      },
    });

    return updated;
  });
}

export async function listAccountingPeriods(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:read");
  const prisma = prismaClient ?? getPrismaClient();

  const count = await prisma.accountingPeriod.count({ where: { companyId } });
  if (count === 0) {
    await prisma.$transaction((tx) =>
      ensureCompanyAccountingSetupInTx(tx, companyId, actorUserId)
    );
  }

  const [company, periods, entryStats] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true, currency: true, fiscalYearStartMonth: true },
    }),
    prisma.accountingPeriod.findMany({
      where: { companyId },
      orderBy: [{ fiscalYear: "desc" }, { periodNumber: "desc" }],
      include: {
        closedBy: { select: { name: true, email: true } },
        reopenedBy: { select: { name: true, email: true } },
        closingEntry: { select: { id: true, entryNumber: true } },
      },
    }),
    prisma.journalEntry.groupBy({
      by: ["periodId", "status"],
      where: { companyId },
      _count: { _all: true },
    }),
  ]);

  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const statsMap = new Map<string, { posted: number; draft: number }>();
  for (const row of entryStats) {
    const entry = statsMap.get(row.periodId) ?? { posted: 0, draft: 0 };
    if (row.status === "POSTED") {
      entry.posted = row._count._all;
    } else {
      entry.draft = row._count._all;
    }
    statsMap.set(row.periodId, entry);
  }

  return {
    company,
    periods: periods.map((p) => {
      const counts = statsMap.get(p.id) ?? { posted: 0, draft: 0 };
      return {
        id: p.id,
        name: p.name,
        fiscalYear: p.fiscalYear,
        periodNumber: p.periodNumber,
        startDate: p.startDate.toISOString(),
        endDate: p.endDate.toISOString(),
        status: p.status,
        postedEntriesCount: counts.posted,
        draftEntriesCount: counts.draft,
        closedAt: p.closedAt ? p.closedAt.toISOString() : null,
        closedByName: p.closedBy?.name ?? p.closedBy?.email ?? null,
        reopenedAt: p.reopenedAt ? p.reopenedAt.toISOString() : null,
        reopenedByName: p.reopenedBy?.name ?? p.reopenedBy?.email ?? null,
        closingEntryId: p.closingEntry?.id ?? null,
        closingEntryNumber: p.closingEntry?.entryNumber ?? null,
        notes: p.notes,
      };
    }),
  };
}

export async function generateFiscalYearPeriods(
  actorUserId: string,
  companyId: string,
  input: AccountingPeriodCreateInput,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:manage");
  const data = parseSchemaInput(
    accountingPeriodCreateSchema,
    input,
    "Invalid fiscal year."
  );
  const prisma = prismaClient ?? getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const company = await tx.company.findUnique({
      where: { id: companyId },
      select: { id: true, fiscalYearStartMonth: true },
    });
    if (!company) {
      throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
    }

    const existing = await tx.accountingPeriod.findMany({
      where: { companyId, fiscalYear: data.fiscalYear },
      select: { periodNumber: true },
    });
    const existingSet = new Set(existing.map((e) => e.periodNumber));

    let createdCount = 0;
    for (let periodNumber = 1; periodNumber <= 12; periodNumber += 1) {
      if (existingSet.has(periodNumber)) continue;
      const slot = computeFiscalPeriodSlot(
        data.fiscalYear,
        periodNumber,
        company.fiscalYearStartMonth
      );
      const overlap = await tx.accountingPeriod.findFirst({
        where: {
          companyId,
          startDate: { lte: slot.endDate },
          endDate: { gte: slot.startDate },
        },
        select: { id: true, name: true },
      });
      if (overlap) {
        throw new AccountingServiceError(
          "PERIOD_OVERLAP",
          `Period ${slot.name} overlaps with existing period "${overlap.name}".`,
          409
        );
      }

      await tx.accountingPeriod.create({
        data: {
          companyId,
          name: slot.name,
          fiscalYear: slot.fiscalYear,
          periodNumber: slot.periodNumber,
          startDate: slot.startDate,
          endDate: slot.endDate,
          status: "OPEN",
        },
      });
      createdCount += 1;
    }

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "ACCOUNTING_PERIODS_GENERATED",
        targetType: "AccountingPeriod",
        targetId: `${companyId}-FY${data.fiscalYear}`,
        metadata: { fiscalYear: data.fiscalYear, createdCount },
      },
    });

    return { fiscalYear: data.fiscalYear, createdCount };
  });
}

export async function transitionAccountingPeriod(
  actorUserId: string,
  companyId: string,
  periodId: string,
  input: AccountingPeriodActionInput,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:manage");
  const data = parseSchemaInput(
    accountingPeriodActionSchema,
    input,
    "Invalid accounting period action."
  );
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const period = await tx.accountingPeriod.findFirst({
      where: { id: periodId, companyId },
    });
    if (!period) {
      throw new AccountingServiceError(
        "NOT_FOUND",
        "Accounting period was not found.",
        404
      );
    }

    const now = new Date();

    if (data.action === "CLOSE") {
      if (period.status !== "OPEN") {
        throw new AccountingServiceError(
          "PERIOD_CLOSED",
          `Period "${period.name}" is already ${period.status.toLowerCase()}.`,
          409
        );
      }

      const draftCount = await tx.journalEntry.count({
        where: { companyId, periodId: period.id, status: "DRAFT" },
      });
      if (draftCount > 0) {
        throw new AccountingServiceError(
          "INVALID_INPUT",
          `Post or discard ${draftCount} draft journal entry(s) in "${period.name}" before closing the period.`,
          409
        );
      }

      let closingEntryId: string | null = period.closingEntryId;

      if (data.closeYearEndToRetainedEarnings) {
        const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
        const retainedEarnings = setup.requireBySystemCode("RETAINED_EARNINGS");
        const fyStartPeriod = computeFiscalPeriodSlot(
          period.fiscalYear,
          1,
          setup.company.fiscalYearStartMonth
        );

        const pnlAggs = await tx.journalEntryLine.groupBy({
          by: ["accountId"],
          where: {
            companyId,
            journalEntry: {
              companyId,
              status: "POSTED",
              entryDate: { gte: fyStartPeriod.startDate, lte: period.endDate },
            },
            account: {
              type: { in: ["REVENUE", "EXPENSE"] },
            },
          },
          _sum: { debit: true, credit: true },
        });

        const accountLookup = new Map(setup.ledgerAccounts.map((a) => [a.id, a]));
        const closingLines: Array<{
          accountId: string;
          debit: Prisma.Decimal;
          credit: Prisma.Decimal;
          description: string;
        }> = [];
        let netIncome = ZERO_DEC;

        for (const agg of pnlAggs) {
          const account = accountLookup.get(agg.accountId);
          if (!account) continue;
          const debitSum = roundMoney(toDec(agg._sum.debit));
          const creditSum = roundMoney(toDec(agg._sum.credit));
          const creditMinusDebit = roundMoney(creditSum.minus(debitSum));
          if (creditMinusDebit.eq(0)) continue;

          netIncome = netIncome.plus(creditMinusDebit);
          if (creditMinusDebit.gt(0)) {
            closingLines.push({
              accountId: account.id,
              debit: creditMinusDebit,
              credit: ZERO_DEC,
              description: `Year-end close ${account.code} ${account.name}`,
            });
          } else {
            closingLines.push({
              accountId: account.id,
              debit: ZERO_DEC,
              credit: creditMinusDebit.abs(),
              description: `Year-end close ${account.code} ${account.name}`,
            });
          }
        }

        netIncome = roundMoney(netIncome);
        if (closingLines.length > 0 && !netIncome.eq(0)) {
          closingLines.push({
            accountId: retainedEarnings.id,
            debit: netIncome.lt(0) ? netIncome.abs() : ZERO_DEC,
            credit: netIncome.gt(0) ? netIncome : ZERO_DEC,
            description: `Transfer FY ${period.fiscalYear} net income to Retained Earnings`,
          });

          const closingEntry = await postSystemJournalEntryInTx(tx, {
            companyId,
            entryDate: period.endDate,
            sourceType: "PERIOD_CLOSING",
            sourceId: `${period.id}-CLOSE`,
            reference: `CLOSE-${period.fiscalYear}-${period.periodNumber}`,
            description: `Year-end closing entry through ${period.name} (FY ${period.fiscalYear})`,
            currency: setup.company.currency,
            postedById: actorUserId,
            createdById: actorUserId,
            lines: closingLines,
          });
          closingEntryId = closingEntry.id;
        }
      }

      await tx.accountingPeriod.update({
        where: { id_companyId: { id: period.id, companyId } },
        data: {
          status: "CLOSED",
          closedAt: now,
          closedById: actorUserId,
          closingEntryId,
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
        },
      });
    } else if (data.action === "REOPEN") {
      if (period.status === "LOCKED") {
        throw new AccountingServiceError(
          "PERIOD_CLOSED",
          `Period "${period.name}" is permanently locked and cannot be reopened.`,
          409
        );
      }
      if (period.status === "OPEN") {
        throw new AccountingServiceError(
          "INVALID_INPUT",
          `Period "${period.name}" is already open.`,
          409
        );
      }

      const priorClosingEntryId = period.closingEntryId;

      // Reopen first so the reversal entry can post into the same period date range
      await tx.accountingPeriod.update({
        where: { id_companyId: { id: period.id, companyId } },
        data: {
          status: "OPEN",
          reopenedAt: now,
          reopenedById: actorUserId,
          closingEntryId: null,
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
        },
      });

      if (priorClosingEntryId) {
        const closingJe = await tx.journalEntry.findFirst({
          where: { id: priorClosingEntryId, companyId },
          include: { reversedBy: { select: { id: true } } },
        });
        if (closingJe && !closingJe.reversedBy) {
          await postReversalJournalEntryInTx(tx, {
            companyId,
            originalEntryId: closingJe.id,
            reason: `Period "${period.name}" reopened`,
            reversalDate: period.endDate,
            sourceType: "PERIOD_CLOSING",
            sourceId: `${closingJe.id}-REOPEN`,
            actorUserId,
          });
        }
      }
    } else {
      if (period.status === "LOCKED") {
        throw new AccountingServiceError(
          "PERIOD_CLOSED",
          `Period "${period.name}" is already permanently locked.`,
          409
        );
      }
      if (period.status === "OPEN") {
        const draftCount = await tx.journalEntry.count({
          where: { companyId, periodId: period.id, status: "DRAFT" },
        });
        if (draftCount > 0) {
          throw new AccountingServiceError(
            "INVALID_INPUT",
            `Close or discard ${draftCount} draft entry(s) before locking "${period.name}".`,
            409
          );
        }
      }

      await tx.accountingPeriod.update({
        where: { id_companyId: { id: period.id, companyId } },
        data: {
          status: "LOCKED",
          closedAt: period.closedAt ?? now,
          closedById: period.closedById ?? actorUserId,
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
        },
      });
    }

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: `ACCOUNTING_PERIOD_${data.action}`,
        targetType: "AccountingPeriod",
        targetId: period.id,
        metadata: {
          name: period.name,
          fiscalYear: period.fiscalYear,
          action: data.action,
          closeYearEndToRetainedEarnings: data.closeYearEndToRetainedEarnings,
        },
      },
    });
  });

  const refreshed = await prisma.accountingPeriod.findFirst({
    where: { id: periodId, companyId },
  });
  return refreshed;
}

export async function listJournalEntries(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<JournalEntryQueryInput>,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const query = parseSchemaInput(
    journalEntryQuerySchema,
    rawQuery ?? {},
    "Invalid journal entry query."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );
  const dateFilter = buildDateRangeFilter(query.dateFrom, query.dateTo);

  const where: Prisma.JournalEntryWhereInput = {
    companyId,
    ...(branchScope && branchScope.length > 0
      ? {
          OR: [{ branchId: { in: branchScope } }, { branchId: null }],
        }
      : branchScope !== null
        ? { branchId: null }
        : {}),
    ...(query.status !== "ALL" ? { status: query.status } : {}),
    ...(query.sourceType !== "ALL" ? { sourceType: query.sourceType } : {}),
    ...(query.periodId ? { periodId: query.periodId } : {}),
    ...(query.accountId ? { lines: { some: { accountId: query.accountId } } } : {}),
    ...(dateFilter ? { entryDate: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { entryNumber: { contains: query.search, mode: "insensitive" } },
            { reference: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, postedCount, draftCount, volumeAgg] = await Promise.all([
    prisma.journalEntry.count({ where }),
    prisma.journalEntry.count({ where: { ...where, status: "POSTED" } }),
    prisma.journalEntry.count({ where: { ...where, status: "DRAFT" } }),
    prisma.journalEntry.aggregate({
      where: { ...where, status: "POSTED" },
      _sum: { totalDebit: true, totalCredit: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.JournalEntryOrderByWithRelationInput
  > = {
    entryDate: (dir) => ({ entryDate: dir }),
    entryNumber: (dir) => ({ entryNumber: dir }),
    totalDebit: (dir) => ({ totalDebit: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  const rows =
    total > 0
      ? await prisma.journalEntry.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "desc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            branch: { select: { id: true, code: true, name: true } },
            period: { select: { id: true, name: true, status: true } },
            reversedBy: { select: { id: true, entryNumber: true } },
            reversalOf: { select: { id: true, entryNumber: true } },
            postedBy: { select: { name: true, email: true } },
            _count: { select: { lines: true } },
          },
        })
      : [];

  return {
    items: rows.map((row) => ({
      id: row.id,
      entryNumber: row.entryNumber,
      entryDate: row.entryDate.toISOString(),
      status: row.status,
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      reference: row.reference,
      description: row.description,
      currency: row.currency,
      totalDebit: toMoneyNumber(row.totalDebit),
      totalCredit: toMoneyNumber(row.totalCredit),
      lineCount: row._count.lines,
      branchId: row.branch?.id ?? null,
      branchName: row.branch?.name ?? null,
      periodId: row.period.id,
      periodName: row.period.name,
      periodStatus: row.period.status,
      reversalOfId: row.reversalOf?.id ?? null,
      reversalOfNumber: row.reversalOf?.entryNumber ?? null,
      reversedById: row.reversedBy?.id ?? null,
      reversedByNumber: row.reversedBy?.entryNumber ?? null,
      postedAt: row.postedAt ? row.postedAt.toISOString() : null,
      postedByName: row.postedBy?.name ?? row.postedBy?.email ?? null,
    })),
    pagination: {
      page: pagination.page,
      pageSize: query.pageSize,
      total,
      totalPages: pagination.totalPages,
      hasNextPage: pagination.hasNextPage,
      hasPreviousPage: pagination.hasPreviousPage,
    },
    summary: {
      total,
      postedCount,
      draftCount,
      totalPostedDebit: toMoneyNumber(volumeAgg._sum.totalDebit),
      totalPostedCredit: toMoneyNumber(volumeAgg._sum.totalCredit),
    },
  };
}

export async function getJournalEntryById(
  actorUserId: string,
  companyId: string,
  entryId: string,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:read");
  const prisma = prismaClient ?? getPrismaClient();

  const row = await prisma.journalEntry.findFirst({
    where: { id: entryId, companyId },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      period: { select: { id: true, name: true, status: true, fiscalYear: true } },
      reversalOf: { select: { id: true, entryNumber: true, entryDate: true } },
      reversedBy: { select: { id: true, entryNumber: true, entryDate: true } },
      postedBy: { select: { name: true, email: true } },
      createdBy: { select: { name: true, email: true } },
      lines: {
        orderBy: { lineNumber: "asc" },
        include: {
          account: {
            select: {
              id: true,
              code: true,
              name: true,
              type: true,
              subType: true,
              normalBalance: true,
            },
          },
          branch: { select: { id: true, code: true, name: true } },
          customer: { select: { id: true, code: true, name: true } },
          supplier: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });

  if (!row) {
    throw new AccountingServiceError("NOT_FOUND", "Journal entry not found.", 404);
  }

  const auditLogs = await prisma.auditLog.findMany({
    where: { companyId, targetType: "JournalEntry", targetId: row.id },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { actor: { select: { name: true, email: true } } },
  });

  return {
    id: row.id,
    entryNumber: row.entryNumber,
    entryDate: row.entryDate.toISOString(),
    status: row.status,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    reference: row.reference,
    description: row.description,
    currency: row.currency,
    totalDebit: toMoneyNumber(row.totalDebit),
    totalCredit: toMoneyNumber(row.totalCredit),
    branchId: row.branch?.id ?? null,
    branchName: row.branch?.name ?? null,
    periodId: row.period.id,
    periodName: row.period.name,
    periodStatus: row.period.status,
    reversalOfId: row.reversalOf?.id ?? null,
    reversalOfNumber: row.reversalOf?.entryNumber ?? null,
    reversedById: row.reversedBy?.id ?? null,
    reversedByNumber: row.reversedBy?.entryNumber ?? null,
    reversalReason: row.reversalReason,
    postedAt: row.postedAt ? row.postedAt.toISOString() : null,
    postedByName: row.postedBy?.name ?? row.postedBy?.email ?? null,
    createdByName: row.createdBy?.name ?? row.createdBy?.email ?? null,
    createdAt: row.createdAt.toISOString(),
    lines: row.lines.map((line) => ({
      id: line.id,
      lineNumber: line.lineNumber,
      accountId: line.account.id,
      accountCode: line.account.code,
      accountName: line.account.name,
      accountType: line.account.type,
      branchId: line.branch?.id ?? null,
      branchName: line.branch?.name ?? null,
      customerId: line.customer?.id ?? null,
      customerName: line.customer?.name ?? null,
      supplierId: line.supplier?.id ?? null,
      supplierName: line.supplier?.name ?? null,
      description: line.description,
      debit: toMoneyNumber(line.debit),
      credit: toMoneyNumber(line.credit),
    })),
    auditLogs: auditLogs.map((log) => ({
      id: log.id,
      action: log.action,
      actorName: log.actor?.name ?? log.actor?.email ?? null,
      createdAt: log.createdAt.toISOString(),
      metadata: log.metadata,
    })),
  };
}

export async function createManualJournalEntry(
  actorUserId: string,
  companyId: string,
  input: ManualJournalEntryInput,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:post"
  );
  const data = parseSchemaInput(
    manualJournalEntryInputSchema,
    input,
    "Invalid manual journal entry payload."
  );
  const prisma = prismaClient ?? getPrismaClient();
  const entryDate = new Date(data.entryDate);

  const createdId = await prisma.$transaction(async (tx) => {
    const setup = await ensureCompanyAccountingSetupInTx(tx, companyId, actorUserId);

    if (data.idempotencyKey) {
      const existing = await tx.journalEntry.findUnique({
        where: {
          companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
        },
        select: { id: true },
      });
      if (existing) {
        return existing.id;
      }
    }

    if (data.branchId) {
      const branch = await tx.branch.findFirst({
        where: { id: data.branchId, companyId, isActive: true },
        select: { id: true },
      });
      if (!branch) {
        throw new AccountingServiceError("NOT_FOUND", "Branch was not found.", 404);
      }
      assertRecordBranchAccess(membership, branch.id);
    }

    const customerIds = Array.from(
      new Set(
        data.lines.map((l) => l.customerId).filter((id): id is string => Boolean(id))
      )
    );
    if (customerIds.length > 0) {
      const count = await tx.customer.count({
        where: { companyId, id: { in: customerIds } },
      });
      if (count !== customerIds.length) {
        throw new AccountingServiceError(
          "NOT_FOUND",
          "One or more customers do not belong to the company.",
          404
        );
      }
    }

    const supplierIds = Array.from(
      new Set(
        data.lines.map((l) => l.supplierId).filter((id): id is string => Boolean(id))
      )
    );
    if (supplierIds.length > 0) {
      const count = await tx.supplier.count({
        where: { companyId, id: { in: supplierIds } },
      });
      if (count !== supplierIds.length) {
        throw new AccountingServiceError(
          "NOT_FOUND",
          "One or more suppliers do not belong to the company.",
          404
        );
      }
    }

    if (data.status === "POSTED") {
      const entry = await postSystemJournalEntryInTx(tx, {
        companyId,
        branchId: data.branchId ?? null,
        entryDate,
        sourceType: data.sourceType,
        reference: data.reference ?? null,
        description: data.description,
        currency: setup.company.currency,
        entryNumber: data.entryNumber ?? null,
        idempotencyKey: data.idempotencyKey ?? null,
        postedById: actorUserId,
        createdById: actorUserId,
        enforceDirectPostingCheck: true,
        lines: data.lines.map((l) => ({
          accountId: l.accountId,
          branchId: l.branchId ?? data.branchId ?? null,
          customerId: l.customerId ?? null,
          supplierId: l.supplierId ?? null,
          description: l.description ?? null,
          debit: toDec(l.debit),
          credit: toDec(l.credit),
        })),
      });
      return entry.id;
    }

    const period = await resolveOpenAccountingPeriodInTx(
      tx,
      companyId,
      entryDate,
      setup.company.fiscalYearStartMonth
    );
    const normalizedLines = data.lines.map((line) => ({
      accountId: line.accountId,
      branchId: line.branchId ?? data.branchId ?? null,
      customerId: line.customerId ?? null,
      supplierId: line.supplierId ?? null,
      description: line.description ?? null,
      debit: roundMoney(toDec(line.debit)),
      credit: roundMoney(toDec(line.credit)),
    }));
    const { totalDebit, totalCredit } = assertBalancedJournalLines(normalizedLines);

    const accountIds = Array.from(new Set(normalizedLines.map((l) => l.accountId)));
    const accounts = await tx.ledgerAccount.findMany({
      where: { companyId, id: { in: accountIds } },
      select: {
        id: true,
        code: true,
        name: true,
        isActive: true,
        allowDirectPosting: true,
      },
    });
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    for (const accId of accountIds) {
      const acc = accMap.get(accId);
      if (!acc) {
        throw new AccountingServiceError("NOT_FOUND", `Account ${accId} not found.`, 404);
      }
      if (!acc.isActive) {
        throw new AccountingServiceError(
          "ACCOUNT_INACTIVE",
          `Account ${acc.code} is inactive.`,
          409
        );
      }
      if (!acc.allowDirectPosting) {
        throw new AccountingServiceError(
          "DIRECT_POSTING_DISALLOWED",
          `Direct posting disallowed on control account ${acc.code} (${acc.name}).`,
          400
        );
      }
    }

    const allocated = await allocateUniqueEntryNumberInTx(
      tx,
      companyId,
      data.entryNumber
    );
    const draft = await tx.journalEntry.create({
      data: {
        companyId,
        branchId: data.branchId ?? null,
        periodId: period.id,
        entryNumber: allocated.entryNumber,
        entryNumberNormalized: allocated.entryNumberNormalized,
        entryDate,
        status: "DRAFT",
        sourceType: data.sourceType,
        reference: data.reference ?? null,
        description: data.description,
        currency: setup.company.currency,
        totalDebit,
        totalCredit,
        idempotencyKey: data.idempotencyKey ?? null,
        createdById: actorUserId,
        lines: {
          create: normalizedLines.map((line, index) => ({
            lineNumber: index + 1,
            accountId: line.accountId,
            branchId: line.branchId,
            customerId: line.customerId,
            supplierId: line.supplierId,
            description: line.description,
            debit: line.debit,
            credit: line.credit,
          })),
        },
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "JOURNAL_ENTRY_DRAFT_CREATED",
        targetType: "JournalEntry",
        targetId: draft.id,
        metadata: {
          entryNumber: draft.entryNumber,
          totalDebit: totalDebit.toFixed(2),
        },
      },
    });

    return draft.id;
  });

  return getJournalEntryById(actorUserId, companyId, createdId, prisma);
}

export async function postDraftJournalEntry(
  actorUserId: string,
  companyId: string,
  entryId: string,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:post");
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const entry = await tx.journalEntry.findFirst({
      where: { id: entryId, companyId },
      include: {
        lines: {
          include: {
            account: {
              select: {
                id: true,
                code: true,
                name: true,
                isActive: true,
                allowDirectPosting: true,
              },
            },
          },
        },
      },
    });
    if (!entry) {
      throw new AccountingServiceError("NOT_FOUND", "Journal entry not found.", 404);
    }
    if (entry.status !== "DRAFT") {
      throw new AccountingServiceError(
        "ENTRY_IMMUTABLE",
        `Journal entry ${entry.entryNumber} is already posted.`,
        409
      );
    }

    const period = await resolveOpenAccountingPeriodInTx(tx, companyId, entry.entryDate);
    for (const line of entry.lines) {
      if (!line.account.isActive) {
        throw new AccountingServiceError(
          "ACCOUNT_INACTIVE",
          `Account ${line.account.code} is inactive.`,
          409
        );
      }
      if (!line.account.allowDirectPosting) {
        throw new AccountingServiceError(
          "DIRECT_POSTING_DISALLOWED",
          `Direct posting disallowed on ${line.account.code}.`,
          400
        );
      }
    }

    const { totalDebit, totalCredit } = assertBalancedJournalLines(entry.lines);

    await tx.journalEntry.update({
      where: { id_companyId: { id: entry.id, companyId } },
      data: {
        status: "POSTED",
        periodId: period.id,
        totalDebit,
        totalCredit,
        postedAt: new Date(),
        postedById: actorUserId,
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "JOURNAL_ENTRY_POSTED",
        targetType: "JournalEntry",
        targetId: entry.id,
        metadata: {
          entryNumber: entry.entryNumber,
          totalDebit: totalDebit.toFixed(2),
          source: "DRAFT_POSTED",
        },
      },
    });
  });

  return getJournalEntryById(actorUserId, companyId, entryId, prisma);
}

export async function reverseJournalEntry(
  actorUserId: string,
  companyId: string,
  entryId: string,
  input: ReverseJournalEntryInput,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:post");
  const data = parseSchemaInput(
    reverseJournalEntrySchema,
    input,
    "Invalid journal entry reversal request."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const reversalId = await prisma.$transaction(async (tx) => {
    const reversal = await postReversalJournalEntryInTx(tx, {
      companyId,
      originalEntryId: entryId,
      reason: data.reason,
      reversalDate: data.reversalDate ? new Date(data.reversalDate) : null,
      actorUserId,
      idempotencyKey: data.idempotencyKey ?? null,
    });
    return reversal.id;
  });

  return getJournalEntryById(actorUserId, companyId, reversalId, prisma);
}

export async function getGeneralLedger(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<GeneralLedgerQueryInput>,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const query = parseSchemaInput(
    generalLedgerQuerySchema,
    rawQuery ?? {},
    "Invalid general ledger query."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, currency: true },
  });
  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );
  const dateFilter = buildDateRangeFilter(query.dateFrom, query.dateTo);

  const branchFilter: Prisma.JournalEntryLineWhereInput =
    branchScope && branchScope.length > 0
      ? {
          OR: [{ branchId: { in: branchScope } }, { branchId: null }],
        }
      : branchScope !== null
        ? { branchId: null }
        : {};

  const entryFilter: Prisma.JournalEntryWhereInput = {
    companyId,
    status: "POSTED",
    ...(query.sourceType !== "ALL" ? { sourceType: query.sourceType } : {}),
    ...(dateFilter ? { entryDate: dateFilter } : {}),
  };

  const where: Prisma.JournalEntryLineWhereInput = {
    companyId,
    ...branchFilter,
    ...(query.accountId ? { accountId: query.accountId } : {}),
    journalEntry: entryFilter,
    ...(query.search
      ? {
          OR: [
            { description: { contains: query.search, mode: "insensitive" } },
            {
              journalEntry: {
                entryNumber: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              journalEntry: {
                reference: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              journalEntry: {
                description: { contains: query.search, mode: "insensitive" },
              },
            },
            { account: { code: { contains: query.search, mode: "insensitive" } } },
            { account: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const selectedAccount = query.accountId
    ? await prisma.ledgerAccount.findFirst({
        where: { id: query.accountId, companyId },
      })
    : null;

  let openingBalance = ZERO_DEC;
  if (selectedAccount && query.dateFrom) {
    const startBefore = new Date(`${query.dateFrom.slice(0, 10)}T00:00:00.000Z`);
    const openingAgg = await prisma.journalEntryLine.aggregate({
      where: {
        companyId,
        accountId: selectedAccount.id,
        ...branchFilter,
        journalEntry: {
          companyId,
          status: "POSTED",
          entryDate: { lt: startBefore },
        },
      },
      _sum: { debit: true, credit: true },
    });
    openingBalance = computeSignedBalance(
      selectedAccount.normalBalance,
      roundMoney(toDec(openingAgg._sum.debit)),
      roundMoney(toDec(openingAgg._sum.credit))
    );
  }

  const [total, periodAgg] = await Promise.all([
    prisma.journalEntryLine.count({ where }),
    prisma.journalEntryLine.aggregate({
      where,
      _sum: { debit: true, credit: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);

  let priorDelta = ZERO_DEC;
  if (selectedAccount && pagination.skip > 0) {
    const priorRows = await prisma.journalEntryLine.findMany({
      where,
      orderBy: [
        { journalEntry: { entryDate: "asc" } },
        { journalEntryId: "asc" },
        { lineNumber: "asc" },
      ],
      take: pagination.skip,
      select: { debit: true, credit: true },
    });
    for (const r of priorRows) {
      priorDelta = priorDelta.plus(
        computeSignedBalance(
          selectedAccount.normalBalance,
          toDec(r.debit),
          toDec(r.credit)
        )
      );
    }
  }

  const rows =
    total > 0
      ? await prisma.journalEntryLine.findMany({
          where,
          orderBy: [
            { journalEntry: { entryDate: "asc" } },
            { journalEntryId: "asc" },
            { lineNumber: "asc" },
          ],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            account: {
              select: {
                id: true,
                code: true,
                name: true,
                type: true,
                normalBalance: true,
              },
            },
            branch: { select: { id: true, name: true } },
            customer: { select: { id: true, name: true } },
            supplier: { select: { id: true, name: true } },
            journalEntry: {
              select: {
                id: true,
                entryNumber: true,
                entryDate: true,
                sourceType: true,
                sourceId: true,
                reference: true,
                description: true,
              },
            },
          },
        })
      : [];

  let running = roundMoney(openingBalance.plus(priorDelta));
  const lines = rows.map((row) => {
    const debit = roundMoney(toDec(row.debit));
    const credit = roundMoney(toDec(row.credit));
    let runningBalance: number | null = null;
    if (selectedAccount) {
      running = roundMoney(
        running.plus(computeSignedBalance(selectedAccount.normalBalance, debit, credit))
      );
      runningBalance = toMoneyNumber(running);
    }

    return {
      id: row.id,
      journalEntryId: row.journalEntry.id,
      entryNumber: row.journalEntry.entryNumber,
      entryDate: row.journalEntry.entryDate.toISOString(),
      sourceType: row.journalEntry.sourceType,
      sourceId: row.journalEntry.sourceId,
      reference: row.journalEntry.reference,
      description: row.description ?? row.journalEntry.description,
      accountId: row.account.id,
      accountCode: row.account.code,
      accountName: row.account.name,
      accountType: row.account.type,
      branchName: row.branch?.name ?? null,
      counterpartyName: row.customer?.name ?? row.supplier?.name ?? null,
      debit: toMoneyNumber(debit),
      credit: toMoneyNumber(credit),
      runningBalance,
    };
  });

  const periodDebit = roundMoney(toDec(periodAgg._sum.debit));
  const periodCredit = roundMoney(toDec(periodAgg._sum.credit));
  const closingBalance = selectedAccount
    ? roundMoney(
        openingBalance.plus(
          computeSignedBalance(selectedAccount.normalBalance, periodDebit, periodCredit)
        )
      )
    : null;

  return {
    company,
    selectedAccount: selectedAccount
      ? {
          id: selectedAccount.id,
          code: selectedAccount.code,
          name: selectedAccount.name,
          type: selectedAccount.type,
          subType: selectedAccount.subType,
          normalBalance: selectedAccount.normalBalance,
        }
      : null,
    lines,
    pagination: {
      page: pagination.page,
      pageSize: query.pageSize,
      total,
      totalPages: pagination.totalPages,
      hasNextPage: pagination.hasNextPage,
      hasPreviousPage: pagination.hasPreviousPage,
    },
    summary: {
      openingBalance: toMoneyNumber(openingBalance),
      periodDebit: toMoneyNumber(periodDebit),
      periodCredit: toMoneyNumber(periodCredit),
      closingBalance: closingBalance !== null ? toMoneyNumber(closingBalance) : null,
    },
  };
}

export async function exportGeneralLedgerCsv(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<GeneralLedgerQueryInput>,
  prismaClient?: PrismaClient
) {
  const result = await getGeneralLedger(
    actorUserId,
    companyId,
    { ...rawQuery, page: 1, pageSize: 200 },
    prismaClient
  );

  const header = [
    "Date",
    "Entry Number",
    "Source Type",
    "Reference",
    "Account Code",
    "Account Name",
    "Branch",
    "Party",
    "Description",
    "Debit",
    "Credit",
    "Running Balance",
  ].join(",");

  const rows = result.lines.map((line) =>
    [
      escapeCsvCell(line.entryDate.slice(0, 10)),
      escapeCsvCell(line.entryNumber),
      escapeCsvCell(line.sourceType),
      escapeCsvCell(line.reference ?? ""),
      escapeCsvCell(line.accountCode),
      escapeCsvCell(line.accountName),
      escapeCsvCell(line.branchName ?? ""),
      escapeCsvCell(line.counterpartyName ?? ""),
      escapeCsvCell(line.description),
      escapeCsvCell(line.debit.toFixed(2)),
      escapeCsvCell(line.credit.toFixed(2)),
      escapeCsvCell(line.runningBalance !== null ? line.runningBalance.toFixed(2) : ""),
    ].join(",")
  );

  return [header, ...rows].join("\r\n");
}

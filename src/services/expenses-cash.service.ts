import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import type {
  ExpenseStatus,
  FinancialAccountType,
  PaymentMethod,
} from "@/generated/prisma/enums";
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
  buildDateRangeFilter,
  generateAccountingDocNumber,
  normalizeAccountingCode,
  roundMoney,
  toDec,
  toMoneyNumber,
  ZERO_DEC,
} from "@/services/accounting.shared";
import {
  ensureCompanyAccountingSetupInTx,
  getSystemAccountsMapInTx,
  postReversalJournalEntryInTx,
  postSystemJournalEntryInTx,
  resolveFinancialAccountInTx,
  type AccountingTx,
} from "@/services/accounting-posting.service";
import {
  cashTransferInputSchema,
  expenseInputSchema,
  expensePaymentInputSchema,
  expenseQuerySchema,
  financialAccountInputSchema,
  type CashTransferInput,
  type ExpenseInput,
  type ExpensePaymentInput,
  type ExpenseQueryInput,
  type FinancialAccountInput,
} from "@/validation/accounting.schema";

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

function inferPaymentMethodFromAccountType(
  accountType: FinancialAccountType
): PaymentMethod {
  switch (accountType) {
    case "CASH":
      return "CASH";
    case "CARD_CLEARING":
      return "CARD";
    case "MOBILE_WALLET":
      return "MOBILE_PAYMENT";
    default:
      return "BANK_TRANSFER";
  }
}

async function allocateUniqueLedgerCodeForFinancialAccountInTx(
  tx: AccountingTx,
  companyId: string,
  accountType: FinancialAccountType,
  preferredCode: string
): Promise<string> {
  const existing = await tx.ledgerAccount.findMany({
    where: { companyId },
    select: { codeNormalized: true },
  });
  const used = new Set(existing.map((a) => a.codeNormalized));

  const startPrefix = accountType === "CASH" ? 1011 : 1021;
  const maxRange = accountType === "CASH" ? 1019 : 1099;
  for (let codeNum = startPrefix; codeNum <= maxRange; codeNum += 1) {
    const candidate = String(codeNum);
    if (!used.has(candidate)) {
      return candidate;
    }
  }

  const sanitized = normalizeAccountingCode(preferredCode).replace(/[^A-Z0-9]/g, "");
  let attempt = `10-${sanitized.slice(0, 8) || "FIN"}`;
  let counter = 1;
  while (used.has(attempt)) {
    attempt = `10-${sanitized.slice(0, 6)}-${counter}`;
    counter += 1;
  }
  return attempt;
}

async function allocateUniqueNumberInTx(
  tx: AccountingTx,
  companyId: string,
  kind: "EXP" | "EXPP" | "CTR",
  preferred?: string | null
) {
  const checkExists = async (normalized: string): Promise<boolean> => {
    if (kind === "EXP") {
      const hit = await tx.expense.findUnique({
        where: {
          companyId_expenseNumberNormalized: {
            companyId,
            expenseNumberNormalized: normalized,
          },
        },
        select: { id: true },
      });
      return Boolean(hit);
    }
    if (kind === "EXPP") {
      const hit = await tx.expensePayment.findUnique({
        where: {
          companyId_paymentNumberNormalized: {
            companyId,
            paymentNumberNormalized: normalized,
          },
        },
        select: { id: true },
      });
      return Boolean(hit);
    }
    const hit = await tx.cashTransfer.findUnique({
      where: {
        companyId_transferNumberNormalized: {
          companyId,
          transferNumberNormalized: normalized,
        },
      },
      select: { id: true },
    });
    return Boolean(hit);
  };

  if (preferred && preferred.trim().length > 0) {
    const trimmed = preferred.trim();
    const normalized = normalizeAccountingCode(trimmed);
    if (await checkExists(normalized)) {
      throw new AccountingServiceError(
        "DUPLICATE_NUMBER",
        `Number "${trimmed}" is already in use in this company.`,
        409
      );
    }
    return { number: trimmed, normalized };
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generateAccountingDocNumber(kind);
    const normalized = normalizeAccountingCode(candidate);
    if (!(await checkExists(normalized))) {
      return { number: candidate, normalized };
    }
  }

  const fallback = `${kind}-${randomUUID().slice(0, 8).toUpperCase()}`;
  return { number: fallback, normalized: normalizeAccountingCode(fallback) };
}

export async function listFinancialAccounts(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:read");
  const prisma = prismaClient ?? getPrismaClient();

  const count = await prisma.financialAccount.count({ where: { companyId } });
  if (count === 0) {
    await prisma.$transaction((tx) =>
      ensureCompanyAccountingSetupInTx(tx, companyId, actorUserId)
    );
  }

  const [company, accounts, transfers] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true, currency: true },
    }),
    prisma.financialAccount.findMany({
      where: { companyId },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        ledgerAccount: {
          select: {
            id: true,
            code: true,
            name: true,
            subType: true,
            isActive: true,
          },
        },
      },
      orderBy: [{ isDefault: "desc" }, { code: "asc" }],
    }),
    prisma.cashTransfer.findMany({
      where: { companyId },
      orderBy: [{ transferDate: "desc" }, { createdAt: "desc" }],
      take: 40,
      include: {
        branch: { select: { id: true, name: true } },
        fromFinancialAccount: { select: { id: true, code: true, name: true } },
        toFinancialAccount: { select: { id: true, code: true, name: true } },
        createdBy: { select: { name: true, email: true } },
      },
    }),
  ]);

  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const ledgerIds = Array.from(new Set(accounts.map((a) => a.ledgerAccountId)));
  const groupedSums =
    ledgerIds.length > 0
      ? await prisma.journalEntryLine.groupBy({
          by: ["accountId"],
          where: {
            companyId,
            accountId: { in: ledgerIds },
            journalEntry: { companyId, status: "POSTED" },
          },
          _sum: { debit: true, credit: true },
        })
      : [];

  const balanceByLedgerId = new Map<string, Prisma.Decimal>();
  for (const row of groupedSums) {
    const net = roundMoney(toDec(row._sum.debit).minus(toDec(row._sum.credit)));
    balanceByLedgerId.set(row.accountId, net);
  }

  const recentCashLines =
    ledgerIds.length > 0
      ? await prisma.journalEntryLine.findMany({
          where: {
            companyId,
            accountId: { in: ledgerIds },
            journalEntry: { companyId, status: "POSTED" },
          },
          orderBy: [{ journalEntry: { entryDate: "desc" } }, { createdAt: "desc" }],
          take: 50,
          include: {
            account: { select: { id: true, code: true, name: true } },
            branch: { select: { id: true, name: true } },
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

  const transferIds = transfers.map((t) => t.id);
  const transferJournals =
    transferIds.length > 0
      ? await prisma.journalEntry.findMany({
          where: {
            companyId,
            sourceType: "CASH_TRANSFER",
            sourceId: { in: transferIds },
          },
          select: { id: true, entryNumber: true, sourceId: true },
        })
      : [];
  const journalByTransferId = new Map(transferJournals.map((j) => [j.sourceId ?? "", j]));

  // Guard against shared ledger accounts when displaying summary totals
  const uniqueLedgerBalanceTotal = Array.from(balanceByLedgerId.values()).reduce(
    (sum, v) => sum.plus(v),
    ZERO_DEC
  );

  const accountItems = accounts.map((acc) => {
    const bookBalance = balanceByLedgerId.get(acc.ledgerAccountId) ?? ZERO_DEC;
    return {
      id: acc.id,
      code: acc.code,
      name: acc.name,
      accountType: acc.accountType,
      bankName: acc.bankName,
      accountNumberLast4: acc.accountNumberLast4,
      currency: acc.currency,
      isDefault: acc.isDefault,
      isActive: acc.isActive,
      notes: acc.notes,
      branchId: acc.branch?.id ?? null,
      branchName: acc.branch?.name ?? null,
      ledgerAccountId: acc.ledgerAccount.id,
      ledgerAccountCode: acc.ledgerAccount.code,
      ledgerAccountName: acc.ledgerAccount.name,
      bookBalance: toMoneyNumber(bookBalance),
    };
  });

  const cashBalanceDec = accounts
    .filter((a) => a.accountType === "CASH")
    .reduce(
      (sum, a, idx, arr) =>
        arr.findIndex((x) => x.ledgerAccountId === a.ledgerAccountId) === idx
          ? sum.plus(balanceByLedgerId.get(a.ledgerAccountId) ?? ZERO_DEC)
          : sum,
      ZERO_DEC
    );

  return {
    company,
    accounts: accountItems,
    transfers: transfers.map((t) => {
      const je = journalByTransferId.get(t.id);
      return {
        id: t.id,
        transferNumber: t.transferNumber,
        transferDate: t.transferDate.toISOString(),
        amount: toMoneyNumber(t.amount),
        currency: t.currency,
        referenceNumber: t.referenceNumber,
        notes: t.notes,
        branchId: t.branch?.id ?? null,
        branchName: t.branch?.name ?? null,
        fromAccountId: t.fromFinancialAccount.id,
        fromAccountCode: t.fromFinancialAccount.code,
        fromAccountName: t.fromFinancialAccount.name,
        toAccountId: t.toFinancialAccount.id,
        toAccountCode: t.toFinancialAccount.code,
        toAccountName: t.toFinancialAccount.name,
        journalEntryId: je?.id ?? null,
        journalEntryNumber: je?.entryNumber ?? null,
        createdByName: t.createdBy?.name ?? t.createdBy?.email ?? null,
      };
    }),
    recentRegister: recentCashLines.map((line) => ({
      id: line.id,
      journalEntryId: line.journalEntry.id,
      entryNumber: line.journalEntry.entryNumber,
      entryDate: line.journalEntry.entryDate.toISOString(),
      sourceType: line.journalEntry.sourceType,
      sourceId: line.journalEntry.sourceId,
      reference: line.journalEntry.reference,
      description: line.description ?? line.journalEntry.description,
      ledgerAccountId: line.account.id,
      ledgerAccountCode: line.account.code,
      ledgerAccountName: line.account.name,
      branchName: line.branch?.name ?? null,
      debit: toMoneyNumber(line.debit),
      credit: toMoneyNumber(line.credit),
      netCashImpact: toMoneyNumber(toDec(line.debit).minus(toDec(line.credit))),
    })),
    summary: {
      totalCashAndBank: toMoneyNumber(uniqueLedgerBalanceTotal),
      totalPhysicalCash: toMoneyNumber(cashBalanceDec),
      totalBankAndClearing: toMoneyNumber(uniqueLedgerBalanceTotal.minus(cashBalanceDec)),
      activeCount: accounts.filter((a) => a.isActive).length,
    },
  };
}

export async function createFinancialAccount(
  actorUserId: string,
  companyId: string,
  input: FinancialAccountInput,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:manage"
  );
  const data = parseSchemaInput(
    financialAccountInputSchema,
    input,
    "Invalid cash/bank account payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const created = await prisma.$transaction(async (tx) => {
    const setup = await ensureCompanyAccountingSetupInTx(tx, companyId, actorUserId);

    const codeNormalized = normalizeAccountingCode(data.code);
    const dup = await tx.financialAccount.findUnique({
      where: { companyId_codeNormalized: { companyId, codeNormalized } },
      select: { id: true },
    });
    if (dup) {
      throw new AccountingServiceError(
        "DUPLICATE_CODE",
        `Financial account code "${data.code}" already exists.`,
        409,
        { code: [`Code "${data.code}" is already in use.`] }
      );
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

    const ledgerCode = await allocateUniqueLedgerCodeForFinancialAccountInTx(
      tx,
      companyId,
      data.accountType,
      data.code
    );

    const ledgerSubType = data.accountType === "CASH" ? "CASH" : "BANK";
    const ledgerAccount = await tx.ledgerAccount.create({
      data: {
        companyId,
        code: ledgerCode,
        codeNormalized: normalizeAccountingCode(ledgerCode),
        name: data.name,
        description: `Linked GL control account for ${data.name} (${data.accountType}).`,
        type: "ASSET",
        subType: ledgerSubType,
        normalBalance: "DEBIT",
        cashFlowCategory: "CASH",
        isSystem: false,
        allowDirectPosting: true,
        isActive: data.isActive,
        createdById: actorUserId,
      },
    });

    if (data.isDefault) {
      await tx.financialAccount.updateMany({
        where: { companyId, accountType: data.accountType, isDefault: true },
        data: { isDefault: false },
      });
    }

    const financialAccount = await tx.financialAccount.create({
      data: {
        companyId,
        branchId: data.branchId ?? null,
        ledgerAccountId: ledgerAccount.id,
        code: data.code.trim().toUpperCase(),
        codeNormalized,
        name: data.name,
        accountType: data.accountType,
        bankName: data.bankName,
        accountNumberLast4: data.accountNumberLast4,
        currency: setup.company.currency,
        isDefault: data.isDefault,
        isActive: data.isActive,
        notes: data.notes,
        createdById: actorUserId,
      },
      include: {
        ledgerAccount: { select: { id: true, code: true, name: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "FINANCIAL_ACCOUNT_CREATED",
        targetType: "FinancialAccount",
        targetId: financialAccount.id,
        metadata: {
          code: financialAccount.code,
          name: financialAccount.name,
          accountType: financialAccount.accountType,
          ledgerAccountCode: ledgerAccount.code,
        },
      },
    });

    return financialAccount;
  });

  return created;
}

export async function updateFinancialAccount(
  actorUserId: string,
  companyId: string,
  accountId: string,
  input: Partial<{
    name: string;
    bankName: string | null;
    accountNumberLast4: string | null;
    isDefault: boolean;
    isActive: boolean;
    notes: string | null;
  }>,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "accounting:manage");
  const prisma = prismaClient ?? getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.financialAccount.findFirst({
      where: { id: accountId, companyId },
      include: { ledgerAccount: true },
    });
    if (!existing) {
      throw new AccountingServiceError("NOT_FOUND", "Cash/bank account not found.", 404);
    }

    if (input.isActive === false && existing.isDefault) {
      throw new AccountingServiceError(
        "INVALID_INPUT",
        "Set another default account before deactivating the default cash/bank account.",
        409
      );
    }

    if (input.isDefault) {
      await tx.financialAccount.updateMany({
        where: {
          companyId,
          accountType: existing.accountType,
          isDefault: true,
          id: { not: existing.id },
        },
        data: { isDefault: false },
      });
    }

    const updated = await tx.financialAccount.update({
      where: { id_companyId: { id: accountId, companyId } },
      data: {
        ...(input.name ? { name: input.name.trim() } : {}),
        ...(input.bankName !== undefined ? { bankName: input.bankName } : {}),
        ...(input.accountNumberLast4 !== undefined
          ? { accountNumberLast4: input.accountNumberLast4 }
          : {}),
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });

    if (!existing.ledgerAccount.isSystem) {
      await tx.ledgerAccount.update({
        where: { id_companyId: { id: existing.ledgerAccountId, companyId } },
        data: {
          ...(input.name ? { name: input.name.trim() } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
    }

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "FINANCIAL_ACCOUNT_UPDATED",
        targetType: "FinancialAccount",
        targetId: updated.id,
        metadata: {
          code: updated.code,
          isActive: updated.isActive,
          isDefault: updated.isDefault,
        },
      },
    });

    return updated;
  });
}

export async function createCashTransfer(
  actorUserId: string,
  companyId: string,
  input: CashTransferInput,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:post"
  );
  const data = parseSchemaInput(
    cashTransferInputSchema,
    input,
    "Invalid cash transfer payload."
  );
  const prisma = prismaClient ?? getPrismaClient();
  const transferDate = data.transferDate ? new Date(data.transferDate) : new Date();
  const transferAmount = roundMoney(toDec(data.amount));

  return prisma.$transaction(async (tx) => {
    const setup = await ensureCompanyAccountingSetupInTx(tx, companyId, actorUserId);

    if (data.idempotencyKey) {
      const existing = await tx.cashTransfer.findUnique({
        where: {
          companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
        },
      });
      if (existing) {
        return existing;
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

    const fromAcc = await resolveFinancialAccountInTx(tx, companyId, {
      financialAccountId: data.fromFinancialAccountId,
      currency: setup.company.currency,
      actorUserId,
    });
    const toAcc = await resolveFinancialAccountInTx(tx, companyId, {
      financialAccountId: data.toFinancialAccountId,
      currency: setup.company.currency,
      actorUserId,
    });

    if (fromAcc.id === toAcc.id || fromAcc.ledgerAccountId === toAcc.ledgerAccountId) {
      throw new AccountingServiceError(
        "SAME_ACCOUNT_TRANSFER",
        "Source and destination accounts must resolve to distinct cash/bank ledger accounts.",
        400
      );
    }

    const allocated = await allocateUniqueNumberInTx(
      tx,
      companyId,
      "CTR",
      data.transferNumber
    );

    const transfer = await tx.cashTransfer.create({
      data: {
        companyId,
        branchId: data.branchId ?? null,
        transferNumber: allocated.number,
        transferNumberNormalized: allocated.normalized,
        idempotencyKey: data.idempotencyKey ?? null,
        transferDate,
        fromFinancialAccountId: fromAcc.id,
        toFinancialAccountId: toAcc.id,
        amount: transferAmount,
        currency: setup.company.currency,
        referenceNumber: data.referenceNumber ?? null,
        notes: data.notes ?? null,
        createdById: actorUserId,
      },
    });

    const journalEntry = await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: data.branchId ?? null,
      entryDate: transferDate,
      sourceType: "CASH_TRANSFER",
      sourceId: transfer.id,
      reference: transfer.transferNumber,
      description: `Cash transfer ${transfer.transferNumber}: ${fromAcc.name} -> ${toAcc.name}`,
      currency: setup.company.currency,
      postedById: actorUserId,
      createdById: actorUserId,
      lines: [
        {
          accountId: toAcc.ledgerAccountId,
          debit: transferAmount,
          description: `Transfer received into ${toAcc.name}`,
        },
        {
          accountId: fromAcc.ledgerAccountId,
          credit: transferAmount,
          description: `Transfer sent from ${fromAcc.name}`,
        },
      ],
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "CASH_TRANSFER_POSTED",
        targetType: "CashTransfer",
        targetId: transfer.id,
        metadata: {
          transferNumber: transfer.transferNumber,
          fromAccount: fromAcc.name,
          toAccount: toAcc.name,
          amount: transferAmount.toFixed(2),
          journalEntryId: journalEntry.id,
        },
      },
    });

    return {
      ...transfer,
      amount: toMoneyNumber(transfer.amount),
      journalEntryId: journalEntry.id,
      journalEntryNumber: journalEntry.entryNumber,
    };
  });
}

export async function getExpenseMetadata(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const accCount = await prisma.ledgerAccount.count({ where: { companyId } });
  if (accCount === 0) {
    await prisma.$transaction((tx) =>
      ensureCompanyAccountingSetupInTx(tx, companyId, actorUserId)
    );
  }

  const branchScope = await resolveAccessibleBranchScope(companyId, membership, prisma);
  const [company, branches, suppliers, expenseAccounts, financialAccounts] =
    await Promise.all([
      prisma.company.findUnique({
        where: { id: companyId },
        select: { id: true, name: true, currency: true },
      }),
      prisma.branch.findMany({
        where: {
          companyId,
          isActive: true,
          ...(branchScope ? { id: { in: branchScope } } : {}),
        },
        select: { id: true, code: true, name: true, isHeadquarters: true },
        orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
      }),
      prisma.supplier.findMany({
        where: { companyId, status: "ACTIVE" },
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
        take: 250,
      }),
      prisma.ledgerAccount.findMany({
        where: {
          companyId,
          isActive: true,
          allowDirectPosting: true,
          OR: [
            { type: "EXPENSE" },
            { subType: { in: ["OTHER_CURRENT_ASSET", "FIXED_ASSET"] } },
          ],
        },
        select: {
          id: true,
          code: true,
          name: true,
          type: true,
          subType: true,
        },
        orderBy: { code: "asc" },
      }),
      prisma.financialAccount.findMany({
        where: { companyId, isActive: true },
        select: {
          id: true,
          code: true,
          name: true,
          accountType: true,
          isDefault: true,
        },
        orderBy: [{ isDefault: "desc" }, { code: "asc" }],
      }),
    ]);

  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  return {
    company,
    branches,
    suppliers,
    expenseAccounts,
    financialAccounts,
  };
}

export async function listExpenses(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<ExpenseQueryInput>,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const query = parseSchemaInput(
    expenseQuerySchema,
    rawQuery ?? {},
    "Invalid expense query."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );
  if (branchScope !== null && branchScope.length === 0) {
    return {
      items: [],
      pagination: {
        page: 1,
        pageSize: query.pageSize,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
      summary: {
        totalCount: 0,
        totalPostedAmount: 0,
        totalPaidAmount: 0,
        totalOutstandingAmount: 0,
        totalTaxAmount: 0,
        paidCount: 0,
        unpaidCount: 0,
        draftCount: 0,
      },
    };
  }

  const baseScope: Prisma.ExpenseWhereInput = {
    companyId,
    ...(branchScope ? { branchId: { in: branchScope } } : {}),
  };
  const dateFilter = buildDateRangeFilter(query.dateFrom, query.dateTo);

  let statusFilter: Prisma.ExpenseWhereInput = {};
  if (query.status === "OPEN") {
    statusFilter = { status: { in: ["POSTED", "PARTIAL"] } };
  } else if (query.status !== "ALL") {
    statusFilter = { status: query.status };
  }

  const where: Prisma.ExpenseWhereInput = {
    ...baseScope,
    ...statusFilter,
    ...(query.expenseAccountId ? { expenseAccountId: query.expenseAccountId } : {}),
    ...(dateFilter ? { expenseDate: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { expenseNumber: { contains: query.search, mode: "insensitive" } },
            { vendorName: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
            { referenceNumber: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, postedAgg, unpaidCount, paidCount, draftCount] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.aggregate({
      where: { ...baseScope, status: { in: ["POSTED", "PARTIAL", "PAID"] } },
      _count: { _all: true },
      _sum: {
        totalAmount: true,
        paidAmount: true,
        balanceDue: true,
        taxAmount: true,
      },
    }),
    prisma.expense.count({
      where: { ...baseScope, status: { in: ["POSTED", "PARTIAL"] } },
    }),
    prisma.expense.count({ where: { ...baseScope, status: "PAID" } }),
    prisma.expense.count({ where: { ...baseScope, status: "DRAFT" } }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.ExpenseOrderByWithRelationInput
  > = {
    expenseDate: (dir) => ({ expenseDate: dir }),
    expenseNumber: (dir) => ({ expenseNumber: dir }),
    totalAmount: (dir) => ({ totalAmount: dir }),
    status: (dir) => ({ status: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  const rows =
    total > 0
      ? await prisma.expense.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "asc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            branch: { select: { id: true, code: true, name: true } },
            supplier: { select: { id: true, code: true, name: true } },
            expenseAccount: {
              select: { id: true, code: true, name: true, subType: true },
            },
            financialAccount: { select: { id: true, code: true, name: true } },
            _count: { select: { payments: true } },
          },
        })
      : [];

  const expenseIds = rows.map((r) => r.id);
  const journals =
    expenseIds.length > 0
      ? await prisma.journalEntry.findMany({
          where: {
            companyId,
            sourceType: "EXPENSE",
            sourceId: { in: expenseIds },
          },
          select: { id: true, entryNumber: true, sourceId: true },
        })
      : [];
  const journalMap = new Map(journals.map((j) => [j.sourceId ?? "", j]));

  return {
    items: rows.map((row) => {
      const je = journalMap.get(row.id);
      return {
        id: row.id,
        expenseNumber: row.expenseNumber,
        referenceNumber: row.referenceNumber,
        expenseDate: row.expenseDate.toISOString(),
        dueDate: row.dueDate ? row.dueDate.toISOString() : null,
        status: row.status,
        vendorName: row.vendorName,
        supplierId: row.supplier?.id ?? null,
        supplierName: row.supplier?.name ?? null,
        branchId: row.branch.id,
        branchCode: row.branch.code,
        branchName: row.branch.name,
        expenseAccountId: row.expenseAccount.id,
        expenseAccountCode: row.expenseAccount.code,
        expenseAccountName: row.expenseAccount.name,
        financialAccountId: row.financialAccount?.id ?? null,
        financialAccountName: row.financialAccount?.name ?? null,
        paymentMethod: row.paymentMethod,
        currency: row.currency,
        subtotal: toMoneyNumber(row.subtotal),
        taxAmount: toMoneyNumber(row.taxAmount),
        totalAmount: toMoneyNumber(row.totalAmount),
        paidAmount: toMoneyNumber(row.paidAmount),
        balanceDue: toMoneyNumber(row.balanceDue),
        description: row.description,
        paymentCount: row._count.payments,
        journalEntryId: je?.id ?? null,
        journalEntryNumber: je?.entryNumber ?? null,
      };
    }),
    pagination: {
      page: pagination.page,
      pageSize: query.pageSize,
      total,
      totalPages: pagination.totalPages,
      hasNextPage: pagination.hasNextPage,
      hasPreviousPage: pagination.hasPreviousPage,
    },
    summary: {
      totalCount: postedAgg._count._all,
      totalPostedAmount: toMoneyNumber(postedAgg._sum.totalAmount),
      totalPaidAmount: toMoneyNumber(postedAgg._sum.paidAmount),
      totalOutstandingAmount: toMoneyNumber(postedAgg._sum.balanceDue),
      totalTaxAmount: toMoneyNumber(postedAgg._sum.taxAmount),
      paidCount,
      unpaidCount,
      draftCount,
    },
  };
}

export async function getExpenseById(
  actorUserId: string,
  companyId: string,
  expenseId: string,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const row = await prisma.expense.findFirst({
    where: { id: expenseId, companyId },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      supplier: { select: { id: true, code: true, name: true } },
      expenseAccount: { select: { id: true, code: true, name: true, type: true } },
      financialAccount: { select: { id: true, code: true, name: true } },
      createdBy: { select: { name: true, email: true } },
      payments: {
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        include: {
          financialAccount: { select: { id: true, code: true, name: true } },
          recordedBy: { select: { name: true, email: true } },
        },
      },
    },
  });

  if (!row) {
    throw new AccountingServiceError("NOT_FOUND", "Expense record not found.", 404);
  }
  assertRecordBranchAccess(membership, row.branchId);

  const relatedSourceIds = [row.id, ...row.payments.map((p) => p.id)];
  const [journalEntries, auditLogs] = await Promise.all([
    prisma.journalEntry.findMany({
      where: {
        companyId,
        OR: [
          { sourceType: "EXPENSE", sourceId: row.id },
          { sourceType: "EXPENSE_PAYMENT", sourceId: { in: relatedSourceIds } },
          { sourceType: "EXPENSE_VOID", sourceId: { in: relatedSourceIds } },
        ],
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        entryNumber: true,
        entryDate: true,
        sourceType: true,
        totalDebit: true,
        description: true,
        reversalOfId: true,
      },
    }),
    prisma.auditLog.findMany({
      where: { companyId, targetType: "Expense", targetId: row.id },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { actor: { select: { name: true, email: true } } },
    }),
  ]);

  return {
    id: row.id,
    expenseNumber: row.expenseNumber,
    referenceNumber: row.referenceNumber,
    expenseDate: row.expenseDate.toISOString(),
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    status: row.status,
    vendorName: row.vendorName,
    supplierId: row.supplier?.id ?? null,
    supplierName: row.supplier?.name ?? null,
    branchId: row.branch.id,
    branchName: row.branch.name,
    expenseAccountId: row.expenseAccount.id,
    expenseAccountCode: row.expenseAccount.code,
    expenseAccountName: row.expenseAccount.name,
    financialAccountId: row.financialAccount?.id ?? null,
    financialAccountName: row.financialAccount?.name ?? null,
    paymentMethod: row.paymentMethod,
    currency: row.currency,
    subtotal: toMoneyNumber(row.subtotal),
    taxAmount: toMoneyNumber(row.taxAmount),
    totalAmount: toMoneyNumber(row.totalAmount),
    paidAmount: toMoneyNumber(row.paidAmount),
    balanceDue: toMoneyNumber(row.balanceDue),
    description: row.description,
    notes: row.notes,
    voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
    voidReason: row.voidReason,
    createdByName: row.createdBy?.name ?? row.createdBy?.email ?? null,
    createdAt: row.createdAt.toISOString(),
    payments: row.payments.map((p) => ({
      id: p.id,
      paymentNumber: p.paymentNumber,
      referenceNumber: p.referenceNumber,
      paymentDate: p.paymentDate.toISOString(),
      paymentMethod: p.paymentMethod,
      financialAccountId: p.financialAccount.id,
      financialAccountName: `${p.financialAccount.code} ${p.financialAccount.name}`,
      amount: toMoneyNumber(p.amount),
      currency: p.currency,
      notes: p.notes,
      recordedByName: p.recordedBy?.name ?? p.recordedBy?.email ?? null,
    })),
    journalEntries: journalEntries.map((je) => ({
      id: je.id,
      entryNumber: je.entryNumber,
      entryDate: je.entryDate.toISOString(),
      sourceType: je.sourceType,
      totalDebit: toMoneyNumber(je.totalDebit),
      description: je.description,
      reversalOfId: je.reversalOfId,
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

export async function createExpense(
  actorUserId: string,
  companyId: string,
  input: ExpenseInput,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:post"
  );
  const data = parseSchemaInput(expenseInputSchema, input, "Invalid expense payload.");
  const prisma = prismaClient ?? getPrismaClient();

  const expenseDate = data.expenseDate ? new Date(data.expenseDate) : new Date();
  const dueDate = data.dueDate ? new Date(data.dueDate) : null;
  const subtotal = roundMoney(toDec(data.subtotal));
  const taxAmount = roundMoney(toDec(data.taxAmount));
  const totalAmount = roundMoney(subtotal.plus(taxAmount));

  const createdId = await prisma.$transaction(async (tx) => {
    const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);

    if (data.idempotencyKey) {
      const existing = await tx.expense.findUnique({
        where: {
          companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
        },
        select: { id: true },
      });
      if (existing) {
        return existing.id;
      }
    }

    const branch = await tx.branch.findFirst({
      where: { id: data.branchId, companyId, isActive: true },
      select: { id: true },
    });
    if (!branch) {
      throw new AccountingServiceError("NOT_FOUND", "Branch was not found.", 404);
    }
    assertRecordBranchAccess(membership, branch.id);

    const expenseAccount = await tx.ledgerAccount.findFirst({
      where: { id: data.expenseAccountId, companyId },
    });
    if (!expenseAccount) {
      throw new AccountingServiceError(
        "NOT_FOUND",
        "Expense category ledger account was not found.",
        404
      );
    }
    if (!expenseAccount.isActive) {
      throw new AccountingServiceError(
        "ACCOUNT_INACTIVE",
        `Account ${expenseAccount.code} (${expenseAccount.name}) is inactive.`,
        409
      );
    }
    if (!expenseAccount.allowDirectPosting) {
      throw new AccountingServiceError(
        "DIRECT_POSTING_DISALLOWED",
        `Account ${expenseAccount.code} (${expenseAccount.name}) is a control account and cannot categorize expenses.`,
        400
      );
    }
    if (
      expenseAccount.type !== "EXPENSE" &&
      expenseAccount.subType !== "OTHER_CURRENT_ASSET" &&
      expenseAccount.subType !== "FIXED_ASSET"
    ) {
      throw new AccountingServiceError(
        "INVALID_ACCOUNT_TYPE",
        `Account ${expenseAccount.code} (${expenseAccount.name}) must be an Expense, Prepaid Asset, or Fixed Asset account.`,
        400
      );
    }

    let resolvedSupplierName = data.vendorName;
    if (data.supplierId) {
      const supplier = await tx.supplier.findFirst({
        where: { id: data.supplierId, companyId },
        select: { id: true, name: true },
      });
      if (!supplier) {
        throw new AccountingServiceError("NOT_FOUND", "Supplier was not found.", 404);
      }
      resolvedSupplierName = data.vendorName.trim() || supplier.name;
    }

    const allocated = await allocateUniqueNumberInTx(
      tx,
      companyId,
      "EXP",
      data.expenseNumber
    );

    const financialAccount =
      data.mode === "PAY_NOW"
        ? await resolveFinancialAccountInTx(tx, companyId, {
            financialAccountId: data.financialAccountId,
            paymentMethod: data.paymentMethod ?? null,
            currency: setup.company.currency,
            actorUserId,
          })
        : null;

    const effectivePaymentMethod = financialAccount
      ? (data.paymentMethod ??
        inferPaymentMethodFromAccountType(financialAccount.accountType))
      : (data.paymentMethod ?? null);

    const now = new Date();
    const status: ExpenseStatus =
      data.mode === "DRAFT" ? "DRAFT" : data.mode === "ACCRUE" ? "POSTED" : "PAID";

    const expense = await tx.expense.create({
      data: {
        companyId,
        branchId: branch.id,
        expenseNumber: allocated.number,
        expenseNumberNormalized: allocated.normalized,
        referenceNumber: data.referenceNumber ?? null,
        idempotencyKey: data.idempotencyKey ?? null,
        expenseDate,
        dueDate,
        status,
        vendorName: resolvedSupplierName,
        supplierId: data.supplierId ?? null,
        expenseAccountId: expenseAccount.id,
        financialAccountId: financialAccount?.id ?? null,
        paymentMethod: effectivePaymentMethod,
        currency: setup.company.currency,
        subtotal,
        taxAmount,
        totalAmount,
        paidAmount: data.mode === "PAY_NOW" ? totalAmount : ZERO_DEC,
        balanceDue: data.mode === "PAY_NOW" ? ZERO_DEC : totalAmount,
        description: data.description,
        notes: data.notes ?? null,
        approvedAt: data.mode === "DRAFT" ? null : now,
        approvedById: data.mode === "DRAFT" ? null : actorUserId,
        createdById: actorUserId,
      },
    });

    if (data.mode === "PAY_NOW" && financialAccount && effectivePaymentMethod) {
      const payNum = await allocateUniqueNumberInTx(tx, companyId, "EXPP");
      await tx.expensePayment.create({
        data: {
          companyId,
          expenseId: expense.id,
          branchId: branch.id,
          financialAccountId: financialAccount.id,
          paymentNumber: payNum.number,
          paymentNumberNormalized: payNum.normalized,
          referenceNumber: data.referenceNumber ?? null,
          referenceNumberNormalized: data.referenceNumber
            ? normalizeAccountingCode(data.referenceNumber)
            : null,
          paymentDate: expenseDate,
          paymentMethod: effectivePaymentMethod,
          amount: totalAmount,
          currency: setup.company.currency,
          notes: data.notes ?? null,
          recordedById: actorUserId,
        },
      });
    }

    if (data.mode !== "DRAFT") {
      const creditAccount =
        data.mode === "PAY_NOW" && financialAccount
          ? { id: financialAccount.ledgerAccountId, supplierId: null as string | null }
          : {
              id: setup.requireBySystemCode("ACCOUNTS_PAYABLE").id,
              supplierId: data.supplierId ?? null,
            };

      const lines = [
        {
          accountId: expenseAccount.id,
          branchId: branch.id,
          supplierId: data.supplierId ?? null,
          debit: subtotal,
          description: `${expense.expenseNumber}: ${data.description}`,
        },
        ...(taxAmount.gt(0)
          ? [
              {
                accountId: setup.requireBySystemCode("INPUT_TAX_RECOVERABLE").id,
                branchId: branch.id,
                debit: taxAmount,
                description: `Recoverable input tax on ${expense.expenseNumber}`,
              },
            ]
          : []),
        {
          accountId: creditAccount.id,
          branchId: branch.id,
          supplierId: creditAccount.supplierId,
          credit: totalAmount,
          description:
            data.mode === "PAY_NOW" && financialAccount
              ? `Paid via ${financialAccount.name} (${expense.expenseNumber})`
              : `Accrued payable to ${resolvedSupplierName} (${expense.expenseNumber})`,
        },
      ];

      await postSystemJournalEntryInTx(tx, {
        companyId,
        branchId: branch.id,
        entryDate: expenseDate,
        sourceType: "EXPENSE",
        sourceId: expense.id,
        reference: expense.expenseNumber,
        description: `Expense ${expense.expenseNumber} - ${resolvedSupplierName}: ${data.description}`,
        currency: setup.company.currency,
        postedById: actorUserId,
        createdById: actorUserId,
        lines,
      });
    }

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: data.mode === "DRAFT" ? "EXPENSE_DRAFT_CREATED" : "EXPENSE_POSTED",
        targetType: "Expense",
        targetId: expense.id,
        metadata: {
          expenseNumber: expense.expenseNumber,
          mode: data.mode,
          vendorName: resolvedSupplierName,
          expenseAccountCode: expenseAccount.code,
          totalAmount: totalAmount.toFixed(2),
          currency: setup.company.currency,
        },
      },
    });

    return expense.id;
  });

  return getExpenseById(actorUserId, companyId, createdId, prisma);
}

export async function postDraftExpense(
  actorUserId: string,
  companyId: string,
  expenseId: string,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:post"
  );
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id" FROM "expenses" WHERE "id" = ${expenseId} AND "companyId" = ${companyId} FOR UPDATE
    `;

    const expense = await tx.expense.findFirst({
      where: { id: expenseId, companyId },
    });
    if (!expense) {
      throw new AccountingServiceError("NOT_FOUND", "Expense record not found.", 404);
    }
    assertRecordBranchAccess(membership, expense.branchId);
    if (expense.status !== "DRAFT") {
      throw new AccountingServiceError(
        "ENTRY_IMMUTABLE",
        `Only DRAFT expenses can be posted (current status: ${expense.status}).`,
        409
      );
    }

    const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
    const apAccount = setup.requireBySystemCode("ACCOUNTS_PAYABLE");

    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: expense.branchId,
      entryDate: expense.expenseDate,
      sourceType: "EXPENSE",
      sourceId: expense.id,
      reference: expense.expenseNumber,
      description: `Expense ${expense.expenseNumber} - ${expense.vendorName}: ${expense.description}`,
      currency: expense.currency,
      postedById: actorUserId,
      createdById: actorUserId,
      lines: [
        {
          accountId: expense.expenseAccountId,
          branchId: expense.branchId,
          supplierId: expense.supplierId,
          debit: expense.subtotal,
          description: `${expense.expenseNumber}: ${expense.description}`,
        },
        ...(expense.taxAmount.gt(0)
          ? [
              {
                accountId: setup.requireBySystemCode("INPUT_TAX_RECOVERABLE").id,
                branchId: expense.branchId,
                debit: expense.taxAmount,
                description: `Input tax on ${expense.expenseNumber}`,
              },
            ]
          : []),
        {
          accountId: apAccount.id,
          branchId: expense.branchId,
          supplierId: expense.supplierId,
          credit: expense.totalAmount,
          description: `Accrued payable for ${expense.expenseNumber}`,
        },
      ],
    });

    await tx.expense.update({
      where: { id_companyId: { id: expense.id, companyId } },
      data: {
        status: "POSTED",
        approvedAt: new Date(),
        approvedById: actorUserId,
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "EXPENSE_POSTED",
        targetType: "Expense",
        targetId: expense.id,
        metadata: {
          expenseNumber: expense.expenseNumber,
          totalAmount: expense.totalAmount.toFixed(2),
        },
      },
    });
  });

  return getExpenseById(actorUserId, companyId, expenseId, prisma);
}

export async function recordExpensePayment(
  actorUserId: string,
  companyId: string,
  expenseId: string,
  input: ExpensePaymentInput,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:post"
  );
  const data = parseSchemaInput(
    expensePaymentInputSchema,
    input,
    "Invalid expense payment payload."
  );
  const prisma = prismaClient ?? getPrismaClient();
  const paymentDate = data.paymentDate ? new Date(data.paymentDate) : new Date();
  const paymentAmount = roundMoney(toDec(data.amount));

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id" FROM "expenses" WHERE "id" = ${expenseId} AND "companyId" = ${companyId} FOR UPDATE
    `;

    const expense = await tx.expense.findFirst({
      where: { id: expenseId, companyId },
    });
    if (!expense) {
      throw new AccountingServiceError("NOT_FOUND", "Expense record not found.", 404);
    }
    assertRecordBranchAccess(membership, expense.branchId);

    if (expense.status === "DRAFT") {
      throw new AccountingServiceError(
        "INVALID_INPUT",
        "Post the draft expense before recording a settlement payment.",
        409
      );
    }
    if (expense.status === "VOID") {
      throw new AccountingServiceError(
        "DOCUMENT_VOIDED",
        "Cannot record payment on a voided expense.",
        409
      );
    }

    if (data.idempotencyKey) {
      const dupIdem = await tx.expensePayment.findUnique({
        where: {
          companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
        },
        select: { id: true },
      });
      if (dupIdem) {
        return;
      }
    }

    const agg = await tx.expensePayment.aggregate({
      where: { companyId, expenseId: expense.id },
      _sum: { amount: true },
    });
    const priorPaid = roundMoney(toDec(agg._sum.amount));
    const currentBalanceDue = roundMoney(expense.totalAmount.minus(priorPaid));

    if (currentBalanceDue.lte(0)) {
      throw new AccountingServiceError(
        "PAYMENT_EXCEEDS_BALANCE",
        `Expense ${expense.expenseNumber} is already fully paid.`,
        409
      );
    }
    if (paymentAmount.gt(currentBalanceDue)) {
      throw new AccountingServiceError(
        "PAYMENT_EXCEEDS_BALANCE",
        `Payment (${paymentAmount.toFixed(2)}) exceeds remaining balance (${currentBalanceDue.toFixed(2)}).`,
        409
      );
    }

    const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
    const apAccount = setup.requireBySystemCode("ACCOUNTS_PAYABLE");
    const financialAccount = await resolveFinancialAccountInTx(tx, companyId, {
      financialAccountId: data.financialAccountId,
      paymentMethod: data.paymentMethod,
      currency: expense.currency,
      actorUserId,
    });

    const allocated = await allocateUniqueNumberInTx(
      tx,
      companyId,
      "EXPP",
      data.paymentNumber
    );

    const payment = await tx.expensePayment.create({
      data: {
        companyId,
        expenseId: expense.id,
        branchId: expense.branchId,
        financialAccountId: financialAccount.id,
        paymentNumber: allocated.number,
        paymentNumberNormalized: allocated.normalized,
        referenceNumber: data.referenceNumber ?? null,
        referenceNumberNormalized: data.referenceNumber
          ? normalizeAccountingCode(data.referenceNumber)
          : null,
        idempotencyKey: data.idempotencyKey ?? null,
        paymentDate,
        paymentMethod: data.paymentMethod,
        amount: paymentAmount,
        currency: expense.currency,
        notes: data.notes ?? null,
        recordedById: actorUserId,
      },
    });

    const nextPaid = roundMoney(priorPaid.plus(paymentAmount));
    const nextBalance = roundMoney(expense.totalAmount.minus(nextPaid));
    const nextStatus: ExpenseStatus = nextBalance.lte(0) ? "PAID" : "PARTIAL";

    await tx.expense.update({
      where: { id_companyId: { id: expense.id, companyId } },
      data: {
        paidAmount: nextPaid,
        balanceDue: nextBalance.lt(0) ? ZERO_DEC : nextBalance,
        status: nextStatus,
      },
    });

    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: expense.branchId,
      entryDate: paymentDate,
      sourceType: "EXPENSE_PAYMENT",
      sourceId: payment.id,
      reference: payment.paymentNumber,
      description: `Expense payment ${payment.paymentNumber} for ${expense.expenseNumber} (${expense.vendorName})`,
      currency: expense.currency,
      postedById: actorUserId,
      createdById: actorUserId,
      lines: [
        {
          accountId: apAccount.id,
          branchId: expense.branchId,
          supplierId: expense.supplierId,
          debit: paymentAmount,
          description: `Settle AP for ${expense.expenseNumber}`,
        },
        {
          accountId: financialAccount.ledgerAccountId,
          branchId: expense.branchId,
          credit: paymentAmount,
          description: `Paid via ${financialAccount.name}`,
        },
      ],
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "EXPENSE_PAYMENT_RECORDED",
        targetType: "Expense",
        targetId: expense.id,
        metadata: {
          expenseNumber: expense.expenseNumber,
          paymentNumber: payment.paymentNumber,
          amount: paymentAmount.toFixed(2),
          financialAccountName: financialAccount.name,
        },
      },
    });
  });

  return getExpenseById(actorUserId, companyId, expenseId, prisma);
}

export async function voidExpense(
  actorUserId: string,
  companyId: string,
  expenseId: string,
  reason: string,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:post"
  );
  const trimmedReason = reason?.trim() ?? "";
  if (trimmedReason.length < 3) {
    throw new AccountingServiceError(
      "INVALID_INPUT",
      "A void reason (at least 3 characters) is required.",
      400
    );
  }
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id" FROM "expenses" WHERE "id" = ${expenseId} AND "companyId" = ${companyId} FOR UPDATE
    `;

    const expense = await tx.expense.findFirst({
      where: { id: expenseId, companyId },
      include: {
        payments: { select: { id: true } },
      },
    });
    if (!expense) {
      throw new AccountingServiceError("NOT_FOUND", "Expense record not found.", 404);
    }
    assertRecordBranchAccess(membership, expense.branchId);
    if (expense.status === "VOID") {
      throw new AccountingServiceError(
        "DOCUMENT_VOIDED",
        `Expense ${expense.expenseNumber} is already voided.`,
        409
      );
    }

    if (expense.status !== "DRAFT") {
      const paymentIds = expense.payments.map((p) => p.id);
      const postedEntries = await tx.journalEntry.findMany({
        where: {
          companyId,
          status: "POSTED",
          reversedBy: { is: null },
          OR: [
            { sourceType: "EXPENSE", sourceId: expense.id },
            ...(paymentIds.length > 0
              ? [{ sourceType: "EXPENSE_PAYMENT" as const, sourceId: { in: paymentIds } }]
              : []),
          ],
        },
        select: { id: true, entryDate: true },
        orderBy: { entryDate: "asc" },
      });

      for (const je of postedEntries) {
        await postReversalJournalEntryInTx(tx, {
          companyId,
          originalEntryId: je.id,
          reason: `Expense ${expense.expenseNumber} voided: ${trimmedReason}`,
          sourceType: "EXPENSE_VOID",
          sourceId: je.id,
          branchId: expense.branchId,
          actorUserId,
        });
      }
    }

    await tx.expense.update({
      where: { id_companyId: { id: expense.id, companyId } },
      data: {
        status: "VOID",
        paidAmount: ZERO_DEC,
        balanceDue: ZERO_DEC,
        voidedAt: new Date(),
        voidReason: trimmedReason,
        voidedById: actorUserId,
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "EXPENSE_VOIDED",
        targetType: "Expense",
        targetId: expense.id,
        metadata: {
          expenseNumber: expense.expenseNumber,
          reason: trimmedReason,
        },
      },
    });
  });

  return getExpenseById(actorUserId, companyId, expenseId, prisma);
}

export async function exportExpensesCsv(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<ExpenseQueryInput>,
  prismaClient?: PrismaClient
) {
  const result = await listExpenses(
    actorUserId,
    companyId,
    { ...rawQuery, page: 1, pageSize: 100 },
    prismaClient
  );
  const header = [
    "Expense Number",
    "Date",
    "Due Date",
    "Status",
    "Vendor",
    "Account Code",
    "Account Name",
    "Branch",
    "Currency",
    "Subtotal",
    "Tax",
    "Total Amount",
    "Paid Amount",
    "Balance Due",
    "Journal Entry",
    "Description",
  ].join(",");

  const rows = result.items.map((item) =>
    [
      escapeCsvCell(item.expenseNumber),
      escapeCsvCell(item.expenseDate.slice(0, 10)),
      escapeCsvCell(item.dueDate ? item.dueDate.slice(0, 10) : ""),
      escapeCsvCell(item.status),
      escapeCsvCell(item.vendorName),
      escapeCsvCell(item.expenseAccountCode),
      escapeCsvCell(item.expenseAccountName),
      escapeCsvCell(item.branchName),
      escapeCsvCell(item.currency),
      escapeCsvCell(item.subtotal.toFixed(2)),
      escapeCsvCell(item.taxAmount.toFixed(2)),
      escapeCsvCell(item.totalAmount.toFixed(2)),
      escapeCsvCell(item.paidAmount.toFixed(2)),
      escapeCsvCell(item.balanceDue.toFixed(2)),
      escapeCsvCell(item.journalEntryNumber ?? ""),
      escapeCsvCell(item.description),
    ].join(",")
  );

  return [header, ...rows].join("\r\n");
}

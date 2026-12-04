import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type {
  FinancialAccountType,
  JournalSourceType,
  PaymentMethod,
} from "@/generated/prisma/enums";
import {
  AccountingServiceError,
  assertBalancedJournalLines,
  DEFAULT_FINANCIAL_ACCOUNTS,
  generateAccountingDocNumber,
  normalizeAccountingCode,
  roundMoney,
  SYSTEM_CHART_OF_ACCOUNTS,
  toDec,
} from "@/services/accounting.shared";

export type AccountingTx = Prisma.TransactionClient;

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function isPrismaUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export function computePeriodSlotForDate(
  entryDate: Date,
  fiscalYearStartMonth = 1
): {
  fiscalYear: number;
  periodNumber: number;
  startDate: Date;
  endDate: Date;
  name: string;
} {
  const calYear = entryDate.getUTCFullYear();
  const calMonth = entryDate.getUTCMonth() + 1;
  const startMonth = Math.min(12, Math.max(1, fiscalYearStartMonth || 1));
  const fiscalYear = calMonth >= startMonth ? calYear : calYear - 1;
  const periodNumber = ((calMonth - startMonth + 12) % 12) + 1;
  const startDate = new Date(Date.UTC(calYear, calMonth - 1, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(calYear, calMonth, 0, 23, 59, 59, 999));
  const monthLabel = MONTH_SHORT_NAMES[calMonth - 1] ?? String(calMonth);
  return {
    fiscalYear,
    periodNumber,
    startDate,
    endDate,
    name: `${monthLabel} ${calYear}`,
  };
}

export function computeFiscalPeriodSlot(
  fiscalYear: number,
  periodNumber: number,
  fiscalYearStartMonth = 1
): {
  fiscalYear: number;
  periodNumber: number;
  startDate: Date;
  endDate: Date;
  name: string;
} {
  const startMonth = Math.min(12, Math.max(1, fiscalYearStartMonth || 1));
  const startDate = new Date(
    Date.UTC(fiscalYear, startMonth - 1 + (periodNumber - 1), 1, 0, 0, 0, 0)
  );
  const endDate = new Date(
    Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 0, 23, 59, 59, 999)
  );
  const monthLabel =
    MONTH_SHORT_NAMES[startDate.getUTCMonth()] ?? String(startDate.getUTCMonth() + 1);
  return {
    fiscalYear,
    periodNumber,
    startDate,
    endDate,
    name: `${monthLabel} ${startDate.getUTCFullYear()}`,
  };
}

export async function ensureCompanyAccountingSetupInTx(
  tx: AccountingTx,
  companyId: string,
  actorUserId?: string | null
) {
  const company = await tx.company.findUnique({
    where: { id: companyId },
    select: {
      id: true,
      name: true,
      currency: true,
      fiscalYearStartMonth: true,
    },
  });

  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  let ledgerAccounts = await tx.ledgerAccount.findMany({
    where: { companyId },
    orderBy: { code: "asc" },
  });

  const existingBySystemCode = new Set(
    ledgerAccounts
      .map((a) => a.systemCode)
      .filter((code): code is string => Boolean(code))
  );
  const existingByCode = new Set(ledgerAccounts.map((a) => a.codeNormalized));

  const missingAccounts = SYSTEM_CHART_OF_ACCOUNTS.filter(
    (def) =>
      (!def.systemCode || !existingBySystemCode.has(def.systemCode)) &&
      !existingByCode.has(normalizeAccountingCode(def.code))
  );

  if (missingAccounts.length > 0) {
    await tx.ledgerAccount.createMany({
      data: missingAccounts.map((def) => ({
        companyId,
        code: def.code,
        codeNormalized: normalizeAccountingCode(def.code),
        name: def.name,
        description: def.description,
        type: def.type,
        subType: def.subType,
        normalBalance: def.normalBalance,
        cashFlowCategory: def.cashFlowCategory,
        systemCode: def.systemCode,
        isSystem: def.isSystem,
        allowDirectPosting: def.allowDirectPosting,
        isActive: true,
        createdById: actorUserId ?? null,
      })),
      skipDuplicates: true,
    });

    ledgerAccounts = await tx.ledgerAccount.findMany({
      where: { companyId },
      orderBy: { code: "asc" },
    });
  }

  const bySystemCode = new Map<string, (typeof ledgerAccounts)[number]>();
  const byCode = new Map<string, (typeof ledgerAccounts)[number]>();
  for (const account of ledgerAccounts) {
    if (account.systemCode) {
      bySystemCode.set(account.systemCode, account);
    }
    byCode.set(account.codeNormalized, account);
  }

  let financialAccounts = await tx.financialAccount.findMany({
    where: { companyId },
    include: {
      ledgerAccount: {
        select: { id: true, code: true, name: true, isActive: true },
      },
    },
    orderBy: [{ isDefault: "desc" }, { code: "asc" }],
  });

  const existingFinancialCodes = new Set(
    financialAccounts.map((fa) => fa.codeNormalized)
  );
  const existingFinancialLedgerIds = new Set(
    financialAccounts.map((fa) => fa.ledgerAccountId)
  );
  const defaultByType = new Set(
    financialAccounts.filter((fa) => fa.isDefault).map((fa) => fa.accountType)
  );

  let createdAnyFinancial = false;
  for (const def of DEFAULT_FINANCIAL_ACCOUNTS) {
    const ledgerAccount = bySystemCode.get(def.systemAccountCode);
    if (!ledgerAccount) continue;
    const normalizedCode = normalizeAccountingCode(def.code);
    if (
      existingFinancialCodes.has(normalizedCode) ||
      existingFinancialLedgerIds.has(ledgerAccount.id)
    ) {
      continue;
    }

    const shouldBeDefault = def.isDefault && !defaultByType.has(def.accountType);
    try {
      await tx.financialAccount.create({
        data: {
          companyId,
          ledgerAccountId: ledgerAccount.id,
          code: def.code,
          codeNormalized: normalizedCode,
          name: def.name,
          accountType: def.accountType,
          currency: company.currency,
          isDefault: shouldBeDefault,
          isActive: true,
          createdById: actorUserId ?? null,
        },
      });
      if (shouldBeDefault) {
        defaultByType.add(def.accountType);
      }
      createdAnyFinancial = true;
    } catch (error) {
      if (!isPrismaUniqueConstraintError(error)) {
        throw error;
      }
    }
  }

  if (createdAnyFinancial) {
    financialAccounts = await tx.financialAccount.findMany({
      where: { companyId },
      include: {
        ledgerAccount: {
          select: { id: true, code: true, name: true, isActive: true },
        },
      },
      orderBy: [{ isDefault: "desc" }, { code: "asc" }],
    });
  }

  const now = new Date();
  const currentPeriodCount = await tx.accountingPeriod.count({
    where: { companyId },
  });
  if (currentPeriodCount === 0) {
    const slot = computePeriodSlotForDate(now, company.fiscalYearStartMonth);
    try {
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
    } catch (error) {
      if (!isPrismaUniqueConstraintError(error)) {
        throw error;
      }
    }
  }

  return {
    company,
    ledgerAccounts,
    bySystemCode,
    byCode,
    financialAccounts,
  };
}

export async function getSystemAccountsMapInTx(
  tx: AccountingTx,
  companyId: string,
  actorUserId?: string | null
) {
  const setup = await ensureCompanyAccountingSetupInTx(tx, companyId, actorUserId);

  const requireBySystemCode = (systemCode: string) => {
    const found = setup.bySystemCode.get(systemCode);
    if (!found) {
      throw new AccountingServiceError(
        "NOT_FOUND",
        `Required system ledger account "${systemCode}" is not configured for this company.`,
        404
      );
    }
    if (!found.isActive) {
      throw new AccountingServiceError(
        "ACCOUNT_INACTIVE",
        `Required system ledger account ${found.code} (${found.name}) is inactive.`,
        409
      );
    }
    return found;
  };

  return {
    ...setup,
    requireBySystemCode,
  };
}

export async function resolveOpenAccountingPeriodInTx(
  tx: AccountingTx,
  companyId: string,
  entryDate: Date,
  fiscalYearStartMonth?: number
) {
  if (Number.isNaN(entryDate.getTime())) {
    throw new AccountingServiceError(
      "INVALID_INPUT",
      "A valid transaction date is required to resolve an accounting period.",
      400
    );
  }

  let period = await tx.accountingPeriod.findFirst({
    where: {
      companyId,
      startDate: { lte: entryDate },
      endDate: { gte: entryDate },
    },
    orderBy: { startDate: "asc" },
  });

  if (!period) {
    let startMonth = fiscalYearStartMonth;
    if (!startMonth) {
      const company = await tx.company.findUnique({
        where: { id: companyId },
        select: { fiscalYearStartMonth: true },
      });
      if (!company) {
        throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
      }
      startMonth = company.fiscalYearStartMonth;
    }

    const slot = computePeriodSlotForDate(entryDate, startMonth);
    const existingByFiscal = await tx.accountingPeriod.findUnique({
      where: {
        companyId_fiscalYear_periodNumber: {
          companyId,
          fiscalYear: slot.fiscalYear,
          periodNumber: slot.periodNumber,
        },
      },
    });

    if (existingByFiscal) {
      period = existingByFiscal;
    } else {
      try {
        period = await tx.accountingPeriod.create({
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
      } catch (error) {
        if (!isPrismaUniqueConstraintError(error)) {
          throw error;
        }
        period = await tx.accountingPeriod.findFirst({
          where: {
            companyId,
            startDate: { lte: entryDate },
            endDate: { gte: entryDate },
          },
        });
      }
    }
  }

  if (!period) {
    throw new AccountingServiceError(
      "NOT_FOUND",
      "Unable to resolve an accounting period for the selected date.",
      404
    );
  }

  if (period.status !== "OPEN") {
    throw new AccountingServiceError(
      "PERIOD_CLOSED",
      `Accounting period "${period.name}" is ${period.status.toLowerCase()} and cannot accept postings dated ${entryDate.toISOString().slice(0, 10)}.`,
      409
    );
  }

  return period;
}

export async function resolveFinancialAccountInTx(
  tx: AccountingTx,
  companyId: string,
  options?: {
    financialAccountId?: string | null;
    paymentMethod?: PaymentMethod | null;
    currency?: string | null;
    actorUserId?: string | null;
  }
) {
  const setup = await ensureCompanyAccountingSetupInTx(
    tx,
    companyId,
    options?.actorUserId
  );

  if (options?.financialAccountId) {
    const explicit = await tx.financialAccount.findFirst({
      where: { id: options.financialAccountId, companyId },
      include: {
        ledgerAccount: {
          select: { id: true, code: true, name: true, isActive: true },
        },
      },
    });
    if (!explicit) {
      throw new AccountingServiceError(
        "NOT_FOUND",
        "Selected cash or bank account was not found in this company.",
        404
      );
    }
    if (!explicit.isActive || !explicit.ledgerAccount.isActive) {
      throw new AccountingServiceError(
        "ACCOUNT_INACTIVE",
        `Cash/bank account "${explicit.name}" is inactive and cannot record payments.`,
        409
      );
    }
    if (options.currency && explicit.currency !== options.currency) {
      throw new AccountingServiceError(
        "CURRENCY_LOCKED",
        `Cash/bank account currency (${explicit.currency}) does not match transaction currency (${options.currency}).`,
        409
      );
    }
    return explicit;
  }

  const activeAccounts = setup.financialAccounts.filter(
    (fa) => fa.isActive && fa.ledgerAccount.isActive
  );

  const preferredTypes: FinancialAccountType[] =
    options?.paymentMethod === "CASH"
      ? ["CASH", "BANK", "CARD_CLEARING", "MOBILE_WALLET"]
      : options?.paymentMethod === "CARD"
        ? ["CARD_CLEARING", "BANK", "CASH", "MOBILE_WALLET"]
        : options?.paymentMethod === "MOBILE_PAYMENT"
          ? ["MOBILE_WALLET", "BANK", "CASH", "CARD_CLEARING"]
          : ["BANK", "CASH", "CARD_CLEARING", "MOBILE_WALLET"];

  for (const targetType of preferredTypes) {
    const defaultMatch = activeAccounts.find(
      (fa) => fa.accountType === targetType && fa.isDefault
    );
    if (defaultMatch) return defaultMatch;

    const firstTypeMatch = activeAccounts.find((fa) => fa.accountType === targetType);
    if (firstTypeMatch) return firstTypeMatch;
  }

  const fallback = activeAccounts[0];
  if (!fallback) {
    throw new AccountingServiceError(
      "ACCOUNT_INACTIVE",
      "No active cash or bank account is configured for this company.",
      409
    );
  }
  return fallback;
}

export async function allocateUniqueEntryNumberInTx(
  tx: AccountingTx,
  companyId: string,
  preferredEntryNumber?: string | null
) {
  if (preferredEntryNumber && preferredEntryNumber.trim().length > 0) {
    const trimmed = preferredEntryNumber.trim();
    const normalized = normalizeAccountingCode(trimmed);
    const existing = await tx.journalEntry.findUnique({
      where: {
        companyId_entryNumberNormalized: {
          companyId,
          entryNumberNormalized: normalized,
        },
      },
      select: { id: true },
    });
    if (existing) {
      throw new AccountingServiceError(
        "DUPLICATE_NUMBER",
        `Journal entry number "${trimmed}" already exists in this company.`,
        409
      );
    }
    return {
      entryNumber: trimmed,
      entryNumberNormalized: normalized,
    };
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generateAccountingDocNumber("JE");
    const normalized = normalizeAccountingCode(candidate);
    const existing = await tx.journalEntry.findUnique({
      where: {
        companyId_entryNumberNormalized: {
          companyId,
          entryNumberNormalized: normalized,
        },
      },
      select: { id: true },
    });
    if (!existing) {
      return { entryNumber: candidate, entryNumberNormalized: normalized };
    }
  }

  throw new AccountingServiceError(
    "DUPLICATE_NUMBER",
    "Unable to allocate a unique journal entry number.",
    409
  );
}

export interface PostingLineInput {
  accountId: string;
  branchId?: string | null;
  customerId?: string | null;
  supplierId?: string | null;
  description?: string | null;
  debit?: Prisma.Decimal | number | string | null;
  credit?: Prisma.Decimal | number | string | null;
}

export interface PostSystemJournalEntryInput {
  companyId: string;
  branchId?: string | null;
  entryDate: Date;
  sourceType: JournalSourceType;
  sourceId?: string | null;
  reference?: string | null;
  description: string;
  currency?: string | null;
  entryNumber?: string | null;
  idempotencyKey?: string | null;
  reversalOfId?: string | null;
  reversalReason?: string | null;
  postedById?: string | null;
  createdById?: string | null;
  postedAt?: Date;
  enforceDirectPostingCheck?: boolean;
  onDuplicate?: "ERROR" | "RETURN_EXISTING";
  lines: PostingLineInput[];
}

export async function postSystemJournalEntryInTx(
  tx: AccountingTx,
  input: PostSystemJournalEntryInput
) {
  if (input.idempotencyKey) {
    const existingByIdempotency = await tx.journalEntry.findFirst({
      where: {
        companyId: input.companyId,
        idempotencyKey: input.idempotencyKey,
      },
      include: {
        lines: {
          orderBy: { lineNumber: "asc" },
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
          },
        },
        period: {
          select: { id: true, name: true, status: true },
        },
      },
    });
    if (existingByIdempotency) {
      return existingByIdempotency;
    }
  }

  if (input.sourceId) {
    const existingBySource = await tx.journalEntry.findFirst({
      where: {
        companyId: input.companyId,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
      },
      include: {
        lines: {
          orderBy: { lineNumber: "asc" },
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
          },
        },
        period: {
          select: { id: true, name: true, status: true },
        },
      },
    });
    if (existingBySource) {
      if (input.onDuplicate === "RETURN_EXISTING") {
        return existingBySource;
      }
      throw new AccountingServiceError(
        "DUPLICATE_POSTING",
        `A journal entry (${existingBySource.entryNumber}) is already posted for ${input.sourceType} (${input.sourceId}).`,
        409
      );
    }
  }

  const company = await tx.company.findUnique({
    where: { id: input.companyId },
    select: { id: true, currency: true, fiscalYearStartMonth: true },
  });
  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const effectiveCurrency = (input.currency ?? company.currency).toUpperCase();
  if (effectiveCurrency !== company.currency.toUpperCase()) {
    throw new AccountingServiceError(
      "CURRENCY_LOCKED",
      `Journal entry currency (${effectiveCurrency}) must match company reporting currency (${company.currency}).`,
      409
    );
  }

  const period = await resolveOpenAccountingPeriodInTx(
    tx,
    input.companyId,
    input.entryDate,
    company.fiscalYearStartMonth
  );

  const normalizedLines = input.lines.map((line) => ({
    accountId: line.accountId,
    branchId: line.branchId ?? input.branchId ?? null,
    customerId: line.customerId ?? null,
    supplierId: line.supplierId ?? null,
    description: line.description?.trim() ? line.description.trim() : null,
    debit: roundMoney(toDec(line.debit)),
    credit: roundMoney(toDec(line.credit)),
  }));

  const { totalDebit, totalCredit } = assertBalancedJournalLines(normalizedLines);

  const accountIds = Array.from(new Set(normalizedLines.map((line) => line.accountId)));
  const accounts = await tx.ledgerAccount.findMany({
    where: {
      companyId: input.companyId,
      id: { in: accountIds },
    },
    select: {
      id: true,
      code: true,
      name: true,
      isActive: true,
      allowDirectPosting: true,
    },
  });
  const accountMap = new Map(accounts.map((a) => [a.id, a]));

  for (const accountId of accountIds) {
    const account = accountMap.get(accountId);
    if (!account) {
      throw new AccountingServiceError(
        "NOT_FOUND",
        `Ledger account "${accountId}" was not found in this company.`,
        404
      );
    }
    if (!account.isActive) {
      throw new AccountingServiceError(
        "ACCOUNT_INACTIVE",
        `Ledger account ${account.code} (${account.name}) is inactive and cannot accept postings.`,
        409
      );
    }
    if (input.enforceDirectPostingCheck && !account.allowDirectPosting) {
      throw new AccountingServiceError(
        "DIRECT_POSTING_DISALLOWED",
        `Direct manual posting is disallowed on control account ${account.code} (${account.name}). Use the dedicated operational module instead.`,
        400
      );
    }
  }

  const branchIdsToVerify = Array.from(
    new Set(
      [input.branchId, ...normalizedLines.map((l) => l.branchId)].filter(
        (id): id is string => Boolean(id)
      )
    )
  );
  if (branchIdsToVerify.length > 0) {
    const branches = await tx.branch.findMany({
      where: {
        companyId: input.companyId,
        id: { in: branchIdsToVerify },
      },
      select: { id: true },
    });
    if (branches.length !== branchIdsToVerify.length) {
      throw new AccountingServiceError(
        "NOT_FOUND",
        "One or more selected branches do not belong to the active company.",
        404
      );
    }
  }

  const allocatedNumber = await allocateUniqueEntryNumberInTx(
    tx,
    input.companyId,
    input.entryNumber
  );

  const postedAt = input.postedAt ?? new Date();
  let createdEntry;
  try {
    createdEntry = await tx.journalEntry.create({
      data: {
        companyId: input.companyId,
        branchId: input.branchId ?? null,
        periodId: period.id,
        entryNumber: allocatedNumber.entryNumber,
        entryNumberNormalized: allocatedNumber.entryNumberNormalized,
        entryDate: input.entryDate,
        status: "POSTED",
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        reference: input.reference?.trim() ? input.reference.trim() : null,
        description: input.description.trim(),
        currency: company.currency,
        totalDebit,
        totalCredit,
        idempotencyKey: input.idempotencyKey ?? null,
        reversalOfId: input.reversalOfId ?? null,
        reversalReason: input.reversalReason?.trim() ? input.reversalReason.trim() : null,
        postedAt,
        postedById: input.postedById ?? null,
        createdById: input.createdById ?? input.postedById ?? null,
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
      include: {
        lines: {
          orderBy: { lineNumber: "asc" },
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
          },
        },
        period: {
          select: { id: true, name: true, status: true },
        },
      },
    });
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      throw new AccountingServiceError(
        "DUPLICATE_POSTING",
        "Duplicate journal posting detected for this transaction or reference.",
        409
      );
    }
    throw error;
  }

  await tx.auditLog.create({
    data: {
      companyId: input.companyId,
      actorUserId: input.postedById ?? input.createdById ?? null,
      action: "JOURNAL_ENTRY_POSTED",
      targetType: "JournalEntry",
      targetId: createdEntry.id,
      metadata: {
        entryNumber: createdEntry.entryNumber,
        sourceType: createdEntry.sourceType,
        sourceId: createdEntry.sourceId,
        branchId: input.branchId ?? null,
        totalDebit: createdEntry.totalDebit.toFixed(2),
        totalCredit: createdEntry.totalCredit.toFixed(2),
        currency: createdEntry.currency,
        periodId: period.id,
        reversalOfId: createdEntry.reversalOfId,
      },
    },
  });

  return createdEntry;
}

function inferReversalSourceType(sourceType: JournalSourceType): JournalSourceType {
  switch (sourceType) {
    case "SALES_INVOICE":
      return "SALES_INVOICE_VOID";
    case "CUSTOMER_PAYMENT":
      return "CUSTOMER_PAYMENT_REVERSAL";
    case "SUPPLIER_BILL":
      return "SUPPLIER_BILL_VOID";
    case "SUPPLIER_PAYMENT":
      return "SUPPLIER_PAYMENT_REVERSAL";
    case "EXPENSE":
    case "EXPENSE_PAYMENT":
      return "EXPENSE_VOID";
    default:
      return "MANUAL";
  }
}

export async function postReversalJournalEntryInTx(
  tx: AccountingTx,
  params: {
    companyId: string;
    originalEntryId: string;
    reason: string;
    reversalDate?: Date | null;
    sourceType?: JournalSourceType;
    sourceId?: string | null;
    branchId?: string | null;
    actorUserId?: string | null;
    idempotencyKey?: string | null;
  }
) {
  const original = await tx.journalEntry.findFirst({
    where: {
      id: params.originalEntryId,
      companyId: params.companyId,
    },
    include: {
      lines: {
        orderBy: { lineNumber: "asc" },
      },
      reversedBy: {
        select: { id: true, entryNumber: true },
      },
    },
  });

  if (!original) {
    throw new AccountingServiceError("NOT_FOUND", "Journal entry not found.", 404);
  }
  if (original.status !== "POSTED") {
    throw new AccountingServiceError(
      "ENTRY_IMMUTABLE",
      "Only posted journal entries can be reversed.",
      409
    );
  }
  if (original.reversedBy) {
    throw new AccountingServiceError(
      "ALREADY_REVERSED",
      `Journal entry ${original.entryNumber} was already reversed by ${original.reversedBy.entryNumber}.`,
      409
    );
  }

  const now = new Date();
  const effectiveDate =
    params.reversalDate ?? (now < original.entryDate ? original.entryDate : now);

  if (effectiveDate < original.entryDate) {
    throw new AccountingServiceError(
      "INVALID_INPUT",
      `Reversal date (${effectiveDate.toISOString().slice(0, 10)}) cannot be earlier than the original entry date (${original.entryDate.toISOString().slice(0, 10)}).`,
      400
    );
  }

  const reversedLines: PostingLineInput[] = original.lines.map((line) => ({
    accountId: line.accountId,
    branchId: line.branchId,
    customerId: line.customerId,
    supplierId: line.supplierId,
    description: line.description
      ? `Reversal: ${line.description}`
      : `Reversal of ${original.entryNumber}`,
    debit: line.credit,
    credit: line.debit,
  }));

  const reversalEntry = await postSystemJournalEntryInTx(tx, {
    companyId: params.companyId,
    branchId: params.branchId ?? original.branchId,
    entryDate: effectiveDate,
    sourceType: params.sourceType ?? inferReversalSourceType(original.sourceType),
    sourceId: params.sourceId ?? null,
    reference: original.entryNumber,
    description: `Reversal of ${original.entryNumber}: ${params.reason.trim()}`,
    currency: original.currency,
    idempotencyKey: params.idempotencyKey ?? null,
    reversalOfId: original.id,
    reversalReason: params.reason.trim(),
    postedById: params.actorUserId ?? null,
    createdById: params.actorUserId ?? null,
    enforceDirectPostingCheck: false,
    lines: reversedLines,
  });

  await tx.auditLog.create({
    data: {
      companyId: params.companyId,
      actorUserId: params.actorUserId ?? null,
      action: "JOURNAL_ENTRY_REVERSED",
      targetType: "JournalEntry",
      targetId: original.id,
      metadata: {
        originalEntryNumber: original.entryNumber,
        reversalEntryId: reversalEntry.id,
        reversalEntryNumber: reversalEntry.entryNumber,
        branchId: params.branchId ?? original.branchId ?? null,
        reason: params.reason.trim(),
      },
    },
  });

  return reversalEntry;
}

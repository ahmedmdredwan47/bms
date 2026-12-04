import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type {
  AccountSubTypeValue,
  AccountTypeValue,
  CashFlowCategoryValue,
  NormalBalanceValue,
} from "@/validation/accounting.schema";

export type AccountingErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "DUPLICATE_NUMBER"
  | "DUPLICATE_CODE"
  | "DUPLICATE_POSTING"
  | "UNBALANCED_ENTRY"
  | "ENTRY_IMMUTABLE"
  | "ALREADY_REVERSED"
  | "PERIOD_CLOSED"
  | "PERIOD_OVERLAP"
  | "ACCOUNT_INACTIVE"
  | "DIRECT_POSTING_DISALLOWED"
  | "SYSTEM_ACCOUNT_PROTECTED"
  | "ACCOUNT_HAS_ENTRIES"
  | "CURRENCY_LOCKED"
  | "INVALID_ACCOUNT_TYPE"
  | "HAS_PAYMENTS"
  | "PAYMENT_EXCEEDS_BALANCE"
  | "DOCUMENT_VOIDED"
  | "SAME_ACCOUNT_TRANSFER";

export class AccountingServiceError extends Error {
  readonly code: AccountingErrorCode;
  readonly status: 400 | 403 | 404 | 409;
  readonly issues?: Record<string, string[]>;

  constructor(
    code: AccountingErrorCode,
    message: string,
    status: 400 | 403 | 404 | 409,
    issues?: Record<string, string[]>
  ) {
    super(message);
    this.name = "AccountingServiceError";
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

export const ZERO_DEC = new Prisma.Decimal(0);
const HUNDRED_DEC = new Prisma.Decimal(100);

export function toDec(
  value: Prisma.Decimal | number | string | null | undefined
): Prisma.Decimal {
  if (value === null || value === undefined) return ZERO_DEC;
  if (value instanceof Prisma.Decimal) return value;
  return new Prisma.Decimal(String(value));
}

export function roundMoney(dec: Prisma.Decimal): Prisma.Decimal {
  return dec.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function toMoneyNumber(
  value: Prisma.Decimal | number | string | null | undefined
): number {
  return Number(roundMoney(toDec(value)).toFixed(2));
}

export function toMoneyString(
  value: Prisma.Decimal | number | string | null | undefined
): string {
  return roundMoney(toDec(value)).toFixed(2);
}

export function normalizeAccountingCode(value: string): string {
  return value.trim().toUpperCase();
}

export function generateAccountingDocNumber(
  prefix: "JE" | "EXP" | "EXPP" | "CTR"
): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:TZ.]/g, "")
    .slice(2, 10);
  const rand = randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function defaultNormalBalanceForType(type: AccountTypeValue): NormalBalanceValue {
  switch (type) {
    case "ASSET":
    case "EXPENSE":
      return "DEBIT";
    case "LIABILITY":
    case "EQUITY":
    case "REVENUE":
      return "CREDIT";
  }
}

export function defaultCashFlowCategoryForSubType(
  subType: AccountSubTypeValue
): CashFlowCategoryValue {
  switch (subType) {
    case "CASH":
    case "BANK":
      return "CASH";
    case "FIXED_ASSET":
      return "INVESTING";
    case "LONG_TERM_LIABILITY":
    case "OWNERS_EQUITY":
    case "RETAINED_EARNINGS":
    case "OPENING_BALANCE_EQUITY":
      return "FINANCING";
    default:
      return "OPERATING";
  }
}

export interface SystemAccountDefinition {
  code: string;
  name: string;
  description: string;
  type: AccountTypeValue;
  subType: AccountSubTypeValue;
  normalBalance: NormalBalanceValue;
  cashFlowCategory: CashFlowCategoryValue;
  systemCode: string | null;
  isSystem: boolean;
  allowDirectPosting: boolean;
}

export const SYSTEM_CHART_OF_ACCOUNTS: readonly SystemAccountDefinition[] = [
  {
    code: "1010",
    name: "Petty Cash",
    description: "On-hand physical cash register and branch petty cash funds.",
    type: "ASSET",
    subType: "CASH",
    normalBalance: "DEBIT",
    cashFlowCategory: "CASH",
    systemCode: "PETTY_CASH",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "1020",
    name: "Operating Bank Account",
    description:
      "Primary company checking account for customer receipts and vendor payouts.",
    type: "ASSET",
    subType: "BANK",
    normalBalance: "DEBIT",
    cashFlowCategory: "CASH",
    systemCode: "OPERATING_BANK",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "1100",
    name: "Accounts Receivable",
    description: "Control account for open customer invoices and trade receivables.",
    type: "ASSET",
    subType: "ACCOUNTS_RECEIVABLE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: "ACCOUNTS_RECEIVABLE",
    isSystem: true,
    allowDirectPosting: false,
  },
  {
    code: "1200",
    name: "Inventory Asset",
    description:
      "Perpetual inventory valuation control account across active warehouses.",
    type: "ASSET",
    subType: "INVENTORY",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: "INVENTORY_ASSET",
    isSystem: true,
    allowDirectPosting: false,
  },
  {
    code: "1350",
    name: "Input Tax Recoverable",
    description:
      "Recoverable VAT/GST/sales tax paid on supplier bills and operating expenses.",
    type: "ASSET",
    subType: "OTHER_CURRENT_ASSET",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: "INPUT_TAX_RECOVERABLE",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "1400",
    name: "Prepaid Expenses",
    description: "Prepaid insurance, rent deposits, and annual software prepayments.",
    type: "ASSET",
    subType: "OTHER_CURRENT_ASSET",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "1500",
    name: "Property & Equipment",
    description: "Warehouse racking, forklifts, computers, and long-lived fixed assets.",
    type: "ASSET",
    subType: "FIXED_ASSET",
    normalBalance: "DEBIT",
    cashFlowCategory: "INVESTING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "2000",
    name: "Accounts Payable",
    description: "Control account for unpaid supplier bills and accrued vendor expenses.",
    type: "LIABILITY",
    subType: "ACCOUNTS_PAYABLE",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    systemCode: "ACCOUNTS_PAYABLE",
    isSystem: true,
    allowDirectPosting: false,
  },
  {
    code: "2100",
    name: "Accrued Purchases (GRNI)",
    description: "Goods received not yet invoiced clearing liability for PO receipts.",
    type: "LIABILITY",
    subType: "GRNI_ACCRUED",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    systemCode: "GRNI_ACCRUED",
    isSystem: true,
    allowDirectPosting: false,
  },
  {
    code: "2200",
    name: "Sales Tax Payable",
    description: "Output sales tax / VAT collected on customer sales invoices.",
    type: "LIABILITY",
    subType: "TAX_PAYABLE",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    systemCode: "SALES_TAX_PAYABLE",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "2300",
    name: "Accrued Payroll & Liabilities",
    description: "Short-term accrued wages, benefits, and non-trade payables.",
    type: "LIABILITY",
    subType: "OTHER_CURRENT_LIABILITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "2500",
    name: "Long-Term Debt & Notes Payable",
    description: "Term loans, equipment financing, and long-term notes payable.",
    type: "LIABILITY",
    subType: "LONG_TERM_LIABILITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "FINANCING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "3000",
    name: "Owner's Capital",
    description: "Paid-in capital and owner equity contributions.",
    type: "EQUITY",
    subType: "OWNERS_EQUITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "FINANCING",
    systemCode: "OWNERS_CAPITAL",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "3100",
    name: "Owner's Drawings & Distributions",
    description: "Capital distributions and owner withdrawals.",
    type: "EQUITY",
    subType: "OWNERS_EQUITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "FINANCING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "3200",
    name: "Retained Earnings",
    description: "Accumulated undistributed net earnings across closed fiscal periods.",
    type: "EQUITY",
    subType: "RETAINED_EARNINGS",
    normalBalance: "CREDIT",
    cashFlowCategory: "FINANCING",
    systemCode: "RETAINED_EARNINGS",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "3900",
    name: "Opening Balance Equity",
    description:
      "Clearing equity account for initial inventory counts and opening balances.",
    type: "EQUITY",
    subType: "OPENING_BALANCE_EQUITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "FINANCING",
    systemCode: "OPENING_BALANCE_EQUITY",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "4000",
    name: "Sales Revenue",
    description: "Product and merchandise revenue recognized from customer invoices.",
    type: "REVENUE",
    subType: "OPERATING_REVENUE",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    systemCode: "SALES_REVENUE",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "4100",
    name: "Service Revenue",
    description: "Non-inventory consulting, calibration, and installation revenue.",
    type: "REVENUE",
    subType: "OPERATING_REVENUE",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    systemCode: "SERVICE_REVENUE",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "4900",
    name: "Other Operating Income",
    description: "Miscellaneous operating income and vendor rebates.",
    type: "REVENUE",
    subType: "OTHER_INCOME",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    systemCode: "OTHER_INCOME",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "5000",
    name: "Cost of Goods Sold",
    description: "Perpetual inventory cost recognized upon sales invoice fulfillment.",
    type: "EXPENSE",
    subType: "COGS",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: "COGS",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "5100",
    name: "Direct Purchases & Materials",
    description: "Direct non-PO purchases and non-stocked vendor materials.",
    type: "EXPENSE",
    subType: "COGS",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: "DIRECT_PURCHASES",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "5150",
    name: "Inventory Adjustments & Shrinkage",
    description:
      "Cycle count write-offs, damaged stock, and warehouse adjustment offsets.",
    type: "EXPENSE",
    subType: "COGS",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: "INVENTORY_ADJUSTMENT",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "5190",
    name: "Purchase Price & Rounding Variance",
    description:
      "PO receipt-to-bill price discounts and moving-average rounding variances.",
    type: "EXPENSE",
    subType: "COGS",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: "PURCHASE_VARIANCE",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "6000",
    name: "General Operating Expenses",
    description: "Uncategorized operating expenses and administrative costs.",
    type: "EXPENSE",
    subType: "OPERATING_EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: "OPERATING_EXPENSES",
    isSystem: true,
    allowDirectPosting: true,
  },
  {
    code: "6100",
    name: "Logistics & Freight",
    description: "Inbound/outbound freight, LTL carriers, and delivery expenses.",
    type: "EXPENSE",
    subType: "OPERATING_EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "6200",
    name: "Facilities & Utilities",
    description: "Warehouse rent, electricity, water, and facility maintenance.",
    type: "EXPENSE",
    subType: "OPERATING_EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "6300",
    name: "Cloud & Software",
    description: "ERP licenses, SaaS subscriptions, and IT infrastructure.",
    type: "EXPENSE",
    subType: "OPERATING_EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "6400",
    name: "Payroll & Benefits",
    description: "Salaries, wages, payroll taxes, and employee benefits.",
    type: "EXPENSE",
    subType: "OPERATING_EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "6500",
    name: "Marketing & Advertising",
    description: "Trade shows, digital campaigns, and customer acquisition spend.",
    type: "EXPENSE",
    subType: "OPERATING_EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "6600",
    name: "Supplies & Packaging",
    description: "Office consumables and non-inventory packing materials.",
    type: "EXPENSE",
    subType: "OPERATING_EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "6700",
    name: "Professional & Legal Fees",
    description: "Accounting, audit, legal, and outside advisory fees.",
    type: "EXPENSE",
    subType: "OPERATING_EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: null,
    isSystem: false,
    allowDirectPosting: true,
  },
  {
    code: "6800",
    name: "Bank & Payment Fees",
    description: "Card merchant fees, wire fees, and banking service charges.",
    type: "EXPENSE",
    subType: "OPERATING_EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    systemCode: "BANK_FEES",
    isSystem: true,
    allowDirectPosting: true,
  },
] as const;

export const DEFAULT_FINANCIAL_ACCOUNTS = [
  {
    code: "CASH-01",
    name: "Petty Cash",
    accountType: "CASH" as const,
    systemAccountCode: "PETTY_CASH",
    isDefault: true,
  },
  {
    code: "BANK-01",
    name: "Operating Checking Account",
    accountType: "BANK" as const,
    systemAccountCode: "OPERATING_BANK",
    isDefault: true,
  },
] as const;

/**
 * Pure decimal helper that validates double-entry balance equality.
 */
export function assertBalancedJournalLines(
  lines: Array<{ debit: Prisma.Decimal; credit: Prisma.Decimal }>
): { totalDebit: Prisma.Decimal; totalCredit: Prisma.Decimal } {
  if (lines.length < 2) {
    throw new AccountingServiceError(
      "UNBALANCED_ENTRY",
      "A double-entry journal requires at least two lines.",
      400
    );
  }

  let totalDebit = ZERO_DEC;
  let totalCredit = ZERO_DEC;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const debit = roundMoney(line.debit);
    const credit = roundMoney(line.credit);

    if (debit.lt(0) || credit.lt(0)) {
      throw new AccountingServiceError(
        "INVALID_INPUT",
        `Line ${i + 1} cannot contain negative debit or credit values.`,
        400
      );
    }
    if (debit.gt(0) && credit.gt(0)) {
      throw new AccountingServiceError(
        "INVALID_INPUT",
        `Line ${i + 1} cannot have both debit and credit values.`,
        400
      );
    }
    if (debit.eq(0) && credit.eq(0)) {
      throw new AccountingServiceError(
        "INVALID_INPUT",
        `Line ${i + 1} must have either a positive debit or credit amount.`,
        400
      );
    }

    totalDebit = totalDebit.plus(debit);
    totalCredit = totalCredit.plus(credit);
  }

  totalDebit = roundMoney(totalDebit);
  totalCredit = roundMoney(totalCredit);

  if (totalDebit.lte(0) || !totalDebit.eq(totalCredit)) {
    throw new AccountingServiceError(
      "UNBALANCED_ENTRY",
      `Journal entry is out of balance: debits (${totalDebit.toFixed(2)}) do not equal credits (${totalCredit.toFixed(2)}).`,
      400,
      {
        lines: [
          `Debits (${totalDebit.toFixed(2)}) must equal Credits (${totalCredit.toFixed(2)}).`,
        ],
      }
    );
  }

  return { totalDebit, totalCredit };
}

/**
 * Computes signed balance according to account's normal balance (`DEBIT` vs `CREDIT`).
 */
export function computeSignedBalance(
  normalBalance: NormalBalanceValue,
  debitTotal: Prisma.Decimal,
  creditTotal: Prisma.Decimal
): Prisma.Decimal {
  return normalBalance === "DEBIT"
    ? roundMoney(debitTotal.minus(creditTotal))
    : roundMoney(creditTotal.minus(debitTotal));
}

export function allocateProportionallyByWeight(
  totalAmount: Prisma.Decimal,
  weights: Prisma.Decimal[]
): Prisma.Decimal[] {
  const totalRounded = roundMoney(totalAmount);
  if (weights.length === 0) return [];
  if (totalRounded.eq(0)) return weights.map(() => ZERO_DEC);

  const weightSum = weights.reduce((acc, w) => acc.plus(w.abs()), ZERO_DEC);
  if (weightSum.eq(0)) {
    return weights.map((_, idx) => (idx === 0 ? totalRounded : ZERO_DEC));
  }

  let remaining = totalRounded;
  const lastPositiveIdx = weights.reduce(
    (acc, w, idx) => (w.abs().gt(0) ? idx : acc),
    -1
  );

  return weights.map((w, idx) => {
    if (w.abs().eq(0)) return ZERO_DEC;
    if (idx === lastPositiveIdx) {
      return roundMoney(remaining);
    }
    const share = roundMoney(totalRounded.times(w.abs()).div(weightSum));
    remaining = remaining.minus(share);
    return share;
  });
}

export function computePercentRatio(
  numerator: Prisma.Decimal,
  denominator: Prisma.Decimal
): number {
  if (denominator.eq(0)) return 0;
  return Number(numerator.div(denominator).times(HUNDRED_DEC).toFixed(1));
}

export function buildDateRangeFilter(
  dateFrom?: string | null,
  dateTo?: string | null
): Prisma.DateTimeFilter | undefined {
  if (!dateFrom && !dateTo) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (dateFrom) {
    filter.gte = new Date(`${dateFrom.slice(0, 10)}T00:00:00.000Z`);
  }
  if (dateTo) {
    filter.lte = new Date(`${dateTo.slice(0, 10)}T23:59:59.999Z`);
  }
  return filter;
}

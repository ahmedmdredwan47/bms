import { z } from "zod";
import {
  optionalIdSchema,
  optionalTrimmedText,
  SORT_DIRECTION_VALUES,
} from "@/validation/common.schema";
import {
  optionalDateFilterSchema,
  optionalIdempotencyKeySchema,
  optionalReferenceNumberSchema,
} from "@/validation/inventory.schema";
import { optionalDateInputSchema, PAYMENT_METHODS } from "@/validation/sales.schema";

export const ACCOUNT_TYPES = [
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "REVENUE",
  "EXPENSE",
] as const;

export const ACCOUNT_SUB_TYPES = [
  "CASH",
  "BANK",
  "ACCOUNTS_RECEIVABLE",
  "INVENTORY",
  "OTHER_CURRENT_ASSET",
  "FIXED_ASSET",
  "ACCOUNTS_PAYABLE",
  "GRNI_ACCRUED",
  "TAX_PAYABLE",
  "OTHER_CURRENT_LIABILITY",
  "LONG_TERM_LIABILITY",
  "OWNERS_EQUITY",
  "RETAINED_EARNINGS",
  "OPENING_BALANCE_EQUITY",
  "OPERATING_REVENUE",
  "OTHER_INCOME",
  "COGS",
  "OPERATING_EXPENSE",
  "OTHER_EXPENSE",
] as const;

export const NORMAL_BALANCES = ["DEBIT", "CREDIT"] as const;

export const CASH_FLOW_CATEGORIES = [
  "CASH",
  "OPERATING",
  "INVESTING",
  "FINANCING",
  "NON_CASH",
] as const;

export const ACCOUNTING_PERIOD_STATUSES = ["OPEN", "CLOSED", "LOCKED"] as const;

export const JOURNAL_ENTRY_STATUSES = ["DRAFT", "POSTED"] as const;

export const JOURNAL_SOURCE_TYPES = [
  "MANUAL",
  "SALES_INVOICE",
  "SALES_INVOICE_VOID",
  "CUSTOMER_PAYMENT",
  "CUSTOMER_PAYMENT_REVERSAL",
  "PURCHASE_RECEIPT",
  "SUPPLIER_BILL",
  "SUPPLIER_BILL_VOID",
  "SUPPLIER_PAYMENT",
  "SUPPLIER_PAYMENT_REVERSAL",
  "STOCK_ADJUSTMENT",
  "STOCK_TRANSFER",
  "EXPENSE",
  "EXPENSE_PAYMENT",
  "EXPENSE_VOID",
  "CASH_TRANSFER",
  "PERIOD_CLOSING",
  "OPENING_BALANCE",
] as const;

export const FINANCIAL_ACCOUNT_TYPES = [
  "CASH",
  "BANK",
  "CARD_CLEARING",
  "MOBILE_WALLET",
] as const;

export const EXPENSE_STATUSES = ["DRAFT", "POSTED", "PARTIAL", "PAID", "VOID"] as const;

export type AccountTypeValue = (typeof ACCOUNT_TYPES)[number];
export type AccountSubTypeValue = (typeof ACCOUNT_SUB_TYPES)[number];
export type NormalBalanceValue = (typeof NORMAL_BALANCES)[number];
export type CashFlowCategoryValue = (typeof CASH_FLOW_CATEGORIES)[number];
export type AccountingPeriodStatusValue = (typeof ACCOUNTING_PERIOD_STATUSES)[number];
export type JournalEntryStatusValue = (typeof JOURNAL_ENTRY_STATUSES)[number];
export type JournalSourceTypeValue = (typeof JOURNAL_SOURCE_TYPES)[number];
export type FinancialAccountTypeValue = (typeof FINANCIAL_ACCOUNT_TYPES)[number];
export type ExpenseStatusValue = (typeof EXPENSE_STATUSES)[number];

function moneySchema(label: string, options?: { allowZero?: boolean }) {
  const allowZero = options?.allowZero ?? false;
  return z.union([z.number(), z.string()]).transform((value, ctx) => {
    const numeric =
      typeof value === "string"
        ? value.trim() === ""
          ? allowZero
            ? 0
            : Number.NaN
          : Number(value.trim())
        : value;
    if (!Number.isFinite(numeric)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${label} must be a finite number`,
      });
      return z.NEVER;
    }
    if (allowZero ? numeric < 0 : numeric <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: allowZero
          ? `${label} cannot be negative`
          : `${label} must be greater than zero`,
      });
      return z.NEVER;
    }
    if (numeric > 999_999_999_999) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${label} exceeds maximum supported limit`,
      });
      return z.NEVER;
    }
    const factor = 100;
    if (Math.abs(numeric * factor - Math.round(numeric * factor)) >= 1e-6) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${label} supports at most 2 decimal places`,
      });
      return z.NEVER;
    }
    return Math.round((numeric + Number.EPSILON) * factor) / factor;
  });
}

export const accountCodeSchema = z
  .string()
  .trim()
  .min(2, "Account code must be at least 2 characters")
  .max(20, "Account code must be at most 20 characters")
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => /^[A-Z0-9][A-Z0-9._-]{1,19}$/.test(value),
    "Account code may only contain letters, numbers, dots, hyphens, or underscores"
  );

export const ledgerAccountInputSchema = z.object({
  code: accountCodeSchema,
  name: z
    .string()
    .trim()
    .min(2, "Account name must be at least 2 characters")
    .max(100, "Account name must be at most 100 characters"),
  description: optionalTrimmedText(400, "Description"),
  type: z.enum(ACCOUNT_TYPES),
  subType: z.enum(ACCOUNT_SUB_TYPES),
  cashFlowCategory: z.enum(CASH_FLOW_CATEGORIES).optional(),
  parentAccountId: optionalIdSchema,
  allowDirectPosting: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export type LedgerAccountInput = z.input<typeof ledgerAccountInputSchema>;

export const ledgerAccountUpdateSchema = z.object({
  code: accountCodeSchema.optional(),
  name: z
    .string()
    .trim()
    .min(2, "Account name must be at least 2 characters")
    .max(100, "Account name must be at most 100 characters")
    .optional(),
  description: optionalTrimmedText(400, "Description"),
  subType: z.enum(ACCOUNT_SUB_TYPES).optional(),
  cashFlowCategory: z.enum(CASH_FLOW_CATEGORIES).optional(),
  parentAccountId: optionalIdSchema,
  allowDirectPosting: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export type LedgerAccountUpdateInput = z.input<typeof ledgerAccountUpdateSchema>;

export const ledgerAccountQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(""),
  type: z.enum(["ALL", ...ACCOUNT_TYPES]).default("ALL"),
  isActive: z.enum(["ALL", "ACTIVE", "INACTIVE"]).default("ALL"),
  asOfDate: optionalDateFilterSchema,
});

export type LedgerAccountQueryInput = z.input<typeof ledgerAccountQuerySchema>;

export const journalEntryLineInputSchema = z
  .object({
    accountId: z.string().trim().min(1, "Account is required"),
    branchId: optionalIdSchema,
    customerId: optionalIdSchema,
    supplierId: optionalIdSchema,
    description: optionalTrimmedText(300, "Line description"),
    debit: moneySchema("Debit", { allowZero: true }).default(0),
    credit: moneySchema("Credit", { allowZero: true }).default(0),
  })
  .superRefine((line, ctx) => {
    if (line.debit > 0 && line.credit > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["credit"],
        message: "A line cannot have both a debit and a credit",
      });
    }
    if (line.debit === 0 && line.credit === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["debit"],
        message: "Enter a positive debit or credit amount",
      });
    }
  });

export const manualJournalEntryInputSchema = z
  .object({
    entryNumber: optionalReferenceNumberSchema,
    entryDate: z
      .string()
      .trim()
      .min(1, "Entry date is required")
      .refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid entry date"),
    branchId: optionalIdSchema,
    reference: optionalTrimmedText(64, "Reference"),
    description: z
      .string()
      .trim()
      .min(3, "Description is required (at least 3 characters)")
      .max(500, "Description must be at most 500 characters"),
    status: z.enum(["DRAFT", "POSTED"]).default("POSTED"),
    sourceType: z.enum(["MANUAL", "OPENING_BALANCE"]).default("MANUAL"),
    idempotencyKey: optionalIdempotencyKeySchema,
    lines: z
      .array(journalEntryLineInputSchema)
      .min(2, "At least two lines are required for double-entry posting")
      .max(200, "Cannot exceed 200 lines per journal entry"),
  })
  .superRefine((entry, ctx) => {
    let debitCents = 0;
    let creditCents = 0;
    for (const line of entry.lines) {
      debitCents += Math.round(line.debit * 100);
      creditCents += Math.round(line.credit * 100);
    }
    if (debitCents <= 0 || debitCents !== creditCents) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lines"],
        message: "Total debits must equal total credits and be greater than zero",
      });
    }
  });

export type ManualJournalEntryInput = z.input<typeof manualJournalEntryInputSchema>;

export const reverseJournalEntrySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Reversal reason is required (at least 3 characters)")
    .max(400, "Reversal reason must be at most 400 characters"),
  reversalDate: optionalDateInputSchema,
  idempotencyKey: optionalIdempotencyKeySchema,
});

export type ReverseJournalEntryInput = z.input<typeof reverseJournalEntrySchema>;

export const journalEntryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional().default(""),
  status: z.enum(["ALL", ...JOURNAL_ENTRY_STATUSES]).default("ALL"),
  sourceType: z.enum(["ALL", ...JOURNAL_SOURCE_TYPES]).default("ALL"),
  accountId: optionalIdSchema,
  branchId: optionalIdSchema,
  periodId: optionalIdSchema,
  dateFrom: optionalDateFilterSchema,
  dateTo: optionalDateFilterSchema,
  sortBy: z
    .enum(["entryDate", "entryNumber", "totalDebit", "createdAt"])
    .default("entryDate"),
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("desc"),
});

export type JournalEntryQueryInput = z.input<typeof journalEntryQuerySchema>;

export const generalLedgerQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  accountId: optionalIdSchema,
  branchId: optionalIdSchema,
  sourceType: z.enum(["ALL", ...JOURNAL_SOURCE_TYPES]).default("ALL"),
  search: z.string().trim().max(120).optional().default(""),
  dateFrom: optionalDateFilterSchema,
  dateTo: optionalDateFilterSchema,
});

export type GeneralLedgerQueryInput = z.input<typeof generalLedgerQuerySchema>;

export const accountingPeriodCreateSchema = z.object({
  fiscalYear: z.coerce.number().int().min(2000).max(2100),
});

export type AccountingPeriodCreateInput = z.input<typeof accountingPeriodCreateSchema>;

export const accountingPeriodActionSchema = z.object({
  action: z.enum(["CLOSE", "REOPEN", "LOCK"]),
  notes: optionalTrimmedText(400, "Notes"),
  closeYearEndToRetainedEarnings: z.boolean().optional().default(false),
});

export type AccountingPeriodActionInput = z.input<typeof accountingPeriodActionSchema>;

export const financialAccountInputSchema = z.object({
  code: accountCodeSchema,
  name: z
    .string()
    .trim()
    .min(2, "Account name is required")
    .max(100, "Account name must be at most 100 characters"),
  accountType: z.enum(FINANCIAL_ACCOUNT_TYPES),
  branchId: optionalIdSchema,
  bankName: optionalTrimmedText(100, "Bank name"),
  accountNumberLast4: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine((v) => v === null || /^\d{4}$/.test(v), "Enter the last 4 digits"),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  notes: optionalTrimmedText(400, "Notes"),
});

export type FinancialAccountInput = z.input<typeof financialAccountInputSchema>;

export const cashTransferInputSchema = z
  .object({
    transferNumber: optionalReferenceNumberSchema,
    transferDate: optionalDateInputSchema,
    branchId: optionalIdSchema,
    fromFinancialAccountId: z.string().trim().min(1, "Source account is required"),
    toFinancialAccountId: z.string().trim().min(1, "Destination account is required"),
    amount: moneySchema("Transfer amount"),
    referenceNumber: optionalReferenceNumberSchema,
    notes: optionalTrimmedText(500, "Notes"),
    idempotencyKey: optionalIdempotencyKeySchema,
  })
  .superRefine((data, ctx) => {
    if (data.fromFinancialAccountId === data.toFinancialAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toFinancialAccountId"],
        message: "Destination account must differ from source account",
      });
    }
  });

export type CashTransferInput = z.input<typeof cashTransferInputSchema>;

export const expenseInputSchema = z
  .object({
    expenseNumber: optionalReferenceNumberSchema,
    referenceNumber: optionalReferenceNumberSchema,
    expenseDate: optionalDateInputSchema,
    dueDate: optionalDateInputSchema,
    branchId: z.string().trim().min(1, "Branch is required"),
    supplierId: optionalIdSchema,
    vendorName: z
      .string()
      .trim()
      .min(2, "Vendor / payee name is required")
      .max(120, "Vendor name must be at most 120 characters"),
    expenseAccountId: z.string().trim().min(1, "Expense category account is required"),
    mode: z.enum(["DRAFT", "ACCRUE", "PAY_NOW"]).default("PAY_NOW"),
    financialAccountId: optionalIdSchema,
    paymentMethod: z.enum(PAYMENT_METHODS).optional().nullable(),
    subtotal: moneySchema("Amount"),
    taxAmount: moneySchema("Tax amount", { allowZero: true }).default(0),
    description: z
      .string()
      .trim()
      .min(3, "Expense description is required")
      .max(300, "Description must be at most 300 characters"),
    notes: optionalTrimmedText(1000, "Notes"),
    idempotencyKey: optionalIdempotencyKeySchema,
  })
  .superRefine((data, ctx) => {
    if (data.mode === "PAY_NOW" && !data.paymentMethod && !data.financialAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["paymentMethod"],
        message: "Select a payment method or cash/bank account when paying immediately",
      });
    }
  });

export type ExpenseInput = z.input<typeof expenseInputSchema>;

export const expensePaymentInputSchema = z.object({
  paymentNumber: optionalReferenceNumberSchema,
  referenceNumber: optionalReferenceNumberSchema,
  idempotencyKey: optionalIdempotencyKeySchema,
  paymentDate: optionalDateInputSchema,
  paymentMethod: z.enum(PAYMENT_METHODS),
  financialAccountId: optionalIdSchema,
  amount: moneySchema("Payment amount"),
  notes: optionalTrimmedText(500, "Notes"),
});

export type ExpensePaymentInput = z.input<typeof expensePaymentInputSchema>;

export const expenseQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional().default(""),
  status: z.enum(["ALL", "OPEN", ...EXPENSE_STATUSES]).default("ALL"),
  expenseAccountId: optionalIdSchema,
  branchId: optionalIdSchema,
  dateFrom: optionalDateFilterSchema,
  dateTo: optionalDateFilterSchema,
  sortBy: z
    .enum(["expenseDate", "expenseNumber", "totalAmount", "status", "createdAt"])
    .default("expenseDate"),
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("desc"),
});

export type ExpenseQueryInput = z.input<typeof expenseQuerySchema>;

export const financialReportQuerySchema = z.object({
  dateFrom: optionalDateFilterSchema,
  dateTo: optionalDateFilterSchema,
  asOfDate: optionalDateFilterSchema,
  branchId: optionalIdSchema,
  includeZeroBalances: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((v) => v === true || v === "true"),
});

export type FinancialReportQueryInput = z.input<typeof financialReportQuerySchema>;

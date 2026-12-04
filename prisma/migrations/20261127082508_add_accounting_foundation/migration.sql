-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');

-- CreateEnum
CREATE TYPE "AccountSubType" AS ENUM ('CASH', 'BANK', 'ACCOUNTS_RECEIVABLE', 'INVENTORY', 'OTHER_CURRENT_ASSET', 'FIXED_ASSET', 'ACCOUNTS_PAYABLE', 'GRNI_ACCRUED', 'TAX_PAYABLE', 'OTHER_CURRENT_LIABILITY', 'LONG_TERM_LIABILITY', 'OWNERS_EQUITY', 'RETAINED_EARNINGS', 'OPENING_BALANCE_EQUITY', 'OPERATING_REVENUE', 'OTHER_INCOME', 'COGS', 'OPERATING_EXPENSE', 'OTHER_EXPENSE');

-- CreateEnum
CREATE TYPE "NormalBalance" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "CashFlowCategory" AS ENUM ('CASH', 'OPERATING', 'INVESTING', 'FINANCING', 'NON_CASH');

-- CreateEnum
CREATE TYPE "AccountingPeriodStatus" AS ENUM ('OPEN', 'CLOSED', 'LOCKED');

-- CreateEnum
CREATE TYPE "JournalEntryStatus" AS ENUM ('DRAFT', 'POSTED');

-- CreateEnum
CREATE TYPE "JournalSourceType" AS ENUM ('MANUAL', 'SALES_INVOICE', 'SALES_INVOICE_VOID', 'CUSTOMER_PAYMENT', 'CUSTOMER_PAYMENT_REVERSAL', 'PURCHASE_RECEIPT', 'SUPPLIER_BILL', 'SUPPLIER_BILL_VOID', 'SUPPLIER_PAYMENT', 'SUPPLIER_PAYMENT_REVERSAL', 'STOCK_ADJUSTMENT', 'STOCK_TRANSFER', 'EXPENSE', 'EXPENSE_PAYMENT', 'EXPENSE_VOID', 'CASH_TRANSFER', 'PERIOD_CLOSING', 'OPENING_BALANCE');

-- CreateEnum
CREATE TYPE "FinancialAccountType" AS ENUM ('CASH', 'BANK', 'CARD_CLEARING', 'MOBILE_WALLET');

-- CreateEnum
CREATE TYPE "ExpenseStatus" AS ENUM ('DRAFT', 'POSTED', 'PARTIAL', 'PAID', 'VOID');

-- AlterTable
ALTER TABLE "customer_payments" ADD COLUMN     "financialAccountId" TEXT,
ADD COLUMN     "voidReason" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMP(3),
ADD COLUMN     "voidedById" TEXT;

-- AlterTable
ALTER TABLE "supplier_bill_items" ADD COLUMN     "expenseAccountId" TEXT;

-- AlterTable
ALTER TABLE "supplier_bills" ADD COLUMN     "expenseAccountId" TEXT,
ADD COLUMN     "receiveInventory" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "supplier_payments" ADD COLUMN     "financialAccountId" TEXT,
ADD COLUMN     "voidReason" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMP(3),
ADD COLUMN     "voidedById" TEXT;

-- CreateTable
CREATE TABLE "ledger_accounts" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "codeNormalized" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "AccountType" NOT NULL,
    "subType" "AccountSubType" NOT NULL,
    "normalBalance" "NormalBalance" NOT NULL,
    "cashFlowCategory" "CashFlowCategory" NOT NULL DEFAULT 'OPERATING',
    "systemCode" TEXT,
    "parentAccountId" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "allowDirectPosting" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ledger_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_periods" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fiscalYear" INTEGER NOT NULL,
    "periodNumber" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" "AccountingPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "reopenedAt" TIMESTAMP(3),
    "reopenedById" TEXT,
    "closingEntryId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounting_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "branchId" TEXT,
    "periodId" TEXT NOT NULL,
    "entryNumber" TEXT NOT NULL,
    "entryNumberNormalized" TEXT NOT NULL,
    "entryDate" TIMESTAMP(3) NOT NULL,
    "status" "JournalEntryStatus" NOT NULL DEFAULT 'POSTED',
    "sourceType" "JournalSourceType" NOT NULL DEFAULT 'MANUAL',
    "sourceId" TEXT,
    "reference" TEXT,
    "description" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "totalDebit" DECIMAL(16,2) NOT NULL,
    "totalCredit" DECIMAL(16,2) NOT NULL,
    "idempotencyKey" TEXT,
    "reversalOfId" TEXT,
    "reversalReason" TEXT,
    "postedAt" TIMESTAMP(3),
    "postedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entry_lines" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "journalEntryId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "accountId" TEXT NOT NULL,
    "branchId" TEXT,
    "customerId" TEXT,
    "supplierId" TEXT,
    "description" TEXT,
    "debit" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_entry_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_accounts" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "branchId" TEXT,
    "ledgerAccountId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "codeNormalized" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "accountType" "FinancialAccountType" NOT NULL DEFAULT 'BANK',
    "bankName" TEXT,
    "accountNumberLast4" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "financial_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_transfers" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "branchId" TEXT,
    "transferNumber" TEXT NOT NULL,
    "transferNumberNormalized" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "transferDate" TIMESTAMP(3) NOT NULL,
    "fromFinancialAccountId" TEXT NOT NULL,
    "toFinancialAccountId" TEXT NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "referenceNumber" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "expenseNumber" TEXT NOT NULL,
    "expenseNumberNormalized" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "idempotencyKey" TEXT,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3),
    "status" "ExpenseStatus" NOT NULL DEFAULT 'PAID',
    "vendorName" TEXT NOT NULL,
    "supplierId" TEXT,
    "expenseAccountId" TEXT NOT NULL,
    "financialAccountId" TEXT,
    "paymentMethod" "PaymentMethod",
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "subtotal" DECIMAL(16,2) NOT NULL,
    "taxAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(16,2) NOT NULL,
    "paidAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "balanceDue" DECIMAL(16,2) NOT NULL,
    "description" TEXT NOT NULL,
    "notes" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_payments" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "financialAccountId" TEXT NOT NULL,
    "paymentNumber" TEXT NOT NULL,
    "paymentNumberNormalized" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "referenceNumberNormalized" TEXT,
    "idempotencyKey" TEXT,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "notes" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expense_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ledger_accounts_companyId_type_isActive_idx" ON "ledger_accounts"("companyId", "type", "isActive");

-- CreateIndex
CREATE INDEX "ledger_accounts_companyId_subType_idx" ON "ledger_accounts"("companyId", "subType");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_id_companyId_key" ON "ledger_accounts"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_companyId_codeNormalized_key" ON "ledger_accounts"("companyId", "codeNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_companyId_systemCode_key" ON "ledger_accounts"("companyId", "systemCode");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_periods_closingEntryId_key" ON "accounting_periods"("closingEntryId");

-- CreateIndex
CREATE INDEX "accounting_periods_companyId_startDate_endDate_idx" ON "accounting_periods"("companyId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "accounting_periods_companyId_status_idx" ON "accounting_periods"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_periods_id_companyId_key" ON "accounting_periods"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_periods_companyId_fiscalYear_periodNumber_key" ON "accounting_periods"("companyId", "fiscalYear", "periodNumber");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_reversalOfId_key" ON "journal_entries"("reversalOfId");

-- CreateIndex
CREATE INDEX "journal_entries_companyId_entryDate_status_idx" ON "journal_entries"("companyId", "entryDate", "status");

-- CreateIndex
CREATE INDEX "journal_entries_companyId_periodId_status_idx" ON "journal_entries"("companyId", "periodId", "status");

-- CreateIndex
CREATE INDEX "journal_entries_companyId_sourceType_entryDate_idx" ON "journal_entries"("companyId", "sourceType", "entryDate");

-- CreateIndex
CREATE INDEX "journal_entries_companyId_branchId_idx" ON "journal_entries"("companyId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_id_companyId_key" ON "journal_entries"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_companyId_entryNumberNormalized_key" ON "journal_entries"("companyId", "entryNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_companyId_idempotencyKey_key" ON "journal_entries"("companyId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_companyId_sourceType_sourceId_key" ON "journal_entries"("companyId", "sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "journal_entry_lines_companyId_accountId_idx" ON "journal_entry_lines"("companyId", "accountId");

-- CreateIndex
CREATE INDEX "journal_entry_lines_companyId_branchId_idx" ON "journal_entry_lines"("companyId", "branchId");

-- CreateIndex
CREATE INDEX "journal_entry_lines_companyId_customerId_idx" ON "journal_entry_lines"("companyId", "customerId");

-- CreateIndex
CREATE INDEX "journal_entry_lines_companyId_supplierId_idx" ON "journal_entry_lines"("companyId", "supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entry_lines_journalEntryId_lineNumber_key" ON "journal_entry_lines"("journalEntryId", "lineNumber");

-- CreateIndex
CREATE INDEX "financial_accounts_companyId_accountType_isActive_idx" ON "financial_accounts"("companyId", "accountType", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "financial_accounts_id_companyId_key" ON "financial_accounts"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "financial_accounts_companyId_codeNormalized_key" ON "financial_accounts"("companyId", "codeNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "financial_accounts_companyId_ledgerAccountId_key" ON "financial_accounts"("companyId", "ledgerAccountId");

-- CreateIndex
CREATE INDEX "cash_transfers_companyId_transferDate_idx" ON "cash_transfers"("companyId", "transferDate");

-- CreateIndex
CREATE UNIQUE INDEX "cash_transfers_id_companyId_key" ON "cash_transfers"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "cash_transfers_companyId_transferNumberNormalized_key" ON "cash_transfers"("companyId", "transferNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "cash_transfers_companyId_idempotencyKey_key" ON "cash_transfers"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "expenses_companyId_status_expenseDate_idx" ON "expenses"("companyId", "status", "expenseDate");

-- CreateIndex
CREATE INDEX "expenses_companyId_expenseAccountId_expenseDate_idx" ON "expenses"("companyId", "expenseAccountId", "expenseDate");

-- CreateIndex
CREATE INDEX "expenses_companyId_branchId_idx" ON "expenses"("companyId", "branchId");

-- CreateIndex
CREATE INDEX "expenses_companyId_supplierId_idx" ON "expenses"("companyId", "supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_id_companyId_key" ON "expenses"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_companyId_expenseNumberNormalized_key" ON "expenses"("companyId", "expenseNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_companyId_idempotencyKey_key" ON "expenses"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "expense_payments_companyId_expenseId_paymentDate_idx" ON "expense_payments"("companyId", "expenseId", "paymentDate");

-- CreateIndex
CREATE UNIQUE INDEX "expense_payments_id_companyId_key" ON "expense_payments"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "expense_payments_companyId_paymentNumberNormalized_key" ON "expense_payments"("companyId", "paymentNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "expense_payments_companyId_referenceNumberNormalized_key" ON "expense_payments"("companyId", "referenceNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "expense_payments_companyId_idempotencyKey_key" ON "expense_payments"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "customer_payments_companyId_financialAccountId_idx" ON "customer_payments"("companyId", "financialAccountId");

-- CreateIndex
CREATE INDEX "supplier_payments_companyId_financialAccountId_idx" ON "supplier_payments"("companyId", "financialAccountId");

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_expenseAccountId_fkey" FOREIGN KEY ("expenseAccountId") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bill_items" ADD CONSTRAINT "supplier_bill_items_expenseAccountId_fkey" FOREIGN KEY ("expenseAccountId") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_parentAccountId_fkey" FOREIGN KEY ("parentAccountId") REFERENCES "ledger_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_reopenedById_fkey" FOREIGN KEY ("reopenedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_closingEntryId_fkey" FOREIGN KEY ("closingEntryId") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_periodId_companyId_fkey" FOREIGN KEY ("periodId", "companyId") REFERENCES "accounting_periods"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_journalEntryId_companyId_fkey" FOREIGN KEY ("journalEntryId", "companyId") REFERENCES "journal_entries"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_accountId_companyId_fkey" FOREIGN KEY ("accountId", "companyId") REFERENCES "ledger_accounts"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_accounts" ADD CONSTRAINT "financial_accounts_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_accounts" ADD CONSTRAINT "financial_accounts_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_accounts" ADD CONSTRAINT "financial_accounts_ledgerAccountId_companyId_fkey" FOREIGN KEY ("ledgerAccountId", "companyId") REFERENCES "ledger_accounts"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_accounts" ADD CONSTRAINT "financial_accounts_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_fromFinancialAccountId_companyId_fkey" FOREIGN KEY ("fromFinancialAccountId", "companyId") REFERENCES "financial_accounts"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_toFinancialAccountId_companyId_fkey" FOREIGN KEY ("toFinancialAccountId", "companyId") REFERENCES "financial_accounts"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_branchId_companyId_fkey" FOREIGN KEY ("branchId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_expenseAccountId_companyId_fkey" FOREIGN KEY ("expenseAccountId", "companyId") REFERENCES "ledger_accounts"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_expenseId_companyId_fkey" FOREIGN KEY ("expenseId", "companyId") REFERENCES "expenses"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_branchId_companyId_fkey" FOREIGN KEY ("branchId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_financialAccountId_companyId_fkey" FOREIGN KEY ("financialAccountId", "companyId") REFERENCES "financial_accounts"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Financial integrity CHECK constraints
ALTER TABLE "journal_entries"
  ADD CONSTRAINT "journal_entries_nonnegative_totals_check"
  CHECK ("totalDebit" >= 0 AND "totalCredit" >= 0);

ALTER TABLE "journal_entries"
  ADD CONSTRAINT "journal_entries_posted_balanced_check"
  CHECK ("status" <> 'POSTED' OR ("totalDebit" = "totalCredit" AND "totalDebit" > 0));

ALTER TABLE "journal_entry_lines"
  ADD CONSTRAINT "journal_entry_lines_single_side_check"
  CHECK ("debit" >= 0 AND "credit" >= 0 AND NOT ("debit" > 0 AND "credit" > 0) AND ("debit" > 0 OR "credit" > 0));

ALTER TABLE "accounting_periods"
  ADD CONSTRAINT "accounting_periods_date_range_check"
  CHECK ("startDate" <= "endDate");

ALTER TABLE "cash_transfers"
  ADD CONSTRAINT "cash_transfers_positive_amount_check"
  CHECK ("amount" > 0 AND "fromFinancialAccountId" <> "toFinancialAccountId");

ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_amounts_check"
  CHECK ("subtotal" >= 0 AND "taxAmount" >= 0 AND "totalAmount" = "subtotal" + "taxAmount" AND "paidAmount" >= 0 AND "balanceDue" >= 0);

ALTER TABLE "expense_payments"
  ADD CONSTRAINT "expense_payments_positive_amount_check"
  CHECK ("amount" > 0);

-- Database-level immutability guards for POSTED journal entries and lines
CREATE OR REPLACE FUNCTION enforce_posted_journal_entry_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."status" = 'POSTED' THEN
      RAISE EXCEPTION 'Posted journal entries are immutable and cannot be modified (entryId=%). Use a reversal entry instead.', OLD."id";
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD."status" = 'POSTED' AND EXISTS (SELECT 1 FROM "companies" WHERE "id" = OLD."companyId") THEN
      RAISE EXCEPTION 'Posted journal entries cannot be deleted (entryId=%). Use a reversal entry instead.', OLD."id";
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "journal_entries_posted_immutability_trigger"
BEFORE UPDATE OR DELETE ON "journal_entries"
FOR EACH ROW
EXECUTE FUNCTION enforce_posted_journal_entry_immutability();

CREATE OR REPLACE FUNCTION enforce_posted_journal_line_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "journal_entries" je
    JOIN "companies" c ON c."id" = je."companyId"
    WHERE je."id" = OLD."journalEntryId"
      AND je."status" = 'POSTED'
  ) THEN
    RAISE EXCEPTION 'Lines belonging to a posted journal entry are immutable (journalEntryId=%).', OLD."journalEntryId";
  END IF;

  IF TG_OP = 'UPDATE' THEN
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "journal_entry_lines_posted_immutability_trigger"
BEFORE UPDATE OR DELETE ON "journal_entry_lines"
FOR EACH ROW
EXECUTE FUNCTION enforce_posted_journal_line_immutability();


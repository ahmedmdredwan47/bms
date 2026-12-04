import type { ComponentProps } from "react";
import type { StatusBadge } from "@/components/shared/status-badge";

export function toBusinessStatus(
  raw: string
): ComponentProps<typeof StatusBadge>["status"] {
  const normalized = raw.trim().toLowerCase();
  return normalized as ComponentProps<typeof StatusBadge>["status"];
}

export const SOURCE_TYPE_LABELS: Record<string, string> = {
  MANUAL: "Manual Journal",
  SALES_INVOICE: "Sales Invoice",
  SALES_INVOICE_VOID: "Invoice Void",
  CUSTOMER_PAYMENT: "Customer Payment",
  CUSTOMER_PAYMENT_REVERSAL: "Customer Payment Reversal",
  PURCHASE_RECEIPT: "Goods Receipt (GRNI)",
  SUPPLIER_BILL: "Supplier Bill",
  SUPPLIER_BILL_VOID: "Bill Void",
  SUPPLIER_PAYMENT: "Supplier Payment",
  SUPPLIER_PAYMENT_REVERSAL: "Supplier Payment Reversal",
  STOCK_ADJUSTMENT: "Stock Adjustment",
  STOCK_TRANSFER: "Stock Transfer",
  EXPENSE: "Expense",
  EXPENSE_PAYMENT: "Expense Payment",
  EXPENSE_VOID: "Expense Void",
  CASH_TRANSFER: "Cash Transfer",
  PERIOD_CLOSING: "Period Closing",
  OPENING_BALANCE: "Opening Balance",
};

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  ASSET: "Asset",
  LIABILITY: "Liability",
  EQUITY: "Equity",
  REVENUE: "Revenue",
  EXPENSE: "Expense",
};

export function formatAccountingMoney(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatShortIsoDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return iso.slice(0, 10);
}

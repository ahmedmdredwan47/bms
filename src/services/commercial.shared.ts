import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { VerifiedMembershipRecord } from "@/lib/auth/tenant";
import { canMemberAccessBranch, TenantAuthorizationError } from "@/lib/auth/tenant";
import { parseOrThrow } from "@/services/master-data.shared";
import type { ZodType } from "zod";

export type CommercialErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "DOCUMENT_FINALIZED"
  | "INVALID_STATUS_TRANSITION"
  | "DUPLICATE_NUMBER"
  | "DUPLICATE_PAYMENT"
  | "DUPLICATE_CONVERSION"
  | "PAYMENT_EXCEEDS_BALANCE"
  | "INVOICE_VOIDED"
  | "BILL_VOIDED"
  | "HAS_PAYMENTS"
  | "OVER_RECEIPT"
  | "OVER_BILLING"
  | "CUSTOMER_NOT_FOUND"
  | "SUPPLIER_NOT_FOUND"
  | "PRODUCT_NOT_FOUND"
  | "ARCHIVED_REFERENCE"
  | "DISCOUNT_EXCEEDS_AMOUNT";

export class CommercialServiceError extends Error {
  readonly code: CommercialErrorCode;
  readonly status: 400 | 404 | 409;
  readonly issues?: Record<string, string[]>;

  constructor(
    code: CommercialErrorCode,
    message: string,
    status: 400 | 404 | 409,
    issues?: Record<string, string[]>
  ) {
    super(message);
    this.name = "CommercialServiceError";
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

export type DiscountTypeValue = "PERCENTAGE" | "FIXED";
export type PaymentMethodValue =
  "CASH" | "BANK_TRANSFER" | "CARD" | "CHECK" | "MOBILE_PAYMENT" | "OTHER";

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

export function roundQtyOrRate(dec: Prisma.Decimal): Prisma.Decimal {
  return dec.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
}

export function toMoneyNumber(
  value: Prisma.Decimal | number | string | null | undefined
): number {
  return Number(roundMoney(toDec(value)).toFixed(2));
}

export function toQtyNumber(
  value: Prisma.Decimal | number | string | null | undefined
): number {
  return Number(roundQtyOrRate(toDec(value)).toFixed(4));
}

export function normalizeDocumentNumber(value: string): string {
  return value.trim().toUpperCase();
}

export function generateDocumentNumber(
  prefix: "QUO" | "SO" | "INV" | "PAY" | "PO" | "GRN" | "BILL" | "SPAY"
): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:TZ.]/g, "")
    .slice(2, 10);
  const rand = randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function parseCommercialInput<T>(
  schema: ZodType<T>,
  input: unknown,
  fallbackMessage = "Validation failed."
): T {
  try {
    return parseOrThrow(schema, input, fallbackMessage);
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      "message" in error &&
      "issues" in error
    ) {
      throw new CommercialServiceError(
        "INVALID_INPUT",
        String((error as { message: string }).message),
        400,
        (error as { issues?: Record<string, string[]> }).issues
      );
    }
    throw error;
  }
}

export interface ComputedCommercialLineInput {
  quantity: number;
  unitAmount: number;
  discountType: DiscountTypeValue;
  discountValue: number;
  taxRate: number;
}

export interface ComputedCommercialLineResult {
  lineNumber: number;
  quantity: Prisma.Decimal;
  unitAmount: Prisma.Decimal;
  grossAmount: Prisma.Decimal;
  discountType: DiscountTypeValue;
  discountValue: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxRate: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
}

export interface ComputedCommercialDocumentResult {
  lines: ComputedCommercialLineResult[];
  discountType: DiscountTypeValue;
  discountValue: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  lineDiscountTotal: Prisma.Decimal;
  documentDiscountAmount: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
}

/**
 * Computes deterministic, arbitrary-precision line and document totals.
 * Supports both line-level and document-level discounts (percentage or fixed) plus line tax rates.
 * Ensures `totalAmount = subtotal - discountTotal + taxTotal` holds to the exact cent.
 */
export function computeCommercialDocumentTotals(params: {
  lines: ComputedCommercialLineInput[];
  discountType?: DiscountTypeValue;
  discountValue?: number;
}): ComputedCommercialDocumentResult {
  const docDiscountType = params.discountType ?? "PERCENTAGE";
  const docDiscountValueDec = roundQtyOrRate(toDec(params.discountValue ?? 0));

  if (docDiscountType === "PERCENTAGE" && docDiscountValueDec.gt(HUNDRED_DEC)) {
    throw new CommercialServiceError(
      "DISCOUNT_EXCEEDS_AMOUNT",
      "Document percentage discount cannot exceed 100%.",
      400,
      { discountValue: ["Percentage discount cannot exceed 100%."] }
    );
  }

  let subtotal = ZERO_DEC;
  let lineDiscountTotal = ZERO_DEC;

  const stagedLines = params.lines.map((line, index) => {
    const qty = roundQtyOrRate(toDec(line.quantity));
    const unitAmt = roundQtyOrRate(toDec(line.unitAmount));
    const gross = roundMoney(qty.times(unitAmt));
    const discVal = roundQtyOrRate(toDec(line.discountValue));
    const taxRate = toDec(line.taxRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    if (line.discountType === "PERCENTAGE" && discVal.gt(HUNDRED_DEC)) {
      throw new CommercialServiceError(
        "DISCOUNT_EXCEEDS_AMOUNT",
        `Line ${index + 1} percentage discount cannot exceed 100%.`,
        400,
        { [`items.${index}.discountValue`]: ["Percentage discount cannot exceed 100%."] }
      );
    }

    const lineDisc =
      line.discountType === "PERCENTAGE"
        ? roundMoney(gross.times(discVal).div(HUNDRED_DEC))
        : roundMoney(discVal);

    if (lineDisc.gt(gross)) {
      throw new CommercialServiceError(
        "DISCOUNT_EXCEEDS_AMOUNT",
        `Line ${index + 1} discount cannot exceed its gross amount.`,
        400,
        {
          [`items.${index}.discountValue`]: [
            "Line discount cannot exceed line gross amount.",
          ],
        }
      );
    }

    const netBeforeDocDisc = gross.minus(lineDisc);
    subtotal = subtotal.plus(gross);
    lineDiscountTotal = lineDiscountTotal.plus(lineDisc);

    return {
      lineNumber: index + 1,
      qty,
      unitAmt,
      gross,
      discountType: line.discountType,
      discVal,
      lineDisc,
      netBeforeDocDisc,
      taxRate,
    };
  });

  const netAfterLineDiscounts = subtotal.minus(lineDiscountTotal);
  const documentDiscountAmount =
    docDiscountType === "PERCENTAGE"
      ? roundMoney(netAfterLineDiscounts.times(docDiscountValueDec).div(HUNDRED_DEC))
      : roundMoney(docDiscountValueDec);

  if (documentDiscountAmount.gt(netAfterLineDiscounts)) {
    throw new CommercialServiceError(
      "DISCOUNT_EXCEEDS_AMOUNT",
      "Document discount cannot exceed the subtotal after line discounts.",
      400,
      {
        discountValue: [
          "Document discount cannot exceed net subtotal after line discounts.",
        ],
      }
    );
  }

  let taxTotal = ZERO_DEC;
  let remainingDocDiscount = documentDiscountAmount;
  const lastPositiveIdx = stagedLines.reduce(
    (acc, item, idx) => (item.netBeforeDocDisc.gt(0) ? idx : acc),
    -1
  );

  const lines: ComputedCommercialLineResult[] = stagedLines.map((item, idx) => {
    let allocatedDocDiscount = ZERO_DEC;
    if (
      documentDiscountAmount.gt(0) &&
      netAfterLineDiscounts.gt(0) &&
      item.netBeforeDocDisc.gt(0)
    ) {
      if (idx === lastPositiveIdx) {
        allocatedDocDiscount = remainingDocDiscount;
      } else {
        allocatedDocDiscount = roundMoney(
          documentDiscountAmount.times(item.netBeforeDocDisc).div(netAfterLineDiscounts)
        );
        if (allocatedDocDiscount.gt(remainingDocDiscount)) {
          allocatedDocDiscount = remainingDocDiscount;
        }
        remainingDocDiscount = remainingDocDiscount.minus(allocatedDocDiscount);
      }
    }

    const taxableBase = Prisma.Decimal.max(
      ZERO_DEC,
      item.netBeforeDocDisc.minus(allocatedDocDiscount)
    );
    const taxAmount = roundMoney(taxableBase.times(item.taxRate).div(HUNDRED_DEC));
    const lineTotal = item.netBeforeDocDisc.plus(taxAmount);
    taxTotal = taxTotal.plus(taxAmount);

    return {
      lineNumber: item.lineNumber,
      quantity: item.qty,
      unitAmount: item.unitAmt,
      grossAmount: item.gross,
      discountType: item.discountType,
      discountValue: item.discVal,
      discountAmount: item.lineDisc,
      taxRate: item.taxRate,
      taxAmount,
      lineTotal,
    };
  });

  const discountTotal = lineDiscountTotal.plus(documentDiscountAmount);
  const totalAmount = subtotal.minus(discountTotal).plus(taxTotal);

  return {
    lines,
    discountType: docDiscountType,
    discountValue: docDiscountValueDec,
    subtotal,
    lineDiscountTotal,
    documentDiscountAmount,
    discountTotal,
    taxTotal,
    totalAmount,
  };
}

export function formatAddressBlock(
  address:
    | {
        attention?: string | null;
        addressLine1?: string | null;
        addressLine2?: string | null;
        city?: string | null;
        state?: string | null;
        postalCode?: string | null;
        country?: string | null;
      }
    | null
    | undefined
): string | null {
  if (!address || !address.addressLine1) return null;
  const locality = [address.city, address.state, address.postalCode]
    .filter(Boolean)
    .join(", ");
  const lines = [
    address.attention ?? null,
    address.addressLine1,
    address.addressLine2 ?? null,
    locality || null,
    address.country ?? null,
  ].filter((line): line is string => Boolean(line && line.trim().length > 0));
  return lines.length > 0 ? lines.join("\n") : null;
}

export async function assertAccessibleBranchInTx(
  tx: Prisma.TransactionClient,
  companyId: string,
  branchId: string,
  membership: VerifiedMembershipRecord,
  options?: { requireWarehouse?: boolean; fieldPath?: string }
) {
  const branch = await tx.branch.findFirst({
    where: { id: branchId, companyId },
    select: {
      id: true,
      companyId: true,
      name: true,
      code: true,
      isActive: true,
      isWarehouse: true,
    },
  });

  if (!branch) {
    throw new TenantAuthorizationError(
      "BRANCH_NOT_FOUND",
      "Selected branch or warehouse does not exist in this company.",
      404
    );
  }

  if (!canMemberAccessBranch(membership, branch.id)) {
    throw new TenantAuthorizationError(
      "FORBIDDEN_BRANCH_ACCESS",
      `You do not have access to branch "${branch.name}" (${branch.code}).`,
      403
    );
  }

  if (!branch.isActive) {
    throw new CommercialServiceError(
      "INVALID_INPUT",
      `Branch "${branch.name}" (${branch.code}) is inactive.`,
      409,
      { [options?.fieldPath ?? "branchId"]: ["Selected branch is inactive."] }
    );
  }

  if (options?.requireWarehouse && !branch.isWarehouse) {
    throw new CommercialServiceError(
      "INVALID_INPUT",
      `Branch "${branch.name}" (${branch.code}) is not enabled as an inventory warehouse.`,
      400,
      {
        [options?.fieldPath ?? "branchId"]: [
          "Selected branch is not enabled for inventory storage.",
        ],
      }
    );
  }

  return branch;
}

export function getConstraintTargetText(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const meta = (error as { meta?: { target?: unknown } }).meta;
  if (Array.isArray(meta?.target)) return meta.target.join(",").toLowerCase();
  if (typeof meta?.target === "string") return meta.target.toLowerCase();
  return error instanceof Error ? error.message.toLowerCase() : "";
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (formulaSafe !== raw || /[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function escapeHtml(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isInvoiceOverdue(
  status: "ISSUED" | "PARTIAL" | "PAID" | "VOID" | "POSTED",
  dueDate: Date | null,
  balanceDue: Prisma.Decimal | number
): boolean {
  if (status === "PAID" || status === "VOID" || !dueDate) {
    return false;
  }
  const bal = toDec(balanceDue);
  if (bal.lte(0)) return false;
  return dueDate.getTime() < Date.now();
}

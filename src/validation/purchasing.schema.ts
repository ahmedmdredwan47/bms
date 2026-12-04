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
  positiveQuantitySchema,
} from "@/validation/inventory.schema";
import {
  DISCOUNT_TYPES,
  optionalDateInputSchema,
  PAYMENT_METHODS,
} from "@/validation/sales.schema";

export const PURCHASE_ORDER_STATUSES = [
  "DRAFT",
  "ORDERED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "BILLED",
  "PAID",
  "CANCELLED",
] as const;

export const SUPPLIER_BILL_STATUSES = ["POSTED", "PARTIAL", "PAID", "VOID"] as const;

export type PurchaseOrderStatusValue = (typeof PURCHASE_ORDER_STATUSES)[number];
export type SupplierBillStatusValue = (typeof SUPPLIER_BILL_STATUSES)[number];

function nonNegativeDecimalSchema(
  label: string,
  maxDecimals = 4,
  maxValue = 9_999_999_999
) {
  return z
    .union([z.number(), z.string()])
    .optional()
    .default(0)
    .transform((value, ctx) => {
      const numeric =
        typeof value === "string"
          ? value.trim() === ""
            ? 0
            : Number(value.trim())
          : value;
      if (!Number.isFinite(numeric)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} must be a finite number`,
        });
        return z.NEVER;
      }
      if (numeric < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} cannot be negative`,
        });
        return z.NEVER;
      }
      if (numeric > maxValue) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} exceeds maximum supported limit`,
        });
        return z.NEVER;
      }
      const factor = 10 ** maxDecimals;
      if (Math.abs(numeric * factor - Math.round(numeric * factor)) >= 1e-6) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} supports at most ${maxDecimals} decimal places`,
        });
        return z.NEVER;
      }
      return Math.round((numeric + Number.EPSILON) * factor) / factor;
    });
}

function positiveMoneySchema(label: string) {
  return z.union([z.number(), z.string()]).transform((value, ctx) => {
    const numeric =
      typeof value === "string"
        ? value.trim() === ""
          ? Number.NaN
          : Number(value.trim())
        : value;
    if (!Number.isFinite(numeric)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${label} must be a finite number`,
      });
      return z.NEVER;
    }
    if (numeric <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${label} must be greater than zero`,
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
        message: `${label} supports up to 2 decimal places`,
      });
      return z.NEVER;
    }
    return Math.round((numeric + Number.EPSILON) * factor) / factor;
  });
}

export const purchaseLineItemInputSchema = z
  .object({
    productId: z.string().trim().min(1, "Product is required"),
    description: optionalTrimmedText(300, "Line description"),
    quantity: positiveQuantitySchema("Order quantity"),
    unitCost: nonNegativeDecimalSchema("Unit cost", 4),
    discountType: z.enum(DISCOUNT_TYPES).default("PERCENTAGE"),
    discountValue: nonNegativeDecimalSchema("Line discount", 4),
    taxRate: nonNegativeDecimalSchema("Tax rate (%)", 2, 100),
    expenseAccountId: optionalIdSchema,
  })
  .superRefine((line, ctx) => {
    if (line.discountType === "PERCENTAGE" && line.discountValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Percentage discount cannot exceed 100%",
      });
    }
    const gross = line.quantity * line.unitCost;
    if (line.discountType === "FIXED" && line.discountValue > gross + 1e-6) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Fixed line discount cannot exceed line gross amount",
      });
    }
  });

export const purchaseOrderInputSchema = z
  .object({
    supplierId: z.string().trim().min(1, "Supplier is required"),
    branchId: z.string().trim().min(1, "Receiving warehouse is required"),
    poNumber: optionalReferenceNumberSchema,
    orderDate: optionalDateInputSchema,
    expectedDate: optionalDateInputSchema,
    discountType: z.enum(DISCOUNT_TYPES).default("PERCENTAGE"),
    discountValue: nonNegativeDecimalSchema("Document discount", 4),
    notes: optionalTrimmedText(2000, "Notes"),
    terms: optionalTrimmedText(2000, "Terms"),
    idempotencyKey: optionalIdempotencyKeySchema,
    items: z
      .array(purchaseLineItemInputSchema)
      .min(1, "Add at least one line item")
      .max(100, "Cannot exceed 100 line items per purchase order"),
  })
  .superRefine((data, ctx) => {
    if (data.discountType === "PERCENTAGE" && data.discountValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Percentage discount cannot exceed 100%",
      });
    }
  });

export type PurchaseOrderInput = z.input<typeof purchaseOrderInputSchema>;

export const purchaseOrderStatusActionSchema = z.object({
  action: z.enum(["ISSUE", "CANCEL"]),
  cancelReason: optionalTrimmedText(400, "Cancellation reason"),
});

export type PurchaseOrderStatusActionInput = z.input<
  typeof purchaseOrderStatusActionSchema
>;

export const receivePurchaseGoodsSchema = z
  .object({
    receiptNumber: optionalReferenceNumberSchema,
    receivedAt: optionalDateInputSchema,
    notes: optionalTrimmedText(1000, "Receiving notes"),
    idempotencyKey: optionalIdempotencyKeySchema,
    items: z
      .array(
        z.object({
          purchaseOrderItemId: z.string().trim().min(1, "PO item is required"),
          quantityReceived: positiveQuantitySchema("Received quantity"),
        })
      )
      .min(1, "Select at least one line item to receive"),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.items.forEach((item, index) => {
      if (seen.has(item.purchaseOrderItemId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items", index, "purchaseOrderItemId"],
          message: "Duplicate PO line in goods receipt; combine into one row",
        });
      }
      seen.add(item.purchaseOrderItemId);
    });
  });

export type ReceivePurchaseGoodsInput = z.input<typeof receivePurchaseGoodsSchema>;

export const generateSupplierBillFromPoSchema = z
  .object({
    billNumber: optionalReferenceNumberSchema,
    vendorInvoiceNumber: optionalTrimmedText(64, "Vendor invoice number"),
    billDate: optionalDateInputSchema,
    dueDate: optionalDateInputSchema,
    notes: optionalTrimmedText(2000, "Bill notes"),
    idempotencyKey: optionalIdempotencyKeySchema,
    items: z
      .array(
        z.object({
          purchaseOrderItemId: z.string().trim().min(1, "PO item is required"),
          quantity: positiveQuantitySchema("Billed quantity"),
        })
      )
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.items) return;
    const seen = new Set<string>();
    data.items.forEach((item, index) => {
      if (seen.has(item.purchaseOrderItemId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items", index, "purchaseOrderItemId"],
          message: "Duplicate PO line in bill request",
        });
      }
      seen.add(item.purchaseOrderItemId);
    });
  });

export type GenerateSupplierBillFromPoInput = z.input<
  typeof generateSupplierBillFromPoSchema
>;

export const directSupplierBillInputSchema = z
  .object({
    supplierId: z.string().trim().min(1, "Supplier is required"),
    branchId: z.string().trim().min(1, "Receiving branch / warehouse is required"),
    billNumber: optionalReferenceNumberSchema,
    vendorInvoiceNumber: optionalTrimmedText(64, "Vendor invoice number"),
    billDate: optionalDateInputSchema,
    dueDate: optionalDateInputSchema,
    expenseAccountId: optionalIdSchema,
    receiveInventory: z.boolean().optional().default(false),
    discountType: z.enum(DISCOUNT_TYPES).default("PERCENTAGE"),
    discountValue: nonNegativeDecimalSchema("Document discount", 4),
    notes: optionalTrimmedText(2000, "Bill notes"),
    idempotencyKey: optionalIdempotencyKeySchema,
    items: z
      .array(purchaseLineItemInputSchema)
      .min(1, "Add at least one bill line item")
      .max(100, "Cannot exceed 100 line items per supplier bill"),
  })
  .superRefine((data, ctx) => {
    if (data.discountType === "PERCENTAGE" && data.discountValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Percentage discount cannot exceed 100%",
      });
    }
  });

export type DirectSupplierBillInput = z.input<typeof directSupplierBillInputSchema>;

export const supplierPaymentInputSchema = z.object({
  paymentNumber: optionalReferenceNumberSchema,
  referenceNumber: optionalReferenceNumberSchema,
  idempotencyKey: optionalIdempotencyKeySchema,
  paymentDate: optionalDateInputSchema,
  paymentMethod: z.enum(PAYMENT_METHODS),
  financialAccountId: optionalIdSchema,
  amount: positiveMoneySchema("Payment amount"),
  notes: optionalTrimmedText(1000, "Payment notes"),
});

export type SupplierPaymentInput = z.input<typeof supplierPaymentInputSchema>;

const basePurchasingListFields = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(120).optional().default(""),
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("desc"),
  branchId: optionalIdSchema,
  supplierId: optionalIdSchema,
  dateFrom: optionalDateFilterSchema,
  dateTo: optionalDateFilterSchema,
};

export const purchaseOrderQuerySchema = z.object({
  ...basePurchasingListFields,
  status: z.enum(["ALL", ...PURCHASE_ORDER_STATUSES]).default("ALL"),
  sortBy: z
    .enum(["orderDate", "poNumber", "totalAmount", "status", "createdAt"])
    .default("orderDate"),
});

export type PurchaseOrderQueryInput = z.input<typeof purchaseOrderQuerySchema>;

export const purchaseReceiptQuerySchema = z.object({
  ...basePurchasingListFields,
  purchaseOrderId: optionalIdSchema,
  sortBy: z.enum(["receivedAt", "receiptNumber", "createdAt"]).default("receivedAt"),
});

export type PurchaseReceiptQueryInput = z.input<typeof purchaseReceiptQuerySchema>;

export const supplierBillQuerySchema = z.object({
  ...basePurchasingListFields,
  purchaseOrderId: optionalIdSchema,
  status: z.enum(["ALL", "OPEN", "OVERDUE", ...SUPPLIER_BILL_STATUSES]).default("ALL"),
  sortBy: z
    .enum(["billDate", "dueDate", "billNumber", "totalAmount", "balanceDue", "status"])
    .default("billDate"),
});

export type SupplierBillQueryInput = z.input<typeof supplierBillQuerySchema>;

export const supplierPaymentQuerySchema = z.object({
  ...basePurchasingListFields,
  supplierBillId: optionalIdSchema,
  paymentMethod: z.enum(["ALL", ...PAYMENT_METHODS]).default("ALL"),
  sortBy: z
    .enum(["paymentDate", "paymentNumber", "amount", "createdAt"])
    .default("paymentDate"),
});

export type SupplierPaymentQueryInput = z.input<typeof supplierPaymentQuerySchema>;

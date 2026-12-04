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

export const DISCOUNT_TYPES = ["PERCENTAGE", "FIXED"] as const;
export const PAYMENT_METHODS = [
  "CASH",
  "BANK_TRANSFER",
  "CARD",
  "CHECK",
  "MOBILE_PAYMENT",
  "OTHER",
] as const;

export const SALES_QUOTATION_STATUSES = [
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "DECLINED",
  "EXPIRED",
  "CONVERTED",
  "CANCELLED",
] as const;

export const SALES_ORDER_STATUSES = [
  "DRAFT",
  "APPROVED",
  "INVOICED",
  "CANCELLED",
] as const;

export const SALES_INVOICE_STATUSES = ["ISSUED", "PARTIAL", "PAID", "VOID"] as const;

export type DiscountTypeSchemaValue = (typeof DISCOUNT_TYPES)[number];
export type PaymentMethodSchemaValue = (typeof PAYMENT_METHODS)[number];
export type SalesQuotationStatusValue = (typeof SALES_QUOTATION_STATUSES)[number];
export type SalesOrderStatusValue = (typeof SALES_ORDER_STATUSES)[number];
export type SalesInvoiceStatusValue = (typeof SALES_INVOICE_STATUSES)[number];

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

export const optionalDateInputSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine(
    (value) => value === null || !Number.isNaN(Date.parse(value)),
    "Enter a valid date"
  );

export const salesLineItemInputSchema = z
  .object({
    productId: z.string().trim().min(1, "Product is required"),
    description: optionalTrimmedText(300, "Line description"),
    quantity: positiveQuantitySchema("Quantity"),
    unitPrice: nonNegativeDecimalSchema("Unit price", 4),
    discountType: z.enum(DISCOUNT_TYPES).default("PERCENTAGE"),
    discountValue: nonNegativeDecimalSchema("Line discount", 4),
    taxRate: nonNegativeDecimalSchema("Tax rate (%)", 2, 100),
  })
  .superRefine((line, ctx) => {
    if (line.discountType === "PERCENTAGE" && line.discountValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Percentage discount cannot exceed 100%",
      });
    }
    const gross = line.quantity * line.unitPrice;
    if (line.discountType === "FIXED" && line.discountValue > gross + 1e-6) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Fixed line discount cannot exceed line gross amount",
      });
    }
  });

const baseSalesDocumentFields = {
  customerId: z.string().trim().min(1, "Customer is required"),
  branchId: z.string().trim().min(1, "Fulfillment warehouse / branch is required"),
  discountType: z.enum(DISCOUNT_TYPES).default("PERCENTAGE"),
  discountValue: nonNegativeDecimalSchema("Document discount", 4),
  notes: optionalTrimmedText(2000, "Notes"),
  terms: optionalTrimmedText(2000, "Terms & conditions"),
  idempotencyKey: optionalIdempotencyKeySchema,
  items: z
    .array(salesLineItemInputSchema)
    .min(1, "Add at least one line item")
    .max(100, "Cannot exceed 100 line items per document"),
};

function validateDocumentDiscount<
  T extends { discountType: "PERCENTAGE" | "FIXED"; discountValue: number },
>(data: T, ctx: z.RefinementCtx) {
  if (data.discountType === "PERCENTAGE" && data.discountValue > 100) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["discountValue"],
      message: "Percentage discount cannot exceed 100%",
    });
  }
}

export const salesQuotationInputSchema = z
  .object({
    ...baseSalesDocumentFields,
    quotationNumber: optionalReferenceNumberSchema,
    quoteDate: optionalDateInputSchema,
    validUntil: optionalDateInputSchema,
  })
  .superRefine((data, ctx) => validateDocumentDiscount(data, ctx));

export type SalesQuotationInput = z.input<typeof salesQuotationInputSchema>;

export const salesQuotationTransitionSchema = z.object({
  action: z.enum(["SEND", "ACCEPT", "DECLINE", "EXPIRE", "CANCEL"]),
});

export type SalesQuotationTransitionInput = z.input<
  typeof salesQuotationTransitionSchema
>;

export const convertQuotationToOrderSchema = z.object({
  orderNumber: optionalReferenceNumberSchema,
  orderDate: optionalDateInputSchema,
  expectedDeliveryDate: optionalDateInputSchema,
  idempotencyKey: optionalIdempotencyKeySchema,
});

export type ConvertQuotationToOrderInput = z.input<typeof convertQuotationToOrderSchema>;

export const salesOrderInputSchema = z
  .object({
    ...baseSalesDocumentFields,
    orderNumber: optionalReferenceNumberSchema,
    orderDate: optionalDateInputSchema,
    expectedDeliveryDate: optionalDateInputSchema,
  })
  .superRefine((data, ctx) => validateDocumentDiscount(data, ctx));

export type SalesOrderInput = z.input<typeof salesOrderInputSchema>;

export const salesOrderActionSchema = z.object({
  action: z.enum(["APPROVE", "CANCEL"]),
  cancelReason: optionalTrimmedText(400, "Cancellation reason"),
});

export type SalesOrderActionInput = z.input<typeof salesOrderActionSchema>;

export const convertSalesOrderToInvoiceSchema = z.object({
  invoiceNumber: optionalReferenceNumberSchema,
  issueDate: optionalDateInputSchema,
  dueDate: optionalDateInputSchema,
  notes: optionalTrimmedText(2000, "Invoice notes"),
  terms: optionalTrimmedText(2000, "Invoice terms"),
  idempotencyKey: optionalIdempotencyKeySchema,
});

export type ConvertSalesOrderToInvoiceInput = z.input<
  typeof convertSalesOrderToInvoiceSchema
>;

export const directSalesInvoiceInputSchema = z
  .object({
    ...baseSalesDocumentFields,
    invoiceNumber: optionalReferenceNumberSchema,
    issueDate: optionalDateInputSchema,
    dueDate: optionalDateInputSchema,
  })
  .superRefine((data, ctx) => validateDocumentDiscount(data, ctx));

export type DirectSalesInvoiceInput = z.input<typeof directSalesInvoiceInputSchema>;

export const voidDocumentSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Void reason is required (at least 3 characters)")
    .max(400, "Void reason must be at most 400 characters"),
});

export type VoidDocumentInput = z.input<typeof voidDocumentSchema>;

export const customerPaymentInputSchema = z.object({
  paymentNumber: optionalReferenceNumberSchema,
  referenceNumber: optionalReferenceNumberSchema,
  idempotencyKey: optionalIdempotencyKeySchema,
  paymentDate: optionalDateInputSchema,
  paymentMethod: z.enum(PAYMENT_METHODS),
  financialAccountId: optionalIdSchema,
  amount: positiveMoneySchema("Payment amount"),
  notes: optionalTrimmedText(1000, "Payment notes"),
});

export type CustomerPaymentInput = z.input<typeof customerPaymentInputSchema>;

const baseListQueryFields = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(120).optional().default(""),
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("desc"),
  branchId: optionalIdSchema,
  customerId: optionalIdSchema,
  dateFrom: optionalDateFilterSchema,
  dateTo: optionalDateFilterSchema,
};

export const salesQuotationQuerySchema = z.object({
  ...baseListQueryFields,
  status: z.enum(["ALL", ...SALES_QUOTATION_STATUSES]).default("ALL"),
  sortBy: z
    .enum(["quoteDate", "quotationNumber", "totalAmount", "status", "createdAt"])
    .default("quoteDate"),
});

export type SalesQuotationQueryInput = z.input<typeof salesQuotationQuerySchema>;

export const salesOrderQuerySchema = z.object({
  ...baseListQueryFields,
  status: z.enum(["ALL", ...SALES_ORDER_STATUSES]).default("ALL"),
  sortBy: z
    .enum(["orderDate", "orderNumber", "totalAmount", "status", "createdAt"])
    .default("orderDate"),
});

export type SalesOrderQueryInput = z.input<typeof salesOrderQuerySchema>;

export const salesInvoiceQuerySchema = z.object({
  ...baseListQueryFields,
  status: z.enum(["ALL", "OPEN", "OVERDUE", ...SALES_INVOICE_STATUSES]).default("ALL"),
  sortBy: z
    .enum([
      "issueDate",
      "dueDate",
      "invoiceNumber",
      "totalAmount",
      "balanceDue",
      "status",
    ])
    .default("issueDate"),
});

export type SalesInvoiceQueryInput = z.input<typeof salesInvoiceQuerySchema>;

export const customerPaymentQuerySchema = z.object({
  ...baseListQueryFields,
  salesInvoiceId: optionalIdSchema,
  paymentMethod: z.enum(["ALL", ...PAYMENT_METHODS]).default("ALL"),
  sortBy: z
    .enum(["paymentDate", "paymentNumber", "amount", "createdAt"])
    .default("paymentDate"),
});

export type CustomerPaymentQueryInput = z.input<typeof customerPaymentQuerySchema>;

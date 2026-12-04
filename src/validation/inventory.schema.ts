import { z } from "zod";
import {
  optionalIdSchema,
  optionalTrimmedText,
  SORT_DIRECTION_VALUES,
} from "@/validation/common.schema";

export const STOCK_MOVEMENT_TYPES = [
  "OPENING_STOCK",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "TRANSFER_IN",
  "TRANSFER_OUT",
  "PURCHASE_RECEIPT",
  "SALE_OUT",
  "RETURN_IN",
] as const;

export const STOCK_ADJUSTMENT_TYPES = ["OPENING_STOCK", "INCREASE", "DECREASE"] as const;

export const STOCK_STATUS_FILTER_VALUES = [
  "ALL",
  "IN_STOCK",
  "LOW_STOCK",
  "OUT_OF_STOCK",
  "NEGATIVE",
] as const;

export const ALERT_SEVERITY_FILTER_VALUES = [
  "ALL",
  "LOW_STOCK",
  "OUT_OF_STOCK",
  "NEGATIVE",
] as const;

export type StockMovementTypeValue = (typeof STOCK_MOVEMENT_TYPES)[number];
export type StockAdjustmentTypeValue = (typeof STOCK_ADJUSTMENT_TYPES)[number];
export type StockStatusFilterValue = (typeof STOCK_STATUS_FILTER_VALUES)[number];
export type AlertSeverityFilterValue = (typeof ALERT_SEVERITY_FILTER_VALUES)[number];

function hasAtMostDecimalPlaces(value: number, maxDecimals: number): boolean {
  const factor = 10 ** maxDecimals;
  return Math.abs(value * factor - Math.round(value * factor)) < 1e-6;
}

function roundToDecimals(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function positiveQuantitySchema(label = "Quantity") {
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
    if (numeric > 9_999_999_999) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${label} exceeds maximum supported limit`,
      });
      return z.NEVER;
    }
    if (!hasAtMostDecimalPlaces(numeric, 4)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${label} supports up to 4 decimal places`,
      });
      return z.NEVER;
    }
    return roundToDecimals(numeric, 4);
  });
}

export const optionalUnitCostSchema = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined || value === null) return null;
    const numeric =
      typeof value === "string"
        ? value.trim() === ""
          ? null
          : Number(value.trim())
        : value;
    if (numeric === null) return null;
    if (!Number.isFinite(numeric)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Unit cost must be a finite number",
      });
      return z.NEVER;
    }
    if (numeric < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Unit cost cannot be negative",
      });
      return z.NEVER;
    }
    if (numeric > 9_999_999_999) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Unit cost exceeds maximum supported limit",
      });
      return z.NEVER;
    }
    if (!hasAtMostDecimalPlaces(numeric, 4)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Unit cost supports up to 4 decimal places",
      });
      return z.NEVER;
    }
    return roundToDecimals(numeric, 4);
  });

export const optionalReferenceNumberSchema = z
  .string()
  .trim()
  .max(48, "Reference number must be at most 48 characters")
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value.toUpperCase() : null))
  .refine(
    (value) => value === null || /^[A-Z0-9][A-Z0-9._/-]*$/.test(value),
    "Reference number must start with a letter or number and use only letters, numbers, dots, hyphens, underscores, or slashes"
  );

export const optionalIdempotencyKeySchema = z
  .string()
  .trim()
  .max(128, "Idempotency key must be at most 128 characters")
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine(
    (value) => value === null || value.length >= 8,
    "Idempotency key must be at least 8 characters when provided"
  );

export const optionalDateFilterSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine(
    (value) => value === null || /^\d{4}-\d{2}-\d{2}$/.test(value),
    "Date filter must use YYYY-MM-DD format"
  );

export const optionalOccurredAtSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine(
    (value) => {
      if (value === null) return true;
      const parsed = Date.parse(value);
      if (Number.isNaN(parsed)) return false;
      return parsed <= Date.now() + 5 * 60 * 1000;
    },
    { message: "Timestamp must be a valid date and cannot be in the future" }
  );

export const stockAdjustmentInputSchema = z.object({
  warehouseId: z.string().trim().min(1, "Warehouse is required"),
  productId: z.string().trim().min(1, "Product is required"),
  adjustmentType: z.enum(STOCK_ADJUSTMENT_TYPES),
  quantity: positiveQuantitySchema("Quantity"),
  unitCost: optionalUnitCostSchema,
  referenceNumber: optionalReferenceNumberSchema,
  idempotencyKey: optionalIdempotencyKeySchema,
  reason: z
    .string()
    .trim()
    .min(3, "Reason is required (at least 3 characters)")
    .max(240, "Reason must be at most 240 characters"),
  notes: optionalTrimmedText(1000, "Notes"),
  occurredAt: optionalOccurredAtSchema,
});

export type StockAdjustmentInput = z.input<typeof stockAdjustmentInputSchema>;
export type ValidatedStockAdjustmentInput = z.infer<typeof stockAdjustmentInputSchema>;

export const stockTransferItemInputSchema = z.object({
  productId: z.string().trim().min(1, "Product is required"),
  quantity: positiveQuantitySchema("Transfer quantity"),
});

export const stockTransferInputSchema = z
  .object({
    sourceWarehouseId: z.string().trim().min(1, "Source warehouse is required"),
    destinationWarehouseId: z.string().trim().min(1, "Destination warehouse is required"),
    referenceNumber: optionalReferenceNumberSchema,
    idempotencyKey: optionalIdempotencyKeySchema,
    reason: z
      .string()
      .trim()
      .min(3, "Transfer reason is required (at least 3 characters)")
      .max(240, "Transfer reason must be at most 240 characters"),
    notes: optionalTrimmedText(1000, "Notes"),
    transferredAt: optionalOccurredAtSchema,
    items: z
      .array(stockTransferItemInputSchema)
      .min(1, "Select at least one product to transfer")
      .max(50, "Cannot transfer more than 50 products in one transaction"),
  })
  .superRefine((data, ctx) => {
    if (data.sourceWarehouseId === data.destinationWarehouseId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destinationWarehouseId"],
        message: "Destination warehouse must be different from source warehouse",
      });
    }

    const seenProducts = new Set<string>();
    data.items.forEach((item, index) => {
      if (seenProducts.has(item.productId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items", index, "productId"],
          message: "Duplicate product in transfer lines; combine quantities into one row",
        });
      }
      seenProducts.add(item.productId);
    });
  });

export type StockTransferInput = z.input<typeof stockTransferInputSchema>;
export type ValidatedStockTransferInput = z.infer<typeof stockTransferInputSchema>;

export const inventorySettingsSchema = z.object({
  allowNegativeStock: z.boolean(),
});

export type InventorySettingsInput = z.input<typeof inventorySettingsSchema>;

const baseInventoryPaginationFields = {
  page: z.coerce
    .number()
    .int("Page must be a whole number")
    .min(1, "Page must be at least 1")
    .max(10000, "Page is out of bounds")
    .default(1),
  pageSize: z.coerce
    .number()
    .int("Page size must be a whole number")
    .min(1, "Page size must be at least 1")
    .max(100, "Page size cannot exceed 100")
    .default(10),
  search: z.string().trim().max(120, "Search query is too long").optional().default(""),
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("asc"),
};

export const stockListQuerySchema = z.object({
  ...baseInventoryPaginationFields,
  warehouseId: optionalIdSchema,
  categoryId: optionalIdSchema,
  stockStatus: z.enum(STOCK_STATUS_FILTER_VALUES).default("ALL"),
  sortBy: z
    .enum([
      "sku",
      "productName",
      "warehouseName",
      "quantityOnHand",
      "averageCost",
      "totalValue",
      "lastMovementAt",
    ])
    .default("productName"),
});

export type StockListQueryInput = z.input<typeof stockListQuerySchema>;

export const stockMovementQuerySchema = z.object({
  ...baseInventoryPaginationFields,
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("desc"),
  warehouseId: optionalIdSchema,
  productId: optionalIdSchema,
  movementType: z.enum(["ALL", ...STOCK_MOVEMENT_TYPES]).default("ALL"),
  dateFrom: optionalDateFilterSchema,
  dateTo: optionalDateFilterSchema,
  sortBy: z
    .enum(["occurredAt", "movementType", "quantityDelta", "totalCost", "referenceNumber"])
    .default("occurredAt"),
});

export type StockMovementQueryInput = z.input<typeof stockMovementQuerySchema>;

export const stockTransferQuerySchema = z.object({
  ...baseInventoryPaginationFields,
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("desc"),
  warehouseId: optionalIdSchema,
  sourceWarehouseId: optionalIdSchema,
  destinationWarehouseId: optionalIdSchema,
  dateFrom: optionalDateFilterSchema,
  dateTo: optionalDateFilterSchema,
  sortBy: z.enum(["transferredAt", "referenceNumber"]).default("transferredAt"),
});

export type StockTransferQueryInput = z.input<typeof stockTransferQuerySchema>;

export const lowStockAlertQuerySchema = z.object({
  ...baseInventoryPaginationFields,
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("desc"),
  warehouseId: optionalIdSchema,
  severity: z.enum(ALERT_SEVERITY_FILTER_VALUES).default("ALL"),
  sortBy: z
    .enum(["shortage", "quantityOnHand", "sku", "productName"])
    .default("shortage"),
});

export type LowStockAlertQueryInput = z.input<typeof lowStockAlertQuerySchema>;

export const stockReportQuerySchema = z.object({
  ...baseInventoryPaginationFields,
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("desc"),
  warehouseId: optionalIdSchema,
  dateFrom: optionalDateFilterSchema,
  dateTo: optionalDateFilterSchema,
  sortBy: z
    .enum([
      "sku",
      "productName",
      "inboundQty",
      "outboundQty",
      "netChange",
      "closingValue",
    ])
    .default("closingValue"),
});

export type StockReportQueryInput = z.input<typeof stockReportQuerySchema>;

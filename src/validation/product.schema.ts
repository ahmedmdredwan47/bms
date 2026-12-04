import { z } from "zod";
import {
  EDITABLE_RECORD_STATUS_VALUES,
  optionalIdSchema,
  optionalTrimmedText,
  paginationQueryFields,
} from "@/validation/common.schema";

export const PRODUCT_SORT_FIELDS = [
  "sku",
  "name",
  "purchasePrice",
  "sellingPrice",
  "taxRate",
  "status",
  "createdAt",
  "updatedAt",
] as const;

export const productListQuerySchema = z.object({
  ...paginationQueryFields,
  categoryId: optionalIdSchema,
  unitId: optionalIdSchema,
  trackInventory: z.enum(["ALL", "true", "false"]).default("ALL"),
  sortBy: z.enum(PRODUCT_SORT_FIELDS).default("createdAt"),
});

export type ProductListQueryInput = z.input<typeof productListQuerySchema>;
export type ValidatedProductListQuery = z.infer<typeof productListQuerySchema>;

export const productSkuSchema = z
  .string()
  .trim()
  .min(2, "SKU must be at least 2 characters")
  .max(40, "SKU must be at most 40 characters")
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._/-]*$/,
    "SKU may only contain letters, numbers, dots, hyphens, underscores, or slashes"
  );

export const productCategoryInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Category name must be at least 2 characters")
    .max(80, "Category name must be at most 80 characters"),
  description: optionalTrimmedText(240, "Category description"),
});

export const productUnitInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Unit name is required")
    .max(60, "Unit name must be at most 60 characters"),
  code: z
    .string()
    .trim()
    .min(1, "Unit code is required")
    .max(16, "Unit code must be at most 16 characters")
    .transform((value) => value.toUpperCase())
    .refine(
      (value) => /^[A-Z0-9][A-Z0-9._-]*$/.test(value),
      "Unit code must start with a letter or number"
    ),
});

export const productMutationSchema = z
  .object({
    sku: productSkuSchema,
    barcode: optionalTrimmedText(64, "Barcode"),
    name: z
      .string()
      .trim()
      .min(2, "Product name must be at least 2 characters")
      .max(140, "Product name must be at most 140 characters"),
    description: optionalTrimmedText(4000, "Description"),
    categoryId: optionalIdSchema,
    newCategoryName: optionalTrimmedText(80, "New category name"),
    unitId: optionalIdSchema,
    newUnitCode: z
      .string()
      .trim()
      .max(16, "Unit code must be at most 16 characters")
      .optional()
      .nullable()
      .transform((value) => (value && value.length > 0 ? value.toUpperCase() : null)),
    newUnitName: optionalTrimmedText(60, "New unit name"),
    preferredSupplierId: optionalIdSchema,
    purchasePrice: z
      .number({ error: "Purchase price is required" })
      .finite("Purchase price must be a finite number")
      .min(0, "Purchase price cannot be negative")
      .max(999_999_999.99, "Purchase price is too large")
      .transform((value) => Math.round(value * 100) / 100),
    sellingPrice: z
      .number({ error: "Selling price is required" })
      .finite("Selling price must be a finite number")
      .min(0, "Selling price cannot be negative")
      .max(999_999_999.99, "Selling price is too large")
      .transform((value) => Math.round(value * 100) / 100),
    taxRate: z
      .number({ error: "Tax rate must be a valid number" })
      .finite("Tax rate must be a finite number")
      .min(0, "Tax rate cannot be negative")
      .max(100, "Tax rate cannot exceed 100%")
      .default(0)
      .transform((value) => Math.round(value * 100) / 100),
    trackInventory: z.boolean().default(true),
    allowBackorder: z.boolean().default(false),
    reorderPoint: z
      .number({ error: "Reorder point must be a whole number" })
      .int("Reorder point must be a whole number")
      .min(0, "Reorder point cannot be negative")
      .max(1_000_000, "Reorder point is too large")
      .default(0),
    reorderQuantity: z
      .number({ error: "Reorder quantity must be a whole number" })
      .int("Reorder quantity must be a whole number")
      .min(0, "Reorder quantity cannot be negative")
      .max(1_000_000, "Reorder quantity is too large")
      .default(0),
    minStockLevel: z
      .number({ error: "Minimum stock level must be a whole number" })
      .int("Minimum stock level must be a whole number")
      .min(0, "Minimum stock level cannot be negative")
      .max(1_000_000, "Minimum stock level is too large")
      .default(0),
    maxStockLevel: z
      .number({ error: "Maximum stock level must be a whole number" })
      .int("Maximum stock level must be a whole number")
      .min(0, "Maximum stock level cannot be negative")
      .max(1_000_000, "Maximum stock level is too large")
      .nullable()
      .optional()
      .transform((value) => (value === undefined ? null : value)),
    status: z.enum(EDITABLE_RECORD_STATUS_VALUES).default("ACTIVE"),
  })
  .superRefine((data, ctx) => {
    if (!data.unitId && (!data.newUnitCode || !data.newUnitName)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["unitId"],
        message: "Select an existing unit or provide a new unit code and name",
      });
    }
    if (data.newUnitCode && !/^[A-Z0-9][A-Z0-9._-]*$/.test(data.newUnitCode)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["newUnitCode"],
        message: "Unit code must start with a letter or number",
      });
    }
    if (
      data.trackInventory &&
      data.maxStockLevel !== null &&
      data.maxStockLevel < data.minStockLevel
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxStockLevel"],
        message: "Maximum stock level cannot be lower than minimum stock level",
      });
    }
    if (
      data.trackInventory &&
      data.maxStockLevel !== null &&
      data.maxStockLevel < data.reorderPoint
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxStockLevel"],
        message: "Maximum stock level cannot be lower than reorder point",
      });
    }
  });

export type ProductMutationInput = z.input<typeof productMutationSchema>;
export type ValidatedProductMutationInput = z.infer<typeof productMutationSchema>;

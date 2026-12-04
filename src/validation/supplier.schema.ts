import { z } from "zod";
import {
  addressesArraySchema,
  EDITABLE_RECORD_STATUS_VALUES,
  optionalCodeSchema,
  optionalCurrencyOverrideSchema,
  optionalIdSchema,
  optionalTrimmedText,
  paginationQueryFields,
} from "@/validation/common.schema";
import { optionalEmailSchema, safeWebsiteUrlSchema } from "@/validation/company.schema";

export const SUPPLIER_SORT_FIELDS = [
  "name",
  "code",
  "leadTimeDays",
  "status",
  "createdAt",
  "updatedAt",
] as const;

export const supplierListQuerySchema = z.object({
  ...paginationQueryFields,
  branchId: optionalIdSchema,
  sortBy: z.enum(SUPPLIER_SORT_FIELDS).default("createdAt"),
});

export type SupplierListQueryInput = z.input<typeof supplierListQuerySchema>;
export type ValidatedSupplierListQuery = z.infer<typeof supplierListQuerySchema>;

export const supplierMutationSchema = z.object({
  code: optionalCodeSchema,
  name: z
    .string()
    .trim()
    .min(2, "Supplier name must be at least 2 characters")
    .max(120, "Supplier name must be at most 120 characters"),
  contactName: optionalTrimmedText(120, "Account representative"),
  email: optionalEmailSchema,
  phone: optionalTrimmedText(32, "Phone"),
  mobile: optionalTrimmedText(32, "Mobile"),
  website: safeWebsiteUrlSchema,
  taxId: optionalTrimmedText(40, "Tax ID"),
  paymentTerms: optionalTrimmedText(60, "Payment terms"),
  leadTimeDays: z
    .number({ error: "Lead time must be a valid number" })
    .int("Lead time must be a whole number of days")
    .min(0, "Lead time cannot be negative")
    .max(365, "Lead time cannot exceed 365 days")
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? null : value)),
  currency: optionalCurrencyOverrideSchema,
  branchId: optionalIdSchema,
  notes: optionalTrimmedText(4000, "Notes"),
  status: z.enum(EDITABLE_RECORD_STATUS_VALUES).default("ACTIVE"),
  addresses: addressesArraySchema,
});

export type SupplierMutationInput = z.input<typeof supplierMutationSchema>;
export type ValidatedSupplierMutationInput = z.infer<typeof supplierMutationSchema>;

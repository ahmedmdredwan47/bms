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

export const CUSTOMER_TYPE_VALUES = ["BUSINESS", "INDIVIDUAL"] as const;
export const CUSTOMER_SORT_FIELDS = [
  "name",
  "code",
  "type",
  "status",
  "createdAt",
  "updatedAt",
] as const;

export const customerListQuerySchema = z.object({
  ...paginationQueryFields,
  type: z.enum(["ALL", ...CUSTOMER_TYPE_VALUES]).default("ALL"),
  branchId: optionalIdSchema,
  sortBy: z.enum(CUSTOMER_SORT_FIELDS).default("createdAt"),
});

export type CustomerListQueryInput = z.input<typeof customerListQuerySchema>;
export type ValidatedCustomerListQuery = z.infer<typeof customerListQuerySchema>;

export const customerMutationSchema = z.object({
  code: optionalCodeSchema,
  type: z.enum(CUSTOMER_TYPE_VALUES).default("BUSINESS"),
  name: z
    .string()
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(120, "Customer name must be at most 120 characters"),
  contactName: optionalTrimmedText(120, "Primary contact name"),
  email: optionalEmailSchema,
  phone: optionalTrimmedText(32, "Phone"),
  mobile: optionalTrimmedText(32, "Mobile"),
  website: safeWebsiteUrlSchema,
  taxId: optionalTrimmedText(40, "Tax ID"),
  paymentTerms: optionalTrimmedText(60, "Payment terms"),
  creditLimit: z
    .number({ error: "Credit limit must be a valid number" })
    .finite("Credit limit must be a finite number")
    .min(0, "Credit limit cannot be negative")
    .max(999_999_999.99, "Credit limit is too large")
    .transform((value) => Math.round(value * 100) / 100)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? null : value)),
  currency: optionalCurrencyOverrideSchema,
  branchId: optionalIdSchema,
  notes: optionalTrimmedText(4000, "Notes"),
  status: z.enum(EDITABLE_RECORD_STATUS_VALUES).default("ACTIVE"),
  addresses: addressesArraySchema,
});

export type CustomerMutationInput = z.input<typeof customerMutationSchema>;
export type ValidatedCustomerMutationInput = z.infer<typeof customerMutationSchema>;

export const createCustomerNoteSchema = z.object({
  content: z
    .string()
    .trim()
    .min(2, "Note must be at least 2 characters")
    .max(2000, "Note must be at most 2,000 characters"),
});

export type CreateCustomerNoteInput = z.input<typeof createCustomerNoteSchema>;

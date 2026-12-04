import { z } from "zod";
import { isValidCurrencyCode } from "@/validation/company.schema";

export const RECORD_STATUS_VALUES = ["ACTIVE", "INACTIVE", "ARCHIVED"] as const;
export const EDITABLE_RECORD_STATUS_VALUES = ["ACTIVE", "INACTIVE"] as const;
export const STATUS_FILTER_VALUES = [
  "non_archived",
  "ACTIVE",
  "INACTIVE",
  "ARCHIVED",
  "ALL",
] as const;

export const ADDRESS_TYPE_VALUES = [
  "BILLING",
  "SHIPPING",
  "HEADQUARTERS",
  "WAREHOUSE",
  "OTHER",
] as const;

export const SORT_DIRECTION_VALUES = ["asc", "desc"] as const;

export type RecordStatusValue = (typeof RECORD_STATUS_VALUES)[number];
export type StatusFilterValue = (typeof STATUS_FILTER_VALUES)[number];
export type AddressTypeValue = (typeof ADDRESS_TYPE_VALUES)[number];
export type SortDirectionValue = (typeof SORT_DIRECTION_VALUES)[number];

export function optionalTrimmedText(maxLength: number, label: string) {
  return z
    .string()
    .trim()
    .max(maxLength, `${label} must be at most ${maxLength} characters`)
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null));
}

export const optionalCodeSchema = z
  .string()
  .trim()
  .max(32, "Code must be at most 32 characters")
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value.toUpperCase() : null))
  .refine(
    (value) => value === null || /^[A-Z0-9][A-Z0-9._-]{1,31}$/.test(value),
    "Code must be 2-32 characters using letters, numbers, dots, hyphens, or underscores"
  );

export const optionalCurrencyOverrideSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value.toUpperCase() : null))
  .refine(
    (value) => value === null || isValidCurrencyCode(value),
    "Enter a valid 3-letter ISO currency code"
  );

export const optionalIdSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value : null));

export const addressInputSchema = z.object({
  id: z.string().trim().optional(),
  type: z.enum(ADDRESS_TYPE_VALUES).default("BILLING"),
  label: optionalTrimmedText(60, "Address label"),
  attention: optionalTrimmedText(100, "Attention / Recipient"),
  phone: optionalTrimmedText(32, "Address phone"),
  addressLine1: z
    .string()
    .trim()
    .min(2, "Street address is required")
    .max(160, "Address line 1 must be at most 160 characters"),
  addressLine2: optionalTrimmedText(160, "Address line 2"),
  city: z
    .string()
    .trim()
    .min(1, "City is required")
    .max(80, "City must be at most 80 characters"),
  state: optionalTrimmedText(80, "State / Province"),
  postalCode: optionalTrimmedText(24, "Postal code"),
  country: z
    .string()
    .trim()
    .min(2, "Country is required")
    .max(80, "Country must be at most 80 characters"),
  isDefault: z.boolean().default(false),
});

export type AddressInput = z.input<typeof addressInputSchema>;
export type ValidatedAddressInput = z.infer<typeof addressInputSchema>;

export const addressesArraySchema = z
  .array(addressInputSchema)
  .max(20, "A maximum of 20 addresses can be stored per record")
  .default([])
  .transform((items) => {
    if (items.length === 0) return items;
    const defaultIndex = items.findIndex((item) => item.isDefault);
    const resolvedIndex = defaultIndex >= 0 ? defaultIndex : 0;
    return items.map((item, idx) => ({
      ...item,
      isDefault: idx === resolvedIndex,
    }));
  });

export const paginationQueryFields = {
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
  status: z.enum(STATUS_FILTER_VALUES).default("non_archived"),
  sortDir: z.enum(SORT_DIRECTION_VALUES).default("desc"),
};

export const archiveToggleSchema = z.object({
  archived: z.boolean().default(true),
});

export type ArchiveToggleInput = z.input<typeof archiveToggleSchema>;

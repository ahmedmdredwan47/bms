import { z } from "zod";
import { COMPANY_ROLES } from "@/lib/rbac";

export const SUPPORTED_CURRENCIES = [
  { code: "USD", label: "USD — US Dollar ($)" },
  { code: "EUR", label: "EUR — Euro (€)" },
  { code: "GBP", label: "GBP — British Pound (£)" },
  { code: "CAD", label: "CAD — Canadian Dollar (C$)" },
  { code: "AUD", label: "AUD — Australian Dollar (A$)" },
  { code: "SGD", label: "SGD — Singapore Dollar (S$)" },
  { code: "BDT", label: "BDT — Bangladeshi Taka (৳)" },
  { code: "INR", label: "INR — Indian Rupee (₹)" },
  { code: "JPY", label: "JPY — Japanese Yen (¥)" },
  { code: "AED", label: "AED — UAE Dirham" },
] as const;

export const COMMON_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Dubai",
  "Asia/Dhaka",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
] as const;

export const companyRoleSchema = z.enum(COMPANY_ROLES);

const VALID_ISO_CURRENCIES: ReadonlySet<string> | null =
  typeof Intl.supportedValuesOf === "function"
    ? new Set(Intl.supportedValuesOf("currency"))
    : null;

export function isValidCurrencyCode(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) {
    return false;
  }
  if (VALID_ISO_CURRENCIES) {
    return VALID_ISO_CURRENCIES.has(code);
  }
  try {
    new Intl.NumberFormat("en-US", { style: "currency", currency: code });
    return true;
  } catch {
    return false;
  }
}

export function isValidIanaTimezone(timezone: string): boolean {
  if (!timezone || timezone.length > 64) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function isSafeImageUrl(value: string): boolean {
  if (value.startsWith("/")) {
    return !value.startsWith("//") && !value.includes("..") && value.length <= 512;
  }
  if (value.startsWith("data:")) {
    return (
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value) &&
      value.length <= 200_000
    );
  }
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      value.length <= 2048
    );
  } catch {
    return false;
  }
}

function optionalTrimmedString(maxLength: number, label: string) {
  return z
    .string()
    .trim()
    .max(maxLength, `${label} must be at most ${maxLength} characters`)
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null));
}

export const safeImageUrlSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || isSafeImageUrl(value), {
    message:
      "Logo or avatar must be an https://, http://, relative /path, or PNG/JPEG/WEBP/GIF data URL",
  });

export const safeWebsiteUrlSchema = z
  .string()
  .trim()
  .max(512, "Website URL is too long")
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => {
    if (value === null) return true;
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  }, "Website must start with http:// or https://");

export const optionalEmailSchema = z
  .string()
  .trim()
  .max(254, "Email address is too long")
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value.toLowerCase() : null))
  .refine((value) => value === null || z.email().safeParse(value).success, {
    message: "Enter a valid email address",
  });

export const currencySchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(isValidCurrencyCode, "Enter a valid 3-letter ISO currency code (e.g. USD)");

export const timezoneSchema = z
  .string()
  .trim()
  .refine(isValidIanaTimezone, "Select or enter a valid IANA timezone (e.g. UTC)");

export const companySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Workspace slug must be at least 2 characters")
  .max(64, "Workspace slug must be at most 64 characters")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug can only contain lowercase letters, numbers, and hyphens"
  );

export const branchCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => /^[A-Z0-9][A-Z0-9_-]{1,19}$/.test(value),
    "Branch code must be 2-20 characters using letters, numbers, hyphens, or underscores"
  );

export const companyProfileFieldsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters")
    .max(80, "Company name must be at most 80 characters"),
  legalName: optionalTrimmedString(120, "Legal name"),
  industry: optionalTrimmedString(60, "Industry"),
  logoUrl: safeImageUrlSchema,
  email: optionalEmailSchema,
  phone: optionalTrimmedString(32, "Phone"),
  website: safeWebsiteUrlSchema,
  taxId: optionalTrimmedString(40, "Tax ID"),
  addressLine1: optionalTrimmedString(120, "Address line 1"),
  addressLine2: optionalTrimmedString(120, "Address line 2"),
  city: optionalTrimmedString(80, "City"),
  state: optionalTrimmedString(80, "State / Province"),
  postalCode: optionalTrimmedString(24, "Postal code"),
  country: optionalTrimmedString(80, "Country"),
  currency: currencySchema.default("USD"),
  timezone: timezoneSchema.default("UTC"),
  fiscalYearStartMonth: z.coerce
    .number()
    .int("Fiscal start month must be a whole number")
    .min(1, "Month must be between 1 and 12")
    .max(12, "Month must be between 1 and 12")
    .default(1),
  allowNegativeStock: z.boolean().optional(),
});

export const createCompanySchema = companyProfileFieldsSchema.extend({
  slug: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value.toLowerCase() : undefined))
    .refine(
      (value) => value === undefined || companySlugSchema.safeParse(value).success,
      {
        message: "Slug can only contain lowercase letters, numbers, and hyphens",
      }
    ),
  branchName: z
    .string()
    .trim()
    .min(2, "Primary branch name must be at least 2 characters")
    .max(80, "Primary branch name is too long")
    .default("Headquarters"),
  branchCode: branchCodeSchema.default("HQ"),
});

export type CreateCompanyInput = z.input<typeof createCompanySchema>;
export type ValidatedCreateCompanyInput = z.infer<typeof createCompanySchema>;

export const updateCompanyProfileSchema = companyProfileFieldsSchema;
export type UpdateCompanyProfileInput = z.input<typeof updateCompanyProfileSchema>;
export type ValidatedUpdateCompanyProfileInput = z.infer<
  typeof updateCompanyProfileSchema
>;

export const createBranchSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Branch name must be at least 2 characters")
    .max(80, "Branch name must be at most 80 characters"),
  code: branchCodeSchema,
  email: optionalEmailSchema,
  phone: optionalTrimmedString(32, "Phone"),
  addressLine1: optionalTrimmedString(120, "Address line 1"),
  addressLine2: optionalTrimmedString(120, "Address line 2"),
  city: optionalTrimmedString(80, "City"),
  state: optionalTrimmedString(80, "State / Province"),
  postalCode: optionalTrimmedString(24, "Postal code"),
  country: optionalTrimmedString(80, "Country"),
  timezone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null))
    .refine((value) => value === null || isValidIanaTimezone(value), {
      message: "Select or enter a valid IANA timezone",
    }),
  isHeadquarters: z.boolean().default(false),
  isWarehouse: z.boolean().default(true),
});

export type CreateBranchInput = z.input<typeof createBranchSchema>;
export type ValidatedCreateBranchInput = z.infer<typeof createBranchSchema>;

export const updateBranchSchema = createBranchSchema.extend({
  isActive: z.boolean().default(true),
});

export type UpdateBranchInput = z.input<typeof updateBranchSchema>;
export type ValidatedUpdateBranchInput = z.infer<typeof updateBranchSchema>;

export const inviteMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .max(254, "Email address is too long")
    .transform((value) => value.toLowerCase()),
  role: companyRoleSchema.default("STAFF"),
  defaultBranchId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null)),
  allBranches: z.boolean().default(true),
});

export type InviteMemberInput = z.input<typeof inviteMemberSchema>;
export type ValidatedInviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const updateMembershipSchema = z.object({
  role: companyRoleSchema.optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  jobTitle: optionalTrimmedString(80, "Job title"),
  defaultBranchId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => (value === undefined ? undefined : value || null)),
  allBranches: z.boolean().optional(),
  branchIds: z.array(z.string().trim().min(1)).optional(),
});

export type UpdateMembershipInput = z.input<typeof updateMembershipSchema>;
export type ValidatedUpdateMembershipInput = z.infer<typeof updateMembershipSchema>;

export const switchCompanySchema = z.object({
  companyId: z.string().trim().min(1, "Company ID is required"),
});

export const switchBranchSchema = z.object({
  branchId: z.string().trim().min(1, "Branch ID is required"),
});

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(10, "Invitation token is required").max(256).optional(),
  invitationId: z.string().trim().min(1).optional(),
});

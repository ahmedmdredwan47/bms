import { z } from "zod";
import { safeImageUrlSchema, timezoneSchema } from "@/validation/company.schema";

export const userRoleSchema = z.enum(["ADMIN", "MANAGER", "STAFF"]);

export type UserRoleInput = z.infer<typeof userRoleSchema>;

export const normalizedEmailSchema = z
  .string()
  .trim()
  .email("Enter a valid email address")
  .max(254, "Email address is too long")
  .transform((value) => value.toLowerCase());

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/\d/, "Password must contain at least one number");

const displayNameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(80, "Name must be at most 80 characters");

export const signInSchema = z.object({
  email: normalizedEmailSchema,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
});

export type SignInInput = z.infer<typeof signInSchema>;

export const registerUserSchema = z.object({
  name: displayNameSchema,
  email: normalizedEmailSchema,
  password: strongPasswordSchema,
  role: userRoleSchema.default("STAFF"),
});

export type RegisterUserInput = z.infer<typeof registerUserSchema>;

export const signUpSchema = z.object({
  name: displayNameSchema,
  email: normalizedEmailSchema,
  password: strongPasswordSchema,
  inviteToken: z
    .string()
    .trim()
    .max(256, "Invalid invitation token")
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});

export type SignUpInput = z.input<typeof signUpSchema>;
export type ValidatedSignUpInput = z.infer<typeof signUpSchema>;

export const updateProfileSchema = z.object({
  name: displayNameSchema,
  phone: z
    .string()
    .trim()
    .max(32, "Phone number is too long")
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null)),
  jobTitle: z
    .string()
    .trim()
    .max(80, "Job title must be at most 80 characters")
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null)),
  timezone: timezoneSchema.default("UTC"),
  image: safeImageUrlSchema,
});

export type UpdateProfileInput = z.input<typeof updateProfileSchema>;
export type ValidatedUpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required")
      .max(128, "Password must be at most 128 characters"),
    newPassword: strongPasswordSchema,
    confirmNewPassword: z.string().min(1, "Please confirm your new password"),
    revokeOtherSessions: z.boolean().default(true),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ["confirmNewPassword"],
    message: "New passwords do not match",
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ["newPassword"],
    message: "New password must differ from your current password",
  });

export type ChangePasswordInput = z.input<typeof changePasswordSchema>;
export type ValidatedChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const DEFAULT_ADMIN_NAME = "System Administrator";

export const bootstrapAdminSchema = registerUserSchema
  .pick({
    email: true,
    password: true,
  })
  .extend({
    name: registerUserSchema.shape.name.default(DEFAULT_ADMIN_NAME),
  });

export type BootstrapAdminInput = z.input<typeof bootstrapAdminSchema>;
export type ValidatedBootstrapAdminInput = z.infer<typeof bootstrapAdminSchema>;

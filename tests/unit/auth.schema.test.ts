import { describe, expect, it } from "vitest";
import {
  bootstrapAdminSchema,
  changePasswordSchema,
  DEFAULT_ADMIN_NAME,
  registerUserSchema,
  signInSchema,
  signUpSchema,
  updateProfileSchema,
} from "@/validation/auth.schema";

describe("signInSchema", () => {
  it("normalizes and trims valid email credentials", () => {
    const result = signInSchema.parse({
      email: "  Admin@Example.COM ",
      password: "Password123",
    });

    expect(result).toEqual({
      email: "admin@example.com",
      password: "Password123",
    });
  });

  it("rejects invalid emails and short passwords", () => {
    const result = signInSchema.safeParse({
      email: "not-an-email",
      password: "123",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = result.error.flatten().fieldErrors;
      expect(errors.email).toBeDefined();
      expect(errors.password).toBeDefined();
    }
  });
});

describe("signUpSchema, updateProfileSchema, and changePasswordSchema", () => {
  it("normalizes registration input and strips unsupported fields", () => {
    const parsed = signUpSchema.parse({
      name: "  Alex Mercer ",
      email: "ALEX@EXAMPLE.COM",
      password: "Password1",
    });

    expect(parsed).toEqual({
      name: "Alex Mercer",
      email: "alex@example.com",
      password: "Password1",
      inviteToken: undefined,
    });
  });

  it("validates profile timezone and safe avatar URL", () => {
    const valid = updateProfileSchema.safeParse({
      name: "Alex Mercer",
      timezone: "America/New_York",
      image: "https://cdn.example.com/avatar.png",
    });
    expect(valid.success).toBe(true);

    const unsafeAvatar = updateProfileSchema.safeParse({
      name: "Alex Mercer",
      timezone: "UTC",
      image: "javascript:alert(1)",
    });
    expect(unsafeAvatar.success).toBe(false);
  });

  it("requires password confirmation match and distinct new password", () => {
    const samePassword = changePasswordSchema.safeParse({
      currentPassword: "OldPassword1",
      newPassword: "OldPassword1",
      confirmNewPassword: "OldPassword1",
    });
    expect(samePassword.success).toBe(false);

    const valid = changePasswordSchema.safeParse({
      currentPassword: "OldPassword1",
      newPassword: "NewPassword2",
      confirmNewPassword: "NewPassword2",
    });
    expect(valid.success).toBe(true);
  });
});

describe("registerUserSchema", () => {
  it("defaults role to STAFF and enforces password complexity", () => {
    const valid = registerUserSchema.parse({
      name: "  Jane Doe ",
      email: "JANE@COMPANY.COM",
      password: "Password1",
    });

    expect(valid.role).toBe("STAFF");
    expect(valid.name).toBe("Jane Doe");
    expect(valid.email).toBe("jane@company.com");

    const weakPassword = registerUserSchema.safeParse({
      name: "Jane Doe",
      email: "jane@company.com",
      password: "passwordonly",
    });
    expect(weakPassword.success).toBe(false);
  });
});

describe("bootstrapAdminSchema", () => {
  it("normalizes email and defaults display name when omitted", () => {
    const parsed = bootstrapAdminSchema.parse({
      email: "  Owner@Company.COM ",
      password: "StrongPassword1",
    });

    expect(parsed).toEqual({
      name: DEFAULT_ADMIN_NAME,
      email: "owner@company.com",
      password: "StrongPassword1",
    });
  });

  it("rejects invalid emails, weak passwords, and short names", () => {
    const result = bootstrapAdminSchema.safeParse({
      name: "A",
      email: "invalid-email",
      password: "onlyletters",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = result.error.flatten().fieldErrors;
      expect(errors.name).toBeDefined();
      expect(errors.email).toBeDefined();
      expect(errors.password).toBeDefined();
    }
  });
});

describe("signUpSchema, updateProfileSchema, and changePasswordSchema", () => {
  it("normalizes registration input and strips unsupported fields", () => {
    const parsed = signUpSchema.parse({
      name: "  Alex Mercer ",
      email: "ALEX@EXAMPLE.COM",
      password: "Password1",
    });

    expect(parsed).toEqual({
      name: "Alex Mercer",
      email: "alex@example.com",
      password: "Password1",
      inviteToken: undefined,
    });
  });

  it("validates profile timezone and safe avatar URL", () => {
    const valid = updateProfileSchema.safeParse({
      name: "Alex Mercer",
      timezone: "America/New_York",
      image: "https://cdn.example.com/avatar.png",
    });
    expect(valid.success).toBe(true);

    const unsafeAvatar = updateProfileSchema.safeParse({
      name: "Alex Mercer",
      timezone: "UTC",
      image: "javascript:alert(1)",
    });
    expect(unsafeAvatar.success).toBe(false);
  });

  it("requires password confirmation match and distinct new password", () => {
    const samePassword = changePasswordSchema.safeParse({
      currentPassword: "OldPassword1",
      newPassword: "OldPassword1",
      confirmNewPassword: "OldPassword1",
    });
    expect(samePassword.success).toBe(false);

    const valid = changePasswordSchema.safeParse({
      currentPassword: "OldPassword1",
      newPassword: "NewPassword2",
      confirmNewPassword: "NewPassword2",
    });
    expect(valid.success).toBe(true);
  });
});

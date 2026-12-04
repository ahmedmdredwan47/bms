import { describe, expect, it } from "vitest";
import {
  EnvValidationError,
  parsePublicEnv,
  parseServerEnv,
} from "@/validation/env.schema";

describe("parseServerEnv", () => {
  it("applies secure defaults when optional variables are omitted", () => {
    const parsed = parseServerEnv({});

    expect(parsed.NODE_ENV).toBe("development");
    expect(parsed.DATABASE_URL).toBeUndefined();
    expect(parsed.BETTER_AUTH_SECRET).toBeUndefined();
    expect(parsed.AUTH_ALLOW_SIGNUP).toBe(false);
    expect(parsed.DB_POOL_MAX).toBe(10);
    expect(parsed.DB_HEALTHCHECK_TIMEOUT_MS).toBe(2000);
  });

  it("treats empty strings as undefined for optional fields", () => {
    const parsed = parseServerEnv({
      DATABASE_URL: "   ",
      BETTER_AUTH_SECRET: "",
      BETTER_AUTH_URL: "",
    });

    expect(parsed.DATABASE_URL).toBeUndefined();
    expect(parsed.BETTER_AUTH_SECRET).toBeUndefined();
    expect(parsed.BETTER_AUTH_URL).toBeUndefined();
  });

  it("accepts a valid PostgreSQL connection string and secret", () => {
    const parsed = parseServerEnv({
      NODE_ENV: "production",
      DATABASE_URL:
        "postgresql://app_user:secret@db.internal:5432/core_bms?schema=public",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "https://bms.example.com",
      AUTH_ALLOW_SIGNUP: "false",
      DB_POOL_MAX: "20",
      DB_HEALTHCHECK_TIMEOUT_MS: "1500",
    });

    expect(parsed.NODE_ENV).toBe("production");
    expect(parsed.DB_POOL_MAX).toBe(20);
    expect(parsed.DB_HEALTHCHECK_TIMEOUT_MS).toBe(1500);
    expect(parsed.AUTH_ALLOW_SIGNUP).toBe(false);
  });

  it("rejects non-PostgreSQL database URLs", () => {
    expect(() =>
      parseServerEnv({
        DATABASE_URL: "mysql://user:pass@localhost:3306/bms",
      })
    ).toThrow(EnvValidationError);
  });

  it("rejects short BETTER_AUTH_SECRET values", () => {
    expect(() =>
      parseServerEnv({
        BETTER_AUTH_SECRET: "too-short",
      })
    ).toThrow(EnvValidationError);
  });
});

describe("parsePublicEnv", () => {
  it("falls back to default app name when omitted", () => {
    const parsed = parsePublicEnv({});
    expect(parsed.NEXT_PUBLIC_APP_NAME).toBe("CoreBMS");
    expect(parsed.NEXT_PUBLIC_APP_URL).toBeUndefined();
  });

  it("rejects invalid NEXT_PUBLIC_APP_URL", () => {
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_APP_URL: "not-a-url",
      })
    ).toThrow(EnvValidationError);
  });
});

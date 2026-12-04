import { z } from "zod";

const emptyToUndefined = (value: unknown) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

export const postgresUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return (
          (parsed.protocol === "postgresql:" || parsed.protocol === "postgres:") &&
          Boolean(parsed.hostname)
        );
      } catch {
        return false;
      }
    },
    {
      message: "DATABASE_URL must be a valid PostgreSQL connection URL",
    }
  );

export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.preprocess(emptyToUndefined, postgresUrlSchema.optional()),
  BETTER_AUTH_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .min(32, "BETTER_AUTH_SECRET must be at least 32 characters")
      .optional()
  ),
  BETTER_AUTH_URL: z.preprocess(
    emptyToUndefined,
    z.string().trim().url("BETTER_AUTH_URL must be a valid URL").optional()
  ),
  AUTH_ALLOW_SIGNUP: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DB_HEALTHCHECK_TIMEOUT_MS: z.coerce.number().int().min(100).max(10000).default(2000),
  RESEND_API_KEY: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1, "RESEND_API_KEY cannot be empty").optional()
  ),
  EMAIL_FROM: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(3, "EMAIL_FROM must be a valid sender address").optional()
  ),
});

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).max(80).default("CoreBMS")
  ),
  NEXT_PUBLIC_APP_URL: z.preprocess(
    emptyToUndefined,
    z.string().trim().url("NEXT_PUBLIC_APP_URL must be a valid URL").optional()
  ),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type PublicEnv = z.infer<typeof publicEnvSchema>;

export class EnvValidationError extends Error {
  readonly issues: Record<string, string[]>;

  constructor(message: string, issues: Record<string, string[]>) {
    super(message);
    this.name = "EnvValidationError";
    this.issues = issues;
  }
}

/**
 * Parses and validates server environment variables without leaking raw secret values.
 */
export function parseServerEnv(
  rawEnv: Record<string, string | undefined> = process.env
): ServerEnv {
  const result = serverEnvSchema.safeParse(rawEnv);

  if (!result.success) {
    const fieldErrors = result.error.flatten().fieldErrors;
    const summary = Object.entries(fieldErrors)
      .map(([key, messages]) => `${key}: ${(messages ?? []).join(", ")}`)
      .join("; ");

    throw new EnvValidationError(
      `Invalid server environment configuration (${summary})`,
      fieldErrors
    );
  }

  return result.data;
}

/**
 * Parses and validates public NEXT_PUBLIC_* environment variables.
 */
export function parsePublicEnv(
  rawEnv: Record<string, string | undefined> = process.env
): PublicEnv {
  const result = publicEnvSchema.safeParse(rawEnv);

  if (!result.success) {
    const fieldErrors = result.error.flatten().fieldErrors;
    const summary = Object.entries(fieldErrors)
      .map(([key, messages]) => `${key}: ${(messages ?? []).join(", ")}`)
      .join("; ");

    throw new EnvValidationError(
      `Invalid public environment configuration (${summary})`,
      fieldErrors
    );
  }

  return result.data;
}

import "server-only";

import { parseServerEnv, type ServerEnv } from "@/validation/env.schema";

export class EnvConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvConfigurationError";
  }
}

/**
 * Reads and validates server environment variables from process.env on demand.
 * Reading dynamically avoids failing Next.js build-time static analysis when
 * runtime secrets are injected only at deployment/start time.
 */
export function getServerEnv(): ServerEnv {
  return parseServerEnv(process.env);
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getServerEnv().DATABASE_URL);
}

export function isAuthConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.DATABASE_URL && env.BETTER_AUTH_SECRET);
}

export function requireDatabaseUrl(): string {
  const { DATABASE_URL } = getServerEnv();
  if (!DATABASE_URL) {
    throw new EnvConfigurationError(
      "DATABASE_URL is not configured. Copy .env.example to .env and provide a PostgreSQL connection URL."
    );
  }
  return DATABASE_URL;
}

export function requireAuthSecret(): string {
  const { BETTER_AUTH_SECRET } = getServerEnv();
  if (!BETTER_AUTH_SECRET) {
    throw new EnvConfigurationError(
      "BETTER_AUTH_SECRET is not configured. Generate a 32+ character secret in .env."
    );
  }
  return BETTER_AUTH_SECRET;
}

export function getAuthBaseUrl(): string {
  const env = getServerEnv();
  if (env.BETTER_AUTH_URL) {
    return env.BETTER_AUTH_URL;
  }
  if (env.NODE_ENV === "production") {
    const platformOrigin =
      normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
      normalizeOrigin(process.env.VERCEL_URL) ??
      normalizeOrigin(process.env.RENDER_EXTERNAL_URL);
    if (platformOrigin) {
      return platformOrigin;
    }
    throw new EnvConfigurationError(
      "BETTER_AUTH_URL must be configured in production environments."
    );
  }
  return "http://localhost:3000";
}

function normalizeOrigin(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.startsWith("http://") || trimmed.startsWith("https://")
    ? trimmed
    : `https://${trimmed}`;
}

import "server-only";

import { getPrismaClient } from "@/db/prisma";
import { getServerEnv, isDatabaseConfigured } from "@/lib/env";

export type DatabaseStatus = "up" | "down" | "unconfigured";

export interface DatabaseHealthResult {
  status: DatabaseStatus;
  latencyMs: number | null;
  message: string;
}

export interface DatabaseHealthDependencies {
  isConfigured: () => boolean;
  ping: () => Promise<unknown>;
  timeoutMs: number;
}

function defaultPing(): Promise<unknown> {
  const prisma = getPrismaClient();
  return prisma.$queryRaw`SELECT 1`;
}

/**
 * Verifies PostgreSQL connectivity using a lightweight `SELECT 1` probe
 * with a bounded timeout. Never exposes connection strings or internal errors.
 */
export async function checkDatabaseConnection(
  deps?: Partial<DatabaseHealthDependencies>
): Promise<DatabaseHealthResult> {
  const env = getServerEnv();
  const isConfigured = deps?.isConfigured ?? isDatabaseConfigured;
  const ping = deps?.ping ?? defaultPing;
  const timeoutMs = deps?.timeoutMs ?? env.DB_HEALTHCHECK_TIMEOUT_MS;

  if (!isConfigured()) {
    return {
      status: "unconfigured",
      latencyMs: null,
      message: "DATABASE_URL is not configured",
    };
  }

  const startedAt = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      ping(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Database health check timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);

    return {
      status: "up",
      latencyMs: Math.round(performance.now() - startedAt),
      message: "PostgreSQL connection healthy",
    };
  } catch (error) {
    console.error("[db/health] PostgreSQL connectivity check failed:", {
      reason: error instanceof Error ? error.message : "Unknown database error",
    });

    return {
      status: "down",
      latencyMs: Math.round(performance.now() - startedAt),
      message: "Database connection failed",
    };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

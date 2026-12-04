import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getServerEnv, requireDatabaseUrl } from "@/lib/env";

interface GlobalPrismaState {
  prismaPool?: Pool;
  prismaClient?: PrismaClient;
}

const globalForPrisma = globalThis as unknown as GlobalPrismaState;

const DEFAULT_POOL_CONNECTION_TIMEOUT_MS = 10_000;

/**
 * Returns the singleton Prisma Client configured with the pg driver adapter.
 * Cached on globalThis to prevent pool exhaustion during HMR and ensure
 * disconnectPrisma() cleans up the pool across all environments.
 */
export function getPrismaClient(): PrismaClient {
  if (globalForPrisma.prismaClient) {
    return globalForPrisma.prismaClient;
  }

  const env = getServerEnv();
  const connectionString = requireDatabaseUrl();

  let pool = globalForPrisma.prismaPool;
  if (!pool) {
    pool = new Pool({
      connectionString,
      max: env.DB_POOL_MAX,
      connectionTimeoutMillis: Math.max(
        env.DB_HEALTHCHECK_TIMEOUT_MS,
        DEFAULT_POOL_CONNECTION_TIMEOUT_MS
      ),
      idleTimeoutMillis: 30_000,
    });
    pool.on("error", (error) => {
      console.error("[db/prisma] Unexpected idle PostgreSQL pool error:", {
        reason: error.message,
      });
    });
  }

  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({
    adapter,
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

  globalForPrisma.prismaPool = pool;
  globalForPrisma.prismaClient = client;

  return client;
}

export async function disconnectPrisma(): Promise<void> {
  if (globalForPrisma.prismaClient) {
    await globalForPrisma.prismaClient.$disconnect();
    globalForPrisma.prismaClient = undefined;
  }
  if (globalForPrisma.prismaPool) {
    await globalForPrisma.prismaPool.end();
    globalForPrisma.prismaPool = undefined;
  }
}

export type { PrismaClient };

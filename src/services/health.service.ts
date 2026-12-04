import "server-only";

import { checkDatabaseConnection, type DatabaseHealthResult } from "@/db/health";
import { isAuthConfigured } from "@/lib/env";

export interface SystemHealthReport {
  status: "ok" | "degraded";
  service: string;
  version: string;
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    application: {
      status: "up";
    };
    database: DatabaseHealthResult;
    auth: {
      configured: boolean;
    };
  };
}

export interface HealthServiceDependencies {
  checkDatabase: () => Promise<DatabaseHealthResult>;
  isAuthConfigured: () => boolean;
  now: () => Date;
  uptimeSeconds: () => number;
  version: string;
}

const defaultDependencies: HealthServiceDependencies = {
  checkDatabase: () => checkDatabaseConnection(),
  isAuthConfigured,
  now: () => new Date(),
  uptimeSeconds: () => Math.floor(process.uptime()),
  version: process.env.npm_package_version ?? "0.1.0",
};

/**
 * Evaluates system readiness across application, PostgreSQL connectivity, and auth config.
 */
export async function getSystemHealth(
  overrides?: Partial<HealthServiceDependencies>
): Promise<SystemHealthReport> {
  const deps: HealthServiceDependencies = {
    ...defaultDependencies,
    ...overrides,
  };

  const [database, authConfigured] = await Promise.all([
    deps.checkDatabase(),
    Promise.resolve(deps.isAuthConfigured()),
  ]);

  const status = database.status === "up" ? "ok" : "degraded";

  return {
    status,
    service: "core-bms",
    version: deps.version,
    timestamp: deps.now().toISOString(),
    uptimeSeconds: deps.uptimeSeconds(),
    checks: {
      application: {
        status: "up",
      },
      database,
      auth: {
        configured: authConfigured,
      },
    },
  };
}

export function getHealthHttpStatus(report: SystemHealthReport): 200 | 503 {
  return report.status === "ok" ? 200 : 503;
}

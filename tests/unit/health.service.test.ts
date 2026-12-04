import { describe, expect, it } from "vitest";
import { getHealthHttpStatus, getSystemHealth } from "@/services/health.service";

describe("getSystemHealth", () => {
  it("reports ok (200) when PostgreSQL is up", async () => {
    const report = await getSystemHealth({
      checkDatabase: async () => ({
        status: "up",
        latencyMs: 4,
        message: "PostgreSQL connection healthy",
      }),
      isAuthConfigured: () => true,
      now: () => new Date("2026-11-25T00:00:00.000Z"),
      uptimeSeconds: () => 42,
      version: "0.1.0",
    });

    expect(report).toEqual({
      status: "ok",
      service: "core-bms",
      version: "0.1.0",
      timestamp: "2026-11-25T00:00:00.000Z",
      uptimeSeconds: 42,
      checks: {
        application: { status: "up" },
        database: {
          status: "up",
          latencyMs: 4,
          message: "PostgreSQL connection healthy",
        },
        auth: { configured: true },
      },
    });
    expect(getHealthHttpStatus(report)).toBe(200);
  });

  it("reports degraded (503) when database is unconfigured or down", async () => {
    const report = await getSystemHealth({
      checkDatabase: async () => ({
        status: "unconfigured",
        latencyMs: null,
        message: "DATABASE_URL is not configured",
      }),
      isAuthConfigured: () => false,
    });

    expect(report.status).toBe("degraded");
    expect(report.checks.auth.configured).toBe(false);
    expect(getHealthHttpStatus(report)).toBe(503);
  });
});

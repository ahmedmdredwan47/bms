import { describe, expect, it, vi } from "vitest";
import * as healthService from "@/services/health.service";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  it("returns 200 with no-store header when system is healthy", async () => {
    vi.spyOn(healthService, "getSystemHealth").mockResolvedValueOnce({
      status: "ok",
      service: "core-bms",
      version: "0.1.0",
      timestamp: "2026-11-25T00:00:00.000Z",
      uptimeSeconds: 10,
      checks: {
        application: { status: "up" },
        database: {
          status: "up",
          latencyMs: 3,
          message: "PostgreSQL connection healthy",
        },
        auth: { configured: true },
      },
    });

    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(payload.status).toBe("ok");
    expect(payload.checks.database.status).toBe("up");
  });

  it("returns 503 when database check reports degraded", async () => {
    vi.spyOn(healthService, "getSystemHealth").mockResolvedValueOnce({
      status: "degraded",
      service: "core-bms",
      version: "0.1.0",
      timestamp: "2026-11-25T00:00:00.000Z",
      uptimeSeconds: 10,
      checks: {
        application: { status: "up" },
        database: {
          status: "down",
          latencyMs: 12,
          message: "Database connection failed",
        },
        auth: { configured: true },
      },
    });

    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.status).toBe("degraded");
    expect(payload.checks.database.status).toBe("down");
  });
});

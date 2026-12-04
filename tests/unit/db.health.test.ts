import { describe, expect, it, vi } from "vitest";
import { checkDatabaseConnection } from "@/db/health";

describe("checkDatabaseConnection", () => {
  it("returns unconfigured when DATABASE_URL is absent", async () => {
    const ping = vi.fn();
    const result = await checkDatabaseConnection({
      isConfigured: () => false,
      ping,
      timeoutMs: 500,
    });

    expect(result).toEqual({
      status: "unconfigured",
      latencyMs: null,
      message: "DATABASE_URL is not configured",
    });
    expect(ping).not.toHaveBeenCalled();
  });

  it("returns up with latency when ping succeeds", async () => {
    const result = await checkDatabaseConnection({
      isConfigured: () => true,
      ping: async () => [{ "?column?": 1 }],
      timeoutMs: 500,
    });

    expect(result.status).toBe("up");
    expect(result.latencyMs).toEqual(expect.any(Number));
    expect(result.message).toBe("PostgreSQL connection healthy");
  });

  it("returns sanitized down status when ping throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await checkDatabaseConnection({
      isConfigured: () => true,
      ping: async () => {
        throw new Error("ECONNREFUSED postgres://secret@localhost:5432/db");
      },
      timeoutMs: 500,
    });

    expect(result.status).toBe("down");
    expect(result.message).toBe("Database connection failed");
    expect(result.message).not.toContain("secret");
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("returns down when ping exceeds timeout", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await checkDatabaseConnection({
      isConfigured: () => true,
      ping: () => new Promise(() => {}),
      timeoutMs: 25,
    });

    expect(result.status).toBe("down");
    expect(result.message).toBe("Database connection failed");
  });
});

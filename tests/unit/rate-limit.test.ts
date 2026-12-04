import { describe, expect, it, beforeEach } from "vitest";
import {
  checkRateLimit,
  rateLimitExceededResponse,
  resetRateLimitStoreForTests,
} from "@/lib/rate-limit";

describe("rate-limit utility", () => {
  beforeEach(() => {
    resetRateLimitStoreForTests();
  });

  it("allows requests within the window and blocks once exceeded", () => {
    const req = new Request("http://localhost:3000/api/auth/register", {
      headers: { "x-forwarded-for": "203.0.113.5" },
    });
    const rule = { namespace: "auth:register", max: 2, windowSeconds: 60 };

    const first = checkRateLimit(req, rule, { forceInTest: true });
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);

    const second = checkRateLimit(req, rule, { forceInTest: true });
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);

    const third = checkRateLimit(req, rule, { forceInTest: true });
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);

    const res = rateLimitExceededResponse(third.retryAfterSeconds);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe(String(third.retryAfterSeconds));
  });
});

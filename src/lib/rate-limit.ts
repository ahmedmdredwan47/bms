import { NextResponse } from "next/server";

export interface RateLimitRule {
  /** Unique namespace for this endpoint/action (e.g. "auth:register"). */
  namespace: string;
  /** Maximum number of requests allowed per window. */
  max: number;
  /** Window duration in seconds. */
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  count: number;
  resetAtMs: number;
}

const MAX_BUCKET_ENTRIES = 10_000;

const globalForRateLimit = globalThis as unknown as {
  rateLimitStore?: Map<string, BucketEntry>;
};

function getRateLimitStore(): Map<string, BucketEntry> {
  if (!globalForRateLimit.rateLimitStore) {
    globalForRateLimit.rateLimitStore = new Map();
  }
  return globalForRateLimit.rateLimitStore;
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

/**
 * Checks and increments an in-memory sliding-window counter keyed by namespace + client key.
 * Automatically skips enforcement in `test` unless `forceInTest` is true, and bounds memory
 * to MAX_BUCKET_ENTRIES. Note: multi-replica production deployments should front with a shared
 * edge/Redis rate limiter for cross-instance enforcement.
 */
export function checkRateLimit(
  request: Request,
  rule: RateLimitRule,
  options?: { keySuffix?: string; forceInTest?: boolean }
): RateLimitResult {
  if (process.env.NODE_ENV === "test" && !options?.forceInTest) {
    return { allowed: true, remaining: rule.max, retryAfterSeconds: 0 };
  }

  const now = Date.now();
  const windowMs = rule.windowSeconds * 1000;
  const store = getRateLimitStore();

  // Opportunistic sweep when the store grows large
  if (store.size >= MAX_BUCKET_ENTRIES) {
    for (const [k, entry] of store.entries()) {
      if (entry.resetAtMs <= now) {
        store.delete(k);
      }
    }
    if (store.size >= MAX_BUCKET_ENTRIES) {
      store.clear();
    }
  }

  const clientIp = extractClientIp(request);
  const key = options?.keySuffix
    ? `${rule.namespace}:${clientIp}:${options.keySuffix}`
    : `${rule.namespace}:${clientIp}`;

  const existing = store.get(key);
  if (!existing || existing.resetAtMs <= now) {
    store.set(key, { count: 1, resetAtMs: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, rule.max - 1),
      retryAfterSeconds: 0,
    };
  }

  existing.count += 1;
  if (existing.count > rule.max) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, rule.max - existing.count),
    retryAfterSeconds: 0,
  };
}

export function rateLimitExceededResponse(retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    {
      error: "Too many requests. Please wait before trying again.",
      code: "RATE_LIMITED",
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
        "Cache-Control": "no-store",
      },
    }
  );
}

export function resetRateLimitStoreForTests(): void {
  getRateLimitStore().clear();
}

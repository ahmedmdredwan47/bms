import type { ZodType } from "zod";

export type RawSearchParams = Record<string, string | string[] | undefined>;

export function firstSearchParam(
  value: string | string[] | undefined
): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

export function normalizeSearchParams(raw: RawSearchParams): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    const first = firstSearchParam(value);
    if (first !== undefined && first.length > 0) {
      normalized[key] = first;
    }
  }
  return normalized;
}

export function safeParseSearchQuery<T>(schema: ZodType<T>, raw: RawSearchParams): T {
  const normalized = normalizeSearchParams(raw);
  const parsed = schema.safeParse(normalized);
  if (parsed.success) {
    return parsed.data;
  }
  return schema.parse({});
}

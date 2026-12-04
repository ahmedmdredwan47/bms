const CURRENCY_FORMATTERS = new Map<string, Intl.NumberFormat>();

function getCurrencyFormatter(
  currency: string,
  maximumFractionDigits: number,
  notation: "standard" | "compact"
): Intl.NumberFormat {
  const key = `${currency}:${maximumFractionDigits}:${notation}`;
  const existing = CURRENCY_FORMATTERS.get(key);
  if (existing) {
    return existing;
  }

  const formatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation,
    minimumFractionDigits: notation === "compact" ? 0 : maximumFractionDigits,
    maximumFractionDigits,
  });
  CURRENCY_FORMATTERS.set(key, formatter);
  return formatter;
}

export function formatCurrency(
  amount: number,
  options?: { currency?: string; decimals?: number }
): string {
  const currency = options?.currency ?? "USD";
  const decimals = options?.decimals ?? 0;
  return getCurrencyFormatter(currency, decimals, "standard").format(amount);
}

export function formatCompactCurrency(amount: number, currency = "USD"): string {
  return getCurrencyFormatter(currency, 1, "compact").format(amount);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatQuantity(value: number, unitCode?: string | null): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  }).format(value);
  return unitCode ? `${formatted} ${unitCode}` : formatted;
}

export function formatDateTimeUtc(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(parsed);
}

export function formatSignedPercent(value: number): string {
  const rounded = Math.abs(value).toFixed(1);
  if (value > 0) return `+${rounded}%`;
  if (value < 0) return `-${rounded}%`;
  return "0.0%";
}

/**
 * Formats an ISO date string (YYYY-MM-DD or full ISO timestamp) in UTC
 * so SSR and client hydration always produce identical output.
 */
export function formatShortDate(isoDate: string): string {
  const normalized = isoDate.length === 10 ? `${isoDate}T00:00:00Z` : isoDate;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

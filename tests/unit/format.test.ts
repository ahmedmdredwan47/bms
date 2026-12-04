import { describe, expect, it } from "vitest";
import {
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  formatShortDate,
  formatSignedPercent,
  getInitials,
} from "@/lib/format";

describe("format helpers", () => {
  it("formats currency values cleanly", () => {
    expect(formatCurrency(148420)).toBe("$148,420");
    expect(formatCurrency(1250.5, { decimals: 2 })).toBe("$1,250.50");
    expect(formatCompactCurrency(148420)).toBe("$148.4K");
    expect(formatNumber(12450)).toBe("12,450");
  });

  it("formats signed percentages", () => {
    expect(formatSignedPercent(12.4)).toBe("+12.4%");
    expect(formatSignedPercent(-2.3)).toBe("-2.3%");
    expect(formatSignedPercent(0)).toBe("0.0%");
  });

  it("formats ISO dates deterministically in UTC", () => {
    expect(formatShortDate("2026-11-25")).toBe("Nov 25, 2026");
  });

  it("extracts avatar initials", () => {
    expect(getInitials("Elena Vance")).toBe("EV");
    expect(getInitials("Admin")).toBe("AD");
    expect(getInitials("  ")).toBe("U");
  });
});

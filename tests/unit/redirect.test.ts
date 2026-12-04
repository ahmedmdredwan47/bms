import { describe, expect, it } from "vitest";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";

describe("sanitizeRedirectPath", () => {
  it("preserves safe relative in-app paths with query and hash", () => {
    expect(sanitizeRedirectPath("/orders?status=open#top")).toBe(
      "/orders?status=open#top"
    );
    expect(sanitizeRedirectPath("  /inventory  ")).toBe("/inventory");
  });

  it("defaults empty or invalid values to /", () => {
    expect(sanitizeRedirectPath(undefined)).toBe("/");
    expect(sanitizeRedirectPath(null)).toBe("/");
    expect(sanitizeRedirectPath("")).toBe("/");
    expect(sanitizeRedirectPath("   ")).toBe("/");
  });

  it("blocks open-redirect vectors", () => {
    expect(sanitizeRedirectPath("https://evil.example/steal")).toBe("/");
    expect(sanitizeRedirectPath("//evil.example/steal")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/");
    expect(sanitizeRedirectPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeRedirectPath("/dashboard\nLocation: https://evil.example")).toBe("/");
  });
});

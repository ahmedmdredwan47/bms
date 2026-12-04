import { describe, expect, it } from "vitest";
import {
  createBranchSchema,
  createCompanySchema,
  inviteMemberSchema,
  updateCompanyProfileSchema,
} from "@/validation/company.schema";

describe("company and branch validation schemas", () => {
  it("validates company onboarding input including currency, timezone, and branch code", () => {
    const parsed = createCompanySchema.parse({
      name: "  Northstar Supply Co. ",
      currency: "usd",
      timezone: "America/Chicago",
      branchName: "Chicago HQ",
      branchCode: "hq-01",
      addressLine1: "420 W Huron St",
      city: "Chicago",
      country: "United States",
    });

    expect(parsed.name).toBe("Northstar Supply Co.");
    expect(parsed.currency).toBe("USD");
    expect(parsed.timezone).toBe("America/Chicago");
    expect(parsed.branchCode).toBe("HQ-01");
  });

  it("rejects invalid ISO currencies and invalid IANA timezones", () => {
    const badCurrency = updateCompanyProfileSchema.safeParse({
      name: "Acme Corp",
      currency: "ZZZ",
      timezone: "UTC",
    });
    expect(badCurrency.success).toBe(false);

    const badTimezone = updateCompanyProfileSchema.safeParse({
      name: "Acme Corp",
      currency: "USD",
      timezone: "Mars/Olympus_Mons",
    });
    expect(badTimezone.success).toBe(false);
  });

  it("rejects unsafe logo URLs such as javascript: and data:image/svg+xml", () => {
    const jsLogo = updateCompanyProfileSchema.safeParse({
      name: "Acme Corp",
      currency: "USD",
      timezone: "UTC",
      logoUrl: "javascript:alert(1)",
    });
    expect(jsLogo.success).toBe(false);

    const svgDataLogo = updateCompanyProfileSchema.safeParse({
      name: "Acme Corp",
      currency: "USD",
      timezone: "UTC",
      logoUrl: "data:image/svg+xml;base64,PHN2Zz4=",
    });
    expect(svgDataLogo.success).toBe(false);

    const safeHttpsLogo = updateCompanyProfileSchema.safeParse({
      name: "Acme Corp",
      currency: "USD",
      timezone: "UTC",
      logoUrl: "https://cdn.example.com/logo.png",
    });
    expect(safeHttpsLogo.success).toBe(true);
  });

  it("validates branch creation and invitation emails", () => {
    const branch = createBranchSchema.parse({
      name: "East Fulfillment",
      code: "east_1",
    });
    expect(branch.code).toBe("EAST_1");

    const invite = inviteMemberSchema.parse({
      email: "  New.Member@Example.COM ",
      role: "MANAGER",
    });
    expect(invite.email).toBe("new.member@example.com");
    expect(invite.role).toBe("MANAGER");
  });
});

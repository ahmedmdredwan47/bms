// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { CompanyProvider } from "@/components/layout/company-context";
import { SettingsView } from "@/components/modules/settings-view";
import { CompanyOnboardingForm } from "@/components/onboarding/company-onboarding-form";
import type { CompanySummaryDTO } from "@/lib/auth/tenant";

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
  usePathname: () => "/settings",
}));

function makeLiveCompany(
  role: "OWNER" | "ADMIN" | "MANAGER" | "STAFF"
): CompanySummaryDTO {
  return {
    id: "comp_northstar",
    name: "Northstar Supply Co.",
    slug: "northstar-supply",
    legalName: "Northstar LLC",
    industry: "Wholesale & Distribution",
    logoUrl: null,
    email: "ops@northstar.demo",
    phone: "+1-312-555-0140",
    website: "https://northstar.example.com",
    taxId: null,
    addressLine1: "420 W Huron St",
    addressLine2: null,
    city: "Chicago",
    state: "IL",
    postalCode: "60654",
    country: "United States",
    currency: "USD",
    timezone: "America/Chicago",
    fiscalYearStartMonth: 1,
    isActive: true,
    onboardingCompletedAt: "2026-11-26T00:00:00.000Z",
    membershipId: "mem_1",
    role,
    jobTitle: "Member",
    isDefault: true,
    allBranches: true,
    defaultBranchId: "br_hq",
    memberCount: 4,
    branches: [
      {
        id: "br_hq",
        companyId: "comp_northstar",
        name: "Chicago Headquarters",
        code: "HQ",
        email: null,
        phone: null,
        addressLine1: "420 W Huron St",
        addressLine2: null,
        city: "Chicago",
        state: "IL",
        postalCode: "60654",
        country: "United States",
        timezone: "America/Chicago",
        isHeadquarters: true,
        isActive: true,
      },
    ],
  };
}

describe("Registration, Onboarding, and RBAC Settings UI", () => {
  beforeEach(() => {
    pushMock.mockReset();
    refreshMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("validates SignUpForm password mismatch and submits valid registration to /onboarding", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        user: { id: "u1", email: "elena@northstar.demo" },
        acceptedCompanyId: null,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SignUpForm />);

    await user.type(screen.getByLabelText(/full name/i), "Elena Vance");
    await user.type(screen.getByLabelText(/work email/i), "elena@northstar.demo");
    await user.type(screen.getByLabelText(/^password$/i), "StrongPass1");
    await user.type(screen.getByLabelText(/confirm password/i), "MismatchPass1");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/confirm password/i));
    await user.type(screen.getByLabelText(/confirm password/i), "StrongPass1");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/auth/register",
        expect.objectContaining({ method: "POST" })
      );
    });
    expect(pushMock).toHaveBeenCalledWith("/onboarding");
  });

  it("submits CompanyOnboardingForm and navigates to dashboard", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ company: { id: "comp_new" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <CompanyOnboardingForm
        userEmail="elena@northstar.demo"
        userName="Elena Vance"
        pendingInvitations={[]}
        hasExistingCompanies={false}
      />
    );

    await user.type(screen.getByLabelText(/company name/i), "Beacon Logistics");
    await user.click(screen.getByRole("button", { name: /create company workspace/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/companies",
        expect.objectContaining({ method: "POST" })
      );
    });
    expect(pushMock).toHaveBeenCalledWith("/");
  });

  it("enforces role-based edit controls in SettingsView (OWNER editable vs STAFF read-only)", async () => {
    const user = userEvent.setup();
    const ownerCompany = makeLiveCompany("OWNER");
    const staffCompany = makeLiveCompany("STAFF");

    const { rerender } = render(
      <CompanyProvider>
        <SettingsView
          liveCompany={ownerCompany}
          currentUserId="usr_1"
          systemStatusSlot={<div>System OK</div>}
        />
      </CompanyProvider>
    );

    expect(
      screen.getByRole("button", { name: /save company profile/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /branches/i }));
    expect(screen.getByRole("button", { name: /add branch/i })).toBeInTheDocument();

    rerender(
      <CompanyProvider>
        <SettingsView
          liveCompany={staffCompany}
          currentUserId="usr_2"
          systemStatusSlot={<div>System OK</div>}
        />
      </CompanyProvider>
    );

    await user.click(screen.getByRole("tab", { name: /company profile/i }));
    expect(
      screen.queryByRole("button", { name: /save company profile/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/only company owners and admins can update/i)
    ).toBeInTheDocument();
  });
});

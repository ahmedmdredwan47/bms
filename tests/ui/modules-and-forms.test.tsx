// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarNavContent } from "@/components/layout/app-sidebar";
import { CompanyProvider } from "@/components/layout/company-context";
import { ExpensesView } from "@/components/modules/expenses-view";
import { TooltipProvider } from "@/components/ui/tooltip";

let mockPathname = "/sales";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

describe("Navigation and module views", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    mockPathname = "/sales";
  });

  it("highlights active sidebar link based on current pathname", () => {
    mockPathname = "/sales";
    render(
      <TooltipProvider>
        <SidebarNavContent />
      </TooltipProvider>
    );

    const salesLink = screen.getByRole("link", { name: /^sales$/i });
    expect(salesLink).toHaveAttribute("aria-current", "page");

    const purchasingLink = screen.getByRole("link", { name: /^purchasing$/i });
    expect(purchasingLink).not.toHaveAttribute("aria-current", "page");

    const dashboardLink = screen.getByRole("link", { name: /^dashboard$/i });
    expect(dashboardLink).not.toHaveAttribute("aria-current", "page");
  });

  it("filters accounting/admin navigation links for STAFF role", () => {
    render(
      <TooltipProvider>
        <SidebarNavContent activeRole="STAFF" />
      </TooltipProvider>
    );

    expect(screen.getByRole("link", { name: /^sales$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^inventory$/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^accounting$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^expenses$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^reports$/i })).not.toBeInTheDocument();
  });

  it("renders ExpensesView preview fallback cleanly", () => {
    render(
      <CompanyProvider>
        <ExpensesView />
      </CompanyProvider>
    );
    expect(screen.getByRole("heading", { name: "Expenses" })).toBeInTheDocument();
  });
});

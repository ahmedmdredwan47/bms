// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardOverviewClient } from "@/components/dashboard/dashboard-overview-client";
import { RevenueTrendsChart } from "@/components/dashboard/revenue-trends-chart";
import { CompanyProvider } from "@/components/layout/company-context";
import { CompanySelector } from "@/components/layout/company-selector";
import { UserProfileMenu } from "@/components/layout/user-profile-menu";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SAMPLE_COMPANIES_DATA } from "@/data/mock-business-data";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/",
}));

vi.mock("@/lib/auth/auth-client", () => ({
  authClient: {
    signOut: vi.fn().mockResolvedValue({}),
  },
}));

describe("Reusable dashboard UI components", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it("renders DataTable loading, error retry, empty, and row data states", async () => {
    const user = userEvent.setup();
    const retrySpy = vi.fn();
    type SampleRow = { id: string; name: string; total: number };
    const columns: DataTableColumn<SampleRow>[] = [
      { key: "name", header: "Name", cell: (row) => row.name },
      {
        key: "total",
        header: "Total",
        align: "right",
        sortable: true,
        sortValue: (row) => row.total,
        cell: (row) => `$${row.total}`,
      },
    ];

    const { rerender } = render(
      <DataTable columns={columns} data={[]} getRowKey={(r) => r.id} isLoading />
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    rerender(
      <DataTable
        columns={columns}
        data={[]}
        getRowKey={(r) => r.id}
        error="Database timeout"
        onRetry={retrySpy}
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Database timeout");
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(retrySpy).toHaveBeenCalledTimes(1);

    rerender(
      <DataTable
        columns={columns}
        data={[]}
        getRowKey={(r) => r.id}
        emptyState={{ title: "Nothing here", description: "Create a record." }}
      />
    );
    expect(screen.getByText("Nothing here")).toBeInTheDocument();

    rerender(
      <DataTable
        columns={columns}
        data={[{ id: "1", name: "Alder Creek", total: 950 }]}
        getRowKey={(r) => r.id}
      />
    );
    expect(screen.getByText("Alder Creek")).toBeInTheDocument();
    expect(screen.getByText("$950")).toBeInTheDocument();
  });

  it("supports search and reset in FilterBar and renders StatusBadge variants", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    const onReset = vi.fn();

    render(
      <div>
        <FilterBar
          searchValue="INV-2026"
          onSearchChange={onSearchChange}
          activeFilterCount={1}
          onReset={onReset}
        />
        <StatusBadge status="paid" />
        <StatusBadge status="low_stock" />
        <StatusBadge status="sample_preview" />
      </div>
    );

    expect(screen.getByText("Paid")).toBeInTheDocument();
    expect(screen.getByText("Low stock")).toBeInTheDocument();
    expect(screen.getByText("Sample preview")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /reset/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("renders RevenueTrendsChart modes and empty state", async () => {
    const user = userEvent.setup();
    const activeCompany = SAMPLE_COMPANIES_DATA[0];
    const emptyCompany = SAMPLE_COMPANIES_DATA[2];

    const { rerender } = render(
      <RevenueTrendsChart trends={activeCompany.trends} currency="USD" />
    );

    expect(
      screen.getByRole("img", { name: /revenue and expenses chart for 12m/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "7D" }));
    expect(
      screen.getByRole("img", { name: /revenue and expenses chart for 7d/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Orders" }));
    expect(
      screen.getByRole("img", { name: /order volume chart for 7d/i })
    ).toBeInTheDocument();

    rerender(<RevenueTrendsChart trends={emptyCompany.trends} currency="USD" />);
    expect(screen.getByText("No sales trend history yet")).toBeInTheDocument();
  });

  it("renders dashboard overview and switches to an empty company workspace", async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <CompanyProvider>
          <CompanySelector />
          <DashboardOverviewClient
            platformStatusSlot={<div data-testid="platform-strip">Live strip</div>}
          />
        </CompanyProvider>
      </TooltipProvider>
    );

    expect(
      screen.getByRole("heading", { name: "Northstar Supply Co." })
    ).toBeInTheDocument();
    const metricsRegion = screen.getByRole("region", { name: /key business metrics/i });
    expect(within(metricsRegion).getByText("Total Revenue")).toBeInTheDocument();
    expect(within(metricsRegion).getByText("$148,420")).toBeInTheDocument();
    expect(screen.getByText("Recent Transactions")).toBeInTheDocument();
    expect(screen.getByText("Business Activity")).toBeInTheDocument();
    expect(screen.getByTestId("platform-strip")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /select company workspace/i }));
    await user.click(await screen.findByText("Apex Ventures LLC"));

    expect(
      await screen.findByRole("heading", { name: "Apex Ventures LLC" })
    ).toBeInTheDocument();
    expect(screen.getByText("No sales trend history yet")).toBeInTheDocument();
    expect(screen.getByText("No transactions recorded yet")).toBeInTheDocument();
    expect(screen.getByText("No workspace activity")).toBeInTheDocument();
  });

  it("renders guest preview vs authenticated profile menu accurately", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <TooltipProvider>
        <UserProfileMenu user={null} />
      </TooltipProvider>
    );

    expect(screen.getByText("Guest Preview")).toBeInTheDocument();

    rerender(
      <TooltipProvider>
        <UserProfileMenu
          user={{
            id: "u1",
            name: "Elena Vance",
            email: "elena@corebms.com",
            role: "ADMIN",
            isActive: true,
          }}
        />
      </TooltipProvider>
    );

    expect(screen.getByText("Elena Vance")).toBeInTheDocument();
    expect(screen.getByText("ADMIN")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /user profile menu/i }));
    expect(await screen.findByText("elena@corebms.com")).toBeInTheDocument();
    expect(screen.getByText("Sign out")).toBeInTheDocument();
  });

  it("renders operational-only dashboard without mock financial data for STAFF role", () => {
    render(
      <TooltipProvider>
        <CompanyProvider
          initialWorkspace={{
            companies: [
              {
                id: "c-live",
                name: "Live Co",
                slug: "live-co",
                legalName: null,
                industry: "Wholesale",
                logoUrl: null,
                email: null,
                phone: null,
                website: null,
                taxId: null,
                addressLine1: null,
                addressLine2: null,
                city: null,
                state: null,
                postalCode: null,
                country: null,
                currency: "USD",
                timezone: "UTC",
                fiscalYearStartMonth: 1,
                isActive: true,
                onboardingCompletedAt: null,
                membershipId: "m-1",
                role: "STAFF",
                jobTitle: null,
                isDefault: true,
                allBranches: true,
                defaultBranchId: null,
                memberCount: 2,
                branches: [],
              },
            ],
            activeCompany: {
              id: "c-live",
              name: "Live Co",
              slug: "live-co",
              legalName: null,
              industry: "Wholesale",
              logoUrl: null,
              email: null,
              phone: null,
              website: null,
              taxId: null,
              addressLine1: null,
              addressLine2: null,
              city: null,
              state: null,
              postalCode: null,
              country: null,
              currency: "USD",
              timezone: "UTC",
              fiscalYearStartMonth: 1,
              isActive: true,
              onboardingCompletedAt: null,
              membershipId: "m-1",
              role: "STAFF",
              jobTitle: null,
              isDefault: true,
              allBranches: true,
              defaultBranchId: null,
              memberCount: 2,
              branches: [],
            },
            activeBranch: null,
          }}
        >
          <DashboardOverviewClient
            platformStatusSlot={<div data-testid="platform-strip">Live strip</div>}
            liveOverview={{
              hasAccountingAccess: false,
              canWriteOperations: true,
              company: { id: "c-live", name: "Live Co", currency: "USD" },
              kpis: {
                cashAndBank: 0,
                accountsReceivable: 0,
                inventoryAsset: 0,
                accountsPayable: 0,
                grniAccrued: 0,
                totalRevenue: 0,
                totalCogs: 0,
                totalOperatingExpenses: 0,
                netProfit: 0,
                currentMonthRevenue: 0,
                previousMonthRevenue: 0,
                currentMonthExpenses: 0,
                previousMonthExpenses: 0,
              },
              dailySeries: [],
              expenseBreakdown: [],
              recentTransactions: [],
              recentActivity: [],
              ordersCount: 7,
              totalSkus: 14,
              lowStockCount: 2,
            }}
          />
        </CompanyProvider>
      </TooltipProvider>
    );

    expect(screen.getByRole("heading", { name: "Live Co" })).toBeInTheDocument();
    expect(screen.getByText("Active Sales Orders")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText("Financial Metrics Restricted")).toBeInTheDocument();
    expect(screen.queryByText("$148,420")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /log expense/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /new order/i })).toHaveAttribute(
      "href",
      "/sales/new"
    );
  });
});

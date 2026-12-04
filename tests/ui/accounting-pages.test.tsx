// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { JournalEntryForm } from "@/components/modules/accounting/journal-entry-form";
import { FinancialReportsView } from "@/components/modules/accounting/financial-reports-view";
import { ExpensesView } from "@/components/modules/expenses-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/accounting/journals/new",
}));

describe("Accounting & Live Expenses UI", () => {
  it("shows live double-entry balance status on JournalEntryForm", () => {
    render(
      <JournalEntryForm
        company={{ id: "c1", name: "Acme", currency: "USD" }}
        accounts={[
          { id: "a1", code: "6000", name: "General Expenses", type: "EXPENSE" },
          { id: "a2", code: "1020", name: "Operating Bank", type: "ASSET" },
        ]}
        branches={[{ id: "b1", code: "HQ", name: "Main Hub" }]}
      />
    );

    const debitInput = screen.getByLabelText("Line 1 debit");
    const creditInput = screen.getByLabelText("Line 2 credit");
    fireEvent.change(debitInput, { target: { value: "125.50" } });
    expect(screen.getByText(/Out of balance by \$125\.50/i)).toBeInTheDocument();

    fireEvent.change(creditInput, { target: { value: "125.50" } });
    expect(screen.getByText(/Entry is balanced/i)).toBeInTheDocument();
  });

  it("renders FinancialReportsView with drill-down ledger links and export buttons", () => {
    render(
      <FinancialReportsView
        initialBundle={{
          company: { id: "c1", name: "Acme", currency: "USD" },
          profitLoss: {
            filters: { dateFrom: "2026-01-01", dateTo: "2026-11-27" },
            sections: {
              operatingRevenue: [
                { accountId: "rev1", code: "4000", name: "Sales Revenue", amount: 5000 },
              ],
              cogs: [{ accountId: "cogs1", code: "5000", name: "COGS", amount: 2000 }],
              operatingExpenses: [
                { accountId: "exp1", code: "6200", name: "Facilities", amount: 1000 },
              ],
              otherIncome: [],
              otherExpenses: [],
            },
            summary: {
              operatingRevenue: 5000,
              cogs: 2000,
              grossProfit: 3000,
              grossMarginPct: 60,
              operatingExpenses: 1000,
              operatingIncome: 2000,
              netProfit: 2000,
              netMarginPct: 40,
            },
          },
          balanceSheet: {
            filters: { asOfDate: "2026-11-27" },
            assets: {
              currentAssets: [],
              fixedAssets: [],
              totalCurrentAssets: 0,
              totalFixedAssets: 0,
              totalAssets: 2000,
            },
            liabilities: {
              currentLiabilities: [],
              longTermLiabilities: [],
              totalLiabilities: 0,
            },
            equity: { accounts: [], currentEarnings: 2000, totalEquity: 2000 },
            summary: {
              totalAssets: 2000,
              totalLiabilitiesAndEquity: 2000,
              isBalanced: true,
            },
          },
          trialBalance: {
            rows: [],
            totals: {
              periodDebit: 0,
              periodCredit: 0,
              endingDebit: 0,
              endingCredit: 0,
              isBalanced: true,
            },
          },
          cashFlow: {
            filters: { dateFrom: "2026-01-01", dateTo: "2026-11-27" },
            operating: { items: [], netCashFlow: 2000 },
            investing: { items: [], netCashFlow: 0 },
            financing: { items: [], netCashFlow: 0 },
            summary: {
              beginningCash: 0,
              operatingNet: 2000,
              investingNet: 0,
              financingNet: 0,
              netCashChange: 2000,
              endingCash: 2000,
            },
          },
        }}
      />
    );

    const revLink = screen.getByRole("link", { name: /4000\s*Sales Revenue/i });
    expect(revLink.getAttribute("href")).toContain("/accounting/ledger?accountId=rev1");
    expect(screen.getByRole("link", { name: /Export CSV/i })).toBeInTheDocument();
  });

  it("renders ExpensesView in live database mode when liveData is supplied", () => {
    render(
      <ExpensesView
        canPost
        liveData={{
          company: { id: "c1", name: "Live Co", currency: "USD" },
          items: [
            {
              id: "e1",
              expenseNumber: "EXP-LIVE-01",
              expenseDate: "2026-11-20T00:00:00.000Z",
              dueDate: null,
              status: "PAID",
              vendorName: "Live Carrier",
              branchName: "Main",
              expenseAccountCode: "6100",
              expenseAccountName: "Logistics & Freight",
              financialAccountName: "Operating Checking",
              currency: "USD",
              subtotal: 250,
              taxAmount: 0,
              totalAmount: 250,
              paidAmount: 250,
              balanceDue: 0,
              description: "Live DB freight charge",
              journalEntryId: "je1",
              journalEntryNumber: "JE-LIVE-01",
            },
          ],
          summary: {
            totalCount: 1,
            totalPostedAmount: 250,
            totalPaidAmount: 250,
            totalOutstandingAmount: 0,
            totalTaxAmount: 0,
          },
          metadata: {
            branches: [{ id: "b1", code: "HQ", name: "Main" }],
            suppliers: [],
            expenseAccounts: [{ id: "a1", code: "6100", name: "Logistics & Freight" }],
            financialAccounts: [
              { id: "f1", code: "BANK-01", name: "Operating Checking" },
            ],
          },
        }}
      />
    );

    expect(screen.getByText("EXP-LIVE-01")).toBeInTheDocument();
    expect(screen.getByText("Live Carrier")).toBeInTheDocument();
  });
});

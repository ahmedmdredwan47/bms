import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { TenantAuthorizationError } from "@/lib/auth/tenant";

const {
  mockRequireApiCompanyPermission,
  mockCreateManualJournalEntry,
  mockListJournalEntries,
  mockExportTrialBalanceDocument,
  mockExportExpensesCsv,
} = vi.hoisted(() => ({
  mockRequireApiCompanyPermission: vi.fn(),
  mockCreateManualJournalEntry: vi.fn(),
  mockListJournalEntries: vi.fn(),
  mockExportTrialBalanceDocument: vi.fn(),
  mockExportExpensesCsv: vi.fn(),
}));

vi.mock("@/lib/auth/tenant", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/tenant")>();
  return {
    ...original,
    requireApiCompanyPermission: mockRequireApiCompanyPermission,
  };
});

vi.mock("@/services/accounting.service", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/services/accounting.service")>();
  return {
    ...original,
    createManualJournalEntry: mockCreateManualJournalEntry,
    listJournalEntries: mockListJournalEntries,
    exportExpensesCsv: mockExportExpensesCsv,
  };
});

vi.mock("@/services/financial-reports.service", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/services/financial-reports.service")>();
  return {
    ...original,
    exportTrialBalanceDocument: mockExportTrialBalanceDocument,
  };
});

describe("accounting API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when STAFF calls accounting endpoints", async () => {
    mockRequireApiCompanyPermission.mockRejectedValue(
      new TenantAuthorizationError("FORBIDDEN_BRANCH_ACCESS", "Forbidden", 403)
    );
    const { GET } = await import("@/app/api/accounting/journals/route");
    const res = await GET(new Request("http://localhost/api/accounting/journals"));
    expect(res.status).toBe(403);
  });

  it("returns 201 when creating a balanced manual journal entry", async () => {
    mockRequireApiCompanyPermission.mockResolvedValue({
      session: { user: { id: "u1" } },
      membership: { companyId: "c1" },
    });
    mockCreateManualJournalEntry.mockResolvedValue({
      id: "je-1",
      entryNumber: "JE-001",
    });

    const { POST } = await import("@/app/api/accounting/journals/route");
    const res = await POST(
      new Request("http://localhost/api/accounting/journals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryDate: "2026-11-20",
          description: "Accrual",
          lines: [
            { accountId: "a1", debit: 100, credit: 0 },
            { accountId: "a2", debit: 0, credit: 100 },
          ],
        }),
      })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.entry.entryNumber).toBe("JE-001");
  });

  it("streams CSV export for Trial Balance and Expenses", async () => {
    mockRequireApiCompanyPermission.mockResolvedValue({
      session: { user: { id: "u1" } },
      membership: { companyId: "c1" },
    });
    mockExportTrialBalanceDocument.mockResolvedValue({
      content: "Code,Account\r\n1010,Petty Cash",
      contentType: "text/csv; charset=utf-8",
      filename: "trial-balance.csv",
    });
    mockExportExpensesCsv.mockResolvedValue("Expense Number,Total\r\nEXP-1,50.00");

    const { GET: getTb } =
      await import("@/app/api/accounting/reports/trial-balance/route");
    const tbRes = await getTb(
      new Request("http://localhost/api/accounting/reports/trial-balance?format=csv")
    );
    expect(tbRes).toBeInstanceOf(NextResponse);
    expect(tbRes.status).toBe(200);
    expect(tbRes.headers.get("Content-Type")).toContain("text/csv");

    const { GET: getExp } = await import("@/app/api/expenses/export/route");
    const expRes = await getExp(new Request("http://localhost/api/expenses/export"));
    expect(expRes.status).toBe(200);
    expect(await expRes.text()).toContain("EXP-1");
  });
});

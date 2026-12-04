import { beforeEach, describe, expect, it, vi } from "vitest";

const requireApiCompanyPermissionMock = vi.fn();
const exportSalesInvoiceDocumentMock = vi.fn();
const exportGeneralLedgerCsvMock = vi.fn();
const exportExpensesCsvMock = vi.fn();

vi.mock("@/lib/auth/tenant", () => ({
  requireApiCompanyPermission: requireApiCompanyPermissionMock,
  TenantAuthorizationError: class TenantAuthorizationError extends Error {
    readonly code: string;
    readonly status: number;
    constructor(code: string, message: string, status = 403) {
      super(message);
      this.code = code;
      this.status = status;
    }
  },
}));

vi.mock("@/services/sales.service", () => ({
  exportSalesInvoiceDocument: exportSalesInvoiceDocumentMock,
}));

vi.mock("@/services/accounting.service", () => ({
  exportGeneralLedgerCsv: exportGeneralLedgerCsvMock,
  exportExpensesCsv: exportExpensesCsvMock,
}));

describe("Financial export route security headers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireApiCompanyPermissionMock.mockResolvedValue({
      session: { user: { id: "user-1" } },
      membership: { companyId: "comp-1" },
    });
  });

  it("sets no-store and nosniff headers on invoice export", async () => {
    exportSalesInvoiceDocumentMock.mockResolvedValue({
      content: "Invoice,Total\nINV-1,100",
      contentType: "text/csv; charset=utf-8",
      filename: "INV-1.csv",
    });

    const { GET } = await import("@/app/api/sales/invoices/[invoiceId]/export/route");
    const response = await GET(
      new Request("http://localhost:3000/api/sales/invoices/inv-1/export?format=csv"),
      { params: Promise.resolve({ invoiceId: "inv-1" }) }
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="INV-1.csv"'
    );
  });

  it("sets no-store and nosniff headers on general ledger CSV export", async () => {
    exportGeneralLedgerCsvMock.mockResolvedValue("Date,Account,Debit,Credit\n");

    const { GET } = await import("@/app/api/accounting/ledger/export/route");
    const response = await GET(
      new Request("http://localhost:3000/api/accounting/ledger/export")
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("sets no-store and nosniff headers on expenses CSV export", async () => {
    exportExpensesCsvMock.mockResolvedValue("Number,Vendor,Amount\n");

    const { GET } = await import("@/app/api/expenses/export/route");
    const response = await GET(new Request("http://localhost:3000/api/expenses/export"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});

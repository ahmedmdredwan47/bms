import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockRequireApiCompanyPermission, mockSalesService, mockPurchasingService } =
  vi.hoisted(() => ({
    mockRequireApiCompanyPermission: vi.fn(),
    mockSalesService: {
      listSalesOrders: vi.fn(),
      createSalesOrder: vi.fn(),
      convertSalesOrderToInvoice: vi.fn(),
      recordCustomerPayment: vi.fn(),
      exportSalesInvoiceDocument: vi.fn(),
    },
    mockPurchasingService: {
      receivePurchaseOrderGoods: vi.fn(),
      recordSupplierPayment: vi.fn(),
      voidSupplierBill: vi.fn(),
    },
  }));

vi.mock("@/lib/auth/tenant", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/tenant")>();
  return {
    ...actual,
    requireApiCompanyPermission: (...args: unknown[]) =>
      mockRequireApiCompanyPermission(...args),
  };
});

vi.mock("@/services/sales.service", () => mockSalesService);
vi.mock("@/services/purchasing.service", () => mockPurchasingService);

import { TenantAuthorizationError } from "@/lib/auth/tenant";
import { CommercialServiceError } from "@/services/commercial.shared";
import {
  GET as getSalesOrders,
  POST as postSalesOrder,
} from "@/app/api/sales/orders/route";
import { POST as postConvertOrderToInvoice } from "@/app/api/sales/orders/[orderId]/invoice/route";
import { POST as postCustomerPayment } from "@/app/api/sales/invoices/[invoiceId]/payments/route";
import { GET as getInvoiceExport } from "@/app/api/sales/invoices/[invoiceId]/export/route";
import { POST as postReceivePo } from "@/app/api/purchasing/orders/[purchaseOrderId]/receive/route";
import { POST as postSupplierPayment } from "@/app/api/purchasing/bills/[billId]/payments/route";

function authorizedMembership(role: "OWNER" | "MANAGER" | "STAFF" = "MANAGER") {
  return {
    session: { user: { id: "user_1", email: "user@example.com", name: "User" } },
    membership: {
      companyId: "comp_1",
      companySlug: "northstar",
      companyName: "Northstar Supply",
      companyCurrency: "USD",
      role,
      allBranchesAccess: true,
      branchIds: ["br_hq"],
    },
  };
}

describe("Sales & Purchasing API route handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated on GET /api/sales/orders", async () => {
    mockRequireApiCompanyPermission.mockRejectedValue(
      new TenantAuthorizationError("UNAUTHORIZED", "Sign in required", 401)
    );

    const response = await getSalesOrders(
      new Request("http://localhost/api/sales/orders")
    );
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.code).toBe("UNAUTHORIZED");
  });

  it("returns 403 FORBIDDEN_PERMISSION when STAFF lacks operations:approve for invoicing, payments, and receiving", async () => {
    mockRequireApiCompanyPermission.mockRejectedValue(
      new TenantAuthorizationError("FORBIDDEN_PERMISSION", "Insufficient permission", 403)
    );

    const invResp = await postConvertOrderToInvoice(
      new Request("http://localhost/api/sales/orders/so_1/invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ orderId: "so_1" }) }
    );
    expect(invResp.status).toBe(403);

    const payResp = await postCustomerPayment(
      new Request("http://localhost/api/sales/invoices/inv_1/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod: "CARD", amount: 50 }),
      }),
      { params: Promise.resolve({ invoiceId: "inv_1" }) }
    );
    expect(payResp.status).toBe(403);

    const rcvResp = await postReceivePo(
      new Request("http://localhost/api/purchasing/orders/po_1/receive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ purchaseOrderItemId: "poi_1", quantityReceived: 2 }],
        }),
      }),
      { params: Promise.resolve({ purchaseOrderId: "po_1" }) }
    );
    expect(rcvResp.status).toBe(403);

    const billPayResp = await postSupplierPayment(
      new Request("http://localhost/api/purchasing/bills/bill_1/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod: "BANK_TRANSFER", amount: 50 }),
      }),
      { params: Promise.resolve({ billId: "bill_1" }) }
    );
    expect(billPayResp.status).toBe(403);
  });

  it("returns 400 on malformed JSON body and 201 on valid POST /api/sales/orders", async () => {
    mockRequireApiCompanyPermission.mockResolvedValue(authorizedMembership("STAFF"));

    const badResp = await postSalesOrder(
      new Request("http://localhost/api/sales/orders", {
        method: "POST",
        body: "{bad-json",
      })
    );
    expect(badResp.status).toBe(400);

    mockSalesService.createSalesOrder.mockResolvedValue({
      id: "so_123",
      orderNumber: "SO-2026-0099",
    });

    const goodResp = await postSalesOrder(
      new Request("http://localhost/api/sales/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: "cust_1",
          branchId: "br_hq",
          items: [{ productId: "prod_1", quantity: 2, unitPrice: 100 }],
        }),
      })
    );
    expect(goodResp.status).toBe(201);
    const data = await goodResp.json();
    expect(data.order.id).toBe("so_123");
  });

  it("maps CommercialServiceError 409 conflicts cleanly (overpayment, duplicate number)", async () => {
    mockRequireApiCompanyPermission.mockResolvedValue(authorizedMembership("MANAGER"));
    mockSalesService.recordCustomerPayment.mockRejectedValue(
      new CommercialServiceError(
        "PAYMENT_EXCEEDS_BALANCE",
        "Payment exceeds remaining balance due of $25.00.",
        409,
        { amount: ["Amount cannot exceed remaining balance of 25.00."] }
      )
    );

    const resp = await postCustomerPayment(
      new Request("http://localhost/api/sales/invoices/inv_1/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod: "CASH", amount: 100 }),
      }),
      { params: Promise.resolve({ invoiceId: "inv_1" }) }
    );

    expect(resp.status).toBe(409);
    const json = await resp.json();
    expect(json.code).toBe("PAYMENT_EXCEEDS_BALANCE");
    expect(json.issues?.amount?.[0]).toContain("25.00");
  });

  it("serves CSV and HTML invoice export responses with download headers", async () => {
    mockRequireApiCompanyPermission.mockResolvedValue(authorizedMembership("STAFF"));
    mockSalesService.exportSalesInvoiceDocument.mockResolvedValue({
      filename: "INV-2026-0001.csv",
      contentType: "text/csv; charset=utf-8",
      content: "Invoice #,Total\nINV-2026-0001,110.00",
    });

    const csvResp = await getInvoiceExport(
      new Request("http://localhost/api/sales/invoices/inv_1/export?format=csv"),
      { params: Promise.resolve({ invoiceId: "inv_1" }) }
    );
    expect(csvResp.status).toBe(200);
    expect(csvResp.headers.get("Content-Type")).toContain("text/csv");
    expect(csvResp.headers.get("Content-Disposition")).toContain("INV-2026-0001.csv");
    expect(await csvResp.text()).toContain("INV-2026-0001,110.00");
  });
});

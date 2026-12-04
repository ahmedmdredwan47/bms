// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SalesOrdersView } from "@/components/modules/sales/sales-orders-view";
import { SalesInvoiceDetailView } from "@/components/modules/sales/sales-invoice-detail-view";
import { CommercialDocumentForm } from "@/components/modules/commercial/line-items-document-form";
import { PurchaseOrderDetailView } from "@/components/modules/purchasing/purchase-order-detail-view";
import type { SalesInvoiceDetailDTO, SalesOrderRowDTO } from "@/services/sales.service";
import type { PurchaseOrderDetailDTO } from "@/services/purchasing.service";

const mockPush = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    refresh: mockRefresh,
  }),
  usePathname: () => "/sales",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
});

const SAMPLE_ORDERS: SalesOrderRowDTO[] = [
  {
    id: "so_1",
    orderNumber: "SO-2026-0102",
    status: "APPROVED",
    orderDate: "2026-11-20T00:00:00.000Z",
    expectedDeliveryDate: "2026-11-28T00:00:00.000Z",
    customerId: "cust_1",
    customerName: "Great Lakes Packaging",
    customerCode: "CUST-1001",
    branchId: "br_hq",
    branchCode: "HQ",
    branchName: "Chicago HQ",
    quotationId: null,
    quotationNumber: null,
    activeInvoiceId: null,
    activeInvoiceNumber: null,
    currency: "USD",
    subtotal: 500,
    discountTotal: 50,
    taxTotal: 45,
    totalAmount: 495,
    itemCount: 2,
    createdAt: "2026-11-20T00:00:00.000Z",
  },
];

const SAMPLE_INVOICE: SalesInvoiceDetailDTO = {
  id: "inv_1",
  invoiceNumber: "INV-2026-0102",
  status: "PARTIAL",
  isOverdue: false,
  issueDate: "2026-11-18T00:00:00.000Z",
  dueDate: "2026-12-18T00:00:00.000Z",
  customerId: "cust_1",
  customerName: "Great Lakes Packaging",
  customerCode: "CUST-1001",
  branchId: "br_hq",
  branchCode: "HQ",
  branchName: "Chicago HQ",
  salesOrderId: "so_1",
  salesOrderNumber: "SO-2026-0101",
  currency: "USD",
  subtotal: 200,
  discountTotal: 20,
  taxTotal: 18,
  totalAmount: 198,
  paidAmount: 98,
  balanceDue: 100,
  itemCount: 1,
  paymentCount: 1,
  createdAt: "2026-11-18T00:00:00.000Z",
  discountType: "PERCENTAGE",
  discountValue: 10,
  lineDiscountTotal: 0,
  documentDiscountAmount: 20,
  customerNameSnapshot: "Great Lakes Packaging",
  customerEmailSnapshot: "ap@glp.test",
  customerPhoneSnapshot: "+1-555-0100",
  customerTaxIdSnapshot: "TX-100",
  billingAddressSnapshot: "100 River Rd, Chicago, IL",
  shippingAddressSnapshot: "100 River Rd, Chicago, IL",
  companyNameSnapshot: "Northstar Supply Co.",
  companyLegalNameSnapshot: "Northstar Industrial Supply LLC",
  companyTaxIdSnapshot: "US-11-2233445",
  companyAddressSnapshot: "100 Industrial Pkwy, Chicago, IL",
  notes: "Thank you for your business.",
  terms: "Net 30",
  voidedAt: null,
  voidReason: null,
  createdByName: "Avery Brooks",
  items: [
    {
      id: "invi_1",
      lineNumber: 1,
      productId: "prod_1",
      productSku: "NS-BOX-1612",
      productName: "Heavy Duty Carton",
      unitCode: "BOX",
      description: "Double-wall pack",
      quantity: 4,
      unitPrice: 50,
      unitCostAtSale: 22,
      grossAmount: 200,
      discountType: "PERCENTAGE",
      discountValue: 0,
      discountAmount: 0,
      taxRate: 10,
      taxAmount: 18,
      lineTotal: 218,
    },
  ],
  payments: [
    {
      id: "cpay_1",
      paymentNumber: "PAY-IN-2026-0102",
      referenceNumber: "CARD-4411",
      paymentDate: "2026-11-19T00:00:00.000Z",
      paymentMethod: "CARD",
      amount: 98,
      currency: "USD",
      notes: "Initial deposit",
      salesInvoiceId: "inv_1",
      invoiceNumber: "INV-2026-0102",
      customerId: "cust_1",
      customerName: "Great Lakes Packaging",
      branchId: "br_hq",
      branchName: "Chicago HQ",
      recordedByName: "Avery Brooks",
      createdAt: "2026-11-19T00:00:00.000Z",
    },
  ],
  stockMovements: [
    {
      id: "sm_1",
      sku: "NS-BOX-1612",
      productName: "Heavy Duty Carton",
      warehouseCode: "HQ",
      quantityDelta: -4,
      unitCost: 22,
      totalCost: 88,
      occurredAt: "2026-11-18T00:00:00.000Z",
    },
  ],
  auditLogs: [],
};

const SAMPLE_PO: PurchaseOrderDetailDTO = {
  id: "po_1",
  poNumber: "PO-2026-0203",
  status: "ORDERED",
  orderDate: "2026-11-19T00:00:00.000Z",
  expectedDate: "2026-11-25T00:00:00.000Z",
  orderedAt: "2026-11-19T00:00:00.000Z",
  receivedAt: null,
  supplierId: "sup_1",
  supplierName: "Midwest Steel Works",
  supplierCode: "SUP-2001",
  branchId: "br_hq",
  branchCode: "HQ",
  branchName: "Chicago HQ",
  currency: "USD",
  subtotal: 200,
  discountTotal: 0,
  taxTotal: 20,
  totalAmount: 220,
  itemCount: 1,
  receiptCount: 0,
  billCount: 0,
  totalOrderedUnits: 8,
  totalReceivedUnits: 0,
  totalBilledUnits: 0,
  createdAt: "2026-11-19T00:00:00.000Z",
  discountType: "PERCENTAGE",
  discountValue: 0,
  lineDiscountTotal: 0,
  documentDiscountAmount: 0,
  supplierAddressSnapshot: "900 Forge Rd, Cleveland, OH",
  notes: "Dock #2 delivery",
  terms: "Net 30",
  cancelledAt: null,
  cancelReason: null,
  approvedByName: "Avery Brooks",
  createdByName: "Avery Brooks",
  items: [
    {
      id: "poi_1",
      lineNumber: 1,
      productId: "prod_1",
      productSku: "NS-STRAP-KIT",
      productName: "Pallet Strapping Kit",
      unitCode: "SET",
      description: "Kit",
      orderedQty: 8,
      receivedQty: 0,
      billedQty: 0,
      remainingToReceive: 8,
      remainingToBill: 8,
      unitCost: 25,
      grossAmount: 200,
      discountType: "PERCENTAGE",
      discountValue: 0,
      discountAmount: 0,
      taxRate: 10,
      taxAmount: 20,
      lineTotal: 220,
    },
  ],
  receipts: [],
  bills: [],
  auditLogs: [],
};

describe("Sales & Purchasing UI views", () => {
  it("renders SalesOrdersView with order list, KPIs, and role-gated New button", () => {
    render(
      <SalesOrdersView
        companyName="Northstar Supply"
        companyCurrency="USD"
        items={SAMPLE_ORDERS}
        pagination={{
          page: 1,
          pageSize: 10,
          total: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        }}
        summary={{
          total: 1,
          draft: 0,
          approved: 1,
          invoiced: 0,
          cancelled: 0,
          approvedPipelineValue: 495,
          invoicedTotalValue: 0,
        }}
        currentFilters={{
          search: "",
          status: "ALL",
          sortBy: "orderDate",
          sortDir: "desc",
        }}
        canWrite={true}
      />
    );

    expect(screen.getByText("SO-2026-0102")).toBeInTheDocument();
    expect(screen.getByText("Great Lakes Packaging")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /new sales order/i })).toHaveAttribute(
      "href",
      "/sales/new"
    );
  });

  it("renders SalesInvoiceDetailView export actions, print button, and prevents over-balance payment client-side", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});

    render(
      <SalesInvoiceDetailView
        companyName="Northstar Supply"
        invoice={SAMPLE_INVOICE}
        canApprove={true}
      />
    );

    expect(screen.getByText("Northstar Supply Co.")).toBeInTheDocument();
    expect(screen.getByText("PAY-IN-2026-0102")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /export csv/i })).toHaveAttribute(
      "href",
      "/api/sales/invoices/inv_1/export?format=csv"
    );
    expect(screen.getByRole("link", { name: /export html/i })).toHaveAttribute(
      "href",
      "/api/sales/invoices/inv_1/export?format=html"
    );

    fireEvent.click(screen.getByRole("button", { name: /print \/ pdf/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /record payment/i }));
    const amountInput = await screen.findByLabelText(/amount \(usd\)/i);
    fireEvent.change(amountInput, { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: /^record payment$/i }));

    expect(
      await screen.findByText(/cannot exceed remaining balance/i)
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    printSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it("computes live totals in CommercialDocumentForm and adds line items", () => {
    render(
      <CommercialDocumentForm
        kind="sales_order"
        mode="create"
        companyName="Northstar Supply"
        companyCurrency="USD"
        backHref="/sales"
        backLabel="Back to sales orders"
        eyebrow="Northstar · Sales"
        title="Create Sales Order"
        description="Create customer sales order"
        submitLabel="Create sales order"
        counterparties={[
          { id: "cust_1", code: "CUST-1001", name: "Great Lakes Packaging" },
        ]}
        warehouses={[{ id: "br_hq", code: "HQ", name: "Chicago HQ" }]}
        products={[
          {
            id: "prod_1",
            sku: "NS-GLV-50L",
            name: "Nitrile Gloves",
            unitCode: "BOX",
            defaultUnitPrice: 20,
            taxRate: 10,
            trackInventory: true,
            balancesByWarehouse: { br_hq: 50 },
          },
        ]}
      />
    );

    const qtyInput = screen.getByLabelText(/qty/i);
    fireEvent.change(qtyInput, { target: { value: "3" } });

    // 3 * $20 = $60 gross + 10% tax ($6) = $66.00 (appears on line preview & summary)
    expect(screen.getAllByText("$66.00").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: /add line/i }));
    expect(screen.getByText(/line #2/i)).toBeInTheDocument();
  });

  it("submits goods receipt from PurchaseOrderDetailView dialog", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ purchaseOrder: { ...SAMPLE_PO, status: "RECEIVED" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <PurchaseOrderDetailView
        companyName="Northstar Supply"
        purchaseOrder={SAMPLE_PO}
        canWrite={true}
        canApprove={true}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /receive goods/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /confirm receipt & update stock/i })
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/purchasing/orders/po_1/receive",
        expect.objectContaining({ method: "POST" })
      );
    });
    expect(mockRefresh).toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});

// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarNavContent } from "@/components/layout/app-sidebar";
import { CustomerDetailView } from "@/components/modules/customers/customer-detail-view";
import { CustomerForm } from "@/components/modules/customers/customer-form";
import { CustomerListView } from "@/components/modules/customers/customer-list-view";
import { ProductDetailView } from "@/components/modules/products/product-detail-view";
import { ProductForm } from "@/components/modules/products/product-form";
import { ProductListView } from "@/components/modules/products/product-list-view";
import { SupplierDetailView } from "@/components/modules/suppliers/supplier-detail-view";
import { SupplierListView } from "@/components/modules/suppliers/supplier-list-view";
import { TooltipProvider } from "@/components/ui/tooltip";

const pushMock = vi.fn();
const refreshMock = vi.fn();
let mockPathname = "/products";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(),
}));

describe("Customers, Suppliers, and Products UI views and forms", () => {
  beforeEach(() => {
    pushMock.mockReset();
    refreshMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    mockPathname = "/products";
  });

  it("highlights Customers, Suppliers, and Products navigation links cleanly", () => {
    mockPathname = "/suppliers/sup_1";
    render(
      <TooltipProvider>
        <SidebarNavContent />
      </TooltipProvider>
    );

    expect(screen.getByRole("link", { name: /^suppliers$/i })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("link", { name: /^customers$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^products$/i })).toBeInTheDocument();
  });

  it("renders CustomerListView with pagination, filters, and CustomerDetailView notes + transaction history", async () => {
    const user = userEvent.setup();
    mockPathname = "/customers";

    render(
      <CustomerListView
        companyName="Northstar Supply Co."
        items={[
          {
            id: "cust_1",
            companyId: "comp_1",
            branchId: null,
            branchName: null,
            code: "CUST-1001",
            type: "BUSINESS",
            name: "Midwest Precision",
            contactName: "Hannah Brooks",
            email: "ap@midwest.example",
            phone: "+1-312-555-0211",
            paymentTerms: "Net 30",
            creditLimit: 50000,
            currency: null,
            status: "ACTIVE",
            primaryCity: "Chicago",
            primaryCountry: "United States",
            addressCount: 2,
            noteCount: 1,
            transactionCount: 3,
            archivedAt: null,
            createdAt: "2026-11-20T00:00:00.000Z",
            updatedAt: "2026-11-26T00:00:00.000Z",
          },
        ]}
        pagination={{
          page: 1,
          pageSize: 10,
          total: 12,
          totalPages: 2,
          hasNextPage: true,
          hasPreviousPage: false,
        }}
        summary={{ total: 12, active: 10, inactive: 1, archived: 1 }}
        currentFilters={{
          search: "",
          status: "non_archived",
          type: "ALL",
          sortBy: "createdAt",
          sortDir: "desc",
        }}
        canWrite
        canArchive
      />
    );

    expect(screen.getByText("Midwest Precision")).toBeInTheDocument();
    expect(screen.getByText("Showing 1–10 of 12 customers")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /next page/i }));
    expect(pushMock).toHaveBeenCalledWith("/customers?page=2");

    cleanup();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        note: {
          id: "note_2",
          content: "Confirmed Net 30 terms",
          authorName: "Elena Vance",
          authorEmail: "owner@northstar.demo",
          createdAt: "2026-11-26T12:00:00.000Z",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <CustomerDetailView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        customer={{
          id: "cust_1",
          companyId: "comp_1",
          branchId: null,
          branchName: null,
          code: "CUST-1001",
          type: "BUSINESS",
          name: "Midwest Precision",
          contactName: "Hannah Brooks",
          email: "ap@midwest.example",
          phone: "+1-312-555-0211",
          mobile: null,
          website: null,
          taxId: null,
          paymentTerms: "Net 30",
          creditLimit: 50000,
          currency: null,
          notes: "Preferred freight carrier",
          status: "ACTIVE",
          primaryCity: "Chicago",
          primaryCountry: "United States",
          addressCount: 1,
          noteCount: 0,
          transactionCount: 0,
          archivedAt: null,
          createdAt: "2026-11-20T00:00:00.000Z",
          updatedAt: "2026-11-26T00:00:00.000Z",
          addresses: [
            {
              id: "addr_1",
              type: "BILLING",
              label: "Corporate AP",
              attention: "Accounts Payable",
              phone: null,
              addressLine1: "1450 W Fulton St",
              addressLine2: null,
              city: "Chicago",
              state: "IL",
              postalCode: "60607",
              country: "United States",
              isDefault: true,
            },
          ],
          customerNotes: [],
          transactions: [],
          transactionSummary: {
            totalCount: 0,
            totalVolume: 0,
            outstandingAmount: 0,
            lastTransactionDate: null,
          },
          auditLogs: [],
        }}
        canWrite
        canArchive
      />
    );

    expect(screen.getByText("No transaction history yet")).toBeInTheDocument();
    await user.type(
      screen.getByLabelText(/new customer note/i),
      "Confirmed Net 30 terms"
    );
    await user.click(screen.getByRole("button", { name: /add note/i }));

    expect(await screen.findByText("Confirmed Net 30 terms")).toBeInTheDocument();
  });

  it("validates CustomerForm and renders SupplierListView + SupplierDetailView", async () => {
    const user = userEvent.setup();

    render(
      <CustomerForm
        mode="create"
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        branches={[]}
      />
    );

    await user.click(screen.getByRole("button", { name: /create customer/i }));
    expect(
      await screen.findByText("Customer name must be at least 2 characters")
    ).toBeInTheDocument();

    cleanup();

    render(
      <SupplierListView
        companyName="Northstar Supply Co."
        items={[
          {
            id: "sup_1",
            companyId: "comp_1",
            branchId: null,
            branchName: null,
            code: "SUP-2001",
            name: "Vanguard Safety",
            contactName: "Teresa Ramirez",
            email: "orders@vanguard.example",
            phone: "+1-800-555-0411",
            paymentTerms: "Net 30",
            leadTimeDays: 5,
            currency: null,
            status: "ACTIVE",
            primaryCity: "Cleveland",
            primaryCountry: "United States",
            addressCount: 1,
            purchaseCount: 2,
            productCount: 1,
            archivedAt: null,
            createdAt: "2026-11-20T00:00:00.000Z",
            updatedAt: "2026-11-26T00:00:00.000Z",
          },
        ]}
        pagination={{
          page: 1,
          pageSize: 10,
          total: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        }}
        summary={{ total: 1, active: 1, inactive: 0, archived: 0 }}
        currentFilters={{
          search: "",
          status: "non_archived",
          sortBy: "createdAt",
          sortDir: "desc",
        }}
        canWrite
        canArchive={false}
      />
    );

    expect(screen.getByText("Vanguard Safety")).toBeInTheDocument();
    expect(screen.getByText("5 days lead time")).toBeInTheDocument();

    cleanup();

    render(
      <SupplierDetailView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        supplier={{
          id: "sup_1",
          companyId: "comp_1",
          branchId: null,
          branchName: null,
          code: "SUP-2001",
          name: "Vanguard Safety",
          contactName: "Teresa Ramirez",
          email: "orders@vanguard.example",
          phone: "+1-800-555-0411",
          mobile: null,
          website: null,
          taxId: null,
          paymentTerms: "Net 30",
          leadTimeDays: 5,
          currency: null,
          notes: null,
          status: "ACTIVE",
          primaryCity: "Cleveland",
          primaryCountry: "United States",
          addressCount: 0,
          purchaseCount: 1,
          productCount: 1,
          archivedAt: null,
          createdAt: "2026-11-20T00:00:00.000Z",
          updatedAt: "2026-11-26T00:00:00.000Z",
          addresses: [],
          purchases: [
            {
              id: "po_1",
              reference: "PO-NS-410",
              status: "RECEIVED",
              orderDate: "2026-11-10T00:00:00.000Z",
              expectedDate: null,
              receivedDate: "2026-11-15T00:00:00.000Z",
              itemCount: 120,
              totalAmount: 3840,
              currency: "USD",
              branchName: null,
              notes: null,
            },
          ],
          suppliedProducts: [
            {
              id: "prod_1",
              sku: "NS-GLV-50L",
              name: "Safety Gloves",
              purchasePrice: 14.5,
              status: "ACTIVE",
            },
          ],
          purchaseSummary: {
            totalCount: 1,
            totalSpend: 3840,
            openOrdersCount: 0,
            lastOrderDate: "2026-11-10T00:00:00.000Z",
          },
          auditLogs: [],
        }}
        canWrite
        canArchive
      />
    );

    expect(screen.getByText("PO-NS-410")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Safety Gloves" })).toBeInTheDocument();
  });

  it("surfaces duplicate SKU 409 error in ProductForm and toggles stock tracking settings", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({
        error: 'SKU "NS-100" already exists in this company.',
        code: "SKU_ALREADY_EXISTS",
        issues: {
          sku: ['SKU "NS-100" is already assigned to another product.'],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ProductForm
        mode="create"
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        metadata={{
          categories: [{ id: "cat_1", name: "Safety Gear", description: null }],
          units: [{ id: "unit_1", code: "BOX", name: "Box" }],
          suppliers: [],
        }}
      />
    );

    await user.type(screen.getByLabelText(/product name/i), "Safety Gloves");
    await user.type(screen.getByLabelText(/^sku/i), "NS-100");
    await user.click(screen.getByRole("button", { name: /create product/i }));

    await waitFor(() => {
      expect(
        screen.getByText('SKU "NS-100" is already assigned to another product.')
      ).toBeInTheDocument();
    });

    // Toggling off inventory tracking hides reorder threshold inputs
    expect(screen.getByLabelText(/reorder point/i)).toBeInTheDocument();
    await user.click(screen.getByLabelText(/track inventory quantities/i));
    expect(screen.queryByLabelText(/reorder point/i)).not.toBeInTheDocument();

    cleanup();

    render(
      <ProductListView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        items={[
          {
            id: "prod_1",
            companyId: "comp_1",
            sku: "NS-GLV-50L",
            barcode: "8901001001011",
            name: "Safety Gloves",
            categoryId: "cat_1",
            categoryName: "Safety Gear",
            unitId: "unit_1",
            unitCode: "BOX",
            unitName: "Box",
            preferredSupplierId: null,
            preferredSupplierName: null,
            purchasePrice: 14.5,
            sellingPrice: 24.99,
            taxRate: 8.25,
            trackInventory: true,
            allowBackorder: false,
            reorderPoint: 40,
            reorderQuantity: 100,
            minStockLevel: 25,
            maxStockLevel: 400,
            status: "ACTIVE",
            archivedAt: null,
            createdAt: "2026-11-20T00:00:00.000Z",
            updatedAt: "2026-11-26T00:00:00.000Z",
          },
        ]}
        categories={[{ id: "cat_1", name: "Safety Gear", description: null }]}
        pagination={{
          page: 1,
          pageSize: 10,
          total: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        }}
        summary={{ total: 1, active: 1, inactive: 0, archived: 0, trackedCount: 1 }}
        currentFilters={{
          search: "",
          status: "non_archived",
          categoryId: "ALL",
          trackInventory: "ALL",
          sortBy: "createdAt",
          sortDir: "desc",
        }}
        canWrite
        canArchive
      />
    );
    expect(screen.getByText("NS-GLV-50L")).toBeInTheDocument();
    expect(screen.getByText("8.25%")).toBeInTheDocument();

    cleanup();

    render(
      <ProductDetailView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        product={{
          id: "prod_1",
          companyId: "comp_1",
          sku: "NS-GLV-50L",
          barcode: "8901001001011",
          name: "Safety Gloves",
          description: "Puncture resistant",
          categoryId: "cat_1",
          categoryName: "Safety Gear",
          unitId: "unit_1",
          unitCode: "BOX",
          unitName: "Box",
          preferredSupplierId: null,
          preferredSupplierName: null,
          purchasePrice: 14.5,
          sellingPrice: 24.99,
          taxRate: 8.25,
          trackInventory: true,
          allowBackorder: false,
          reorderPoint: 40,
          reorderQuantity: 100,
          minStockLevel: 25,
          maxStockLevel: 400,
          status: "ACTIVE",
          archivedAt: null,
          createdAt: "2026-11-20T00:00:00.000Z",
          updatedAt: "2026-11-26T00:00:00.000Z",
          auditLogs: [],
        }}
        canWrite
        canArchive
      />
    );

    expect(screen.getByText("Inventory Tracked")).toBeInTheDocument();
    expect(screen.getByText("40 BOX")).toBeInTheDocument();
  });
});

// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LowStockAlertsView } from "@/components/modules/inventory/low-stock-alerts-view";
import { StockAdjustmentDialog } from "@/components/modules/inventory/stock-adjustment-dialog";
import { StockLevelsView } from "@/components/modules/inventory/stock-levels-view";
import { StockMovementsView } from "@/components/modules/inventory/stock-movements-view";
import { StockReportsView } from "@/components/modules/inventory/stock-reports-view";
import { StockTransfersView } from "@/components/modules/inventory/stock-transfers-view";
import type { InventoryMetadataDTO } from "@/services/inventory.service";

const pushMock = vi.fn();
const refreshMock = vi.fn();
let mockPathname = "/inventory";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(),
}));

const SAMPLE_METADATA: InventoryMetadataDTO = {
  allowNegativeStock: false,
  warehouses: [
    {
      id: "wh_hq",
      name: "Chicago HQ",
      code: "HQ",
      city: "Chicago",
      country: "United States",
      isHeadquarters: true,
      isWarehouse: true,
      isActive: true,
    },
    {
      id: "wh_east",
      name: "East Fulfillment",
      code: "EAST",
      city: "Newark",
      country: "United States",
      isHeadquarters: false,
      isWarehouse: true,
      isActive: true,
    },
  ],
  categories: [{ id: "cat_1", name: "Safety Gear" }],
  products: [
    {
      id: "prod_1",
      sku: "NS-GLV-50L",
      name: "Industrial Nitrile Safety Gloves",
      unitCode: "BOX",
      purchasePrice: 14.5,
      reorderPoint: 40,
      minStockLevel: 25,
      status: "ACTIVE",
      balancesByWarehouse: { wh_hq: 120, wh_east: 15 },
      openingStockWarehouses: ["wh_hq", "wh_east"],
    },
  ],
};

describe("Inventory module UI views and dialogs", () => {
  beforeEach(() => {
    pushMock.mockReset();
    refreshMock.mockReset();
    mockPathname = "/inventory";
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders StockLevelsView with valuation KPIs, pagination, and enforces RBAC button visibility", async () => {
    const user = userEvent.setup();

    render(
      <StockLevelsView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        items={[
          {
            id: "bal_1",
            productId: "prod_1",
            sku: "NS-GLV-50L",
            barcode: "8901001001011",
            productName: "Industrial Nitrile Safety Gloves",
            productStatus: "ACTIVE",
            categoryId: "cat_1",
            categoryName: "Safety Gear",
            unitCode: "BOX",
            warehouseId: "wh_hq",
            warehouseCode: "HQ",
            warehouseName: "Chicago HQ",
            quantityOnHand: 120,
            averageCost: 14.5,
            totalValue: 1740,
            reorderPoint: 40,
            minStockLevel: 25,
            maxStockLevel: 400,
            stockStatus: "IN_STOCK",
            lastMovementAt: "2026-11-26T10:00:00.000Z",
            updatedAt: "2026-11-26T10:00:00.000Z",
          },
        ]}
        pagination={{
          page: 1,
          pageSize: 10,
          total: 15,
          totalPages: 2,
          hasNextPage: true,
          hasPreviousPage: false,
        }}
        summary={{
          totalBalanceRows: 15,
          distinctSkusInStock: 9,
          totalUnitsOnHand: 640,
          totalValuation: 18450,
          lowStockCount: 2,
          outOfStockCount: 1,
          negativeStockCount: 0,
          uninitializedTrackedProducts: 0,
        }}
        allowNegativeStock={false}
        metadata={SAMPLE_METADATA}
        alertCount={3}
        currentFilters={{
          search: "",
          warehouseId: "ALL",
          categoryId: "ALL",
          stockStatus: "ALL",
          sortBy: "productName",
          sortDir: "asc",
        }}
        canAdjustInventory
        canTransferInventory
      />
    );

    expect(screen.getByText("$18,450.00")).toBeInTheDocument();
    expect(screen.getByText("Industrial Nitrile Safety Gloves")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /opening stock/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /transfer stock/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /next page/i }));
    expect(pushMock).toHaveBeenCalledWith("/inventory?page=2");

    cleanup();

    // Staff read-only view hides adjustment & transfer mutation buttons
    render(
      <StockLevelsView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        items={[]}
        pagination={{
          page: 1,
          pageSize: 10,
          total: 0,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        }}
        summary={{
          totalBalanceRows: 0,
          distinctSkusInStock: 0,
          totalUnitsOnHand: 0,
          totalValuation: 0,
          lowStockCount: 0,
          outOfStockCount: 0,
          negativeStockCount: 0,
          uninitializedTrackedProducts: 0,
        }}
        allowNegativeStock={false}
        metadata={SAMPLE_METADATA}
        alertCount={0}
        currentFilters={{
          search: "",
          warehouseId: "ALL",
          categoryId: "ALL",
          stockStatus: "ALL",
          sortBy: "productName",
          sortDir: "asc",
        }}
        canAdjustInventory={false}
        canTransferInventory={false}
      />
    );

    expect(
      screen.queryByRole("button", { name: /opening stock/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /transfer stock/i })
    ).not.toBeInTheDocument();
  });

  it("validates mandatory reason and surfaces 409 server error in StockAdjustmentDialog", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({
        error: "Insufficient stock in East Fulfillment.",
        code: "INSUFFICIENT_STOCK",
        issues: {
          quantity: ["Only 15 available in EAST. Negative stock is disabled."],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <StockAdjustmentDialog
        open
        onOpenChange={vi.fn()}
        companyCurrency="USD"
        metadata={SAMPLE_METADATA}
        initialValues={{
          adjustmentType: "DECREASE",
          warehouseId: "wh_east",
          productId: "prod_1",
        }}
      />
    );

    // Submit without reason -> client validation error
    await user.click(screen.getByRole("button", { name: /record adjustment/i }));
    expect(await screen.findByText(/reason is required/i)).toBeInTheDocument();

    // Fill reason and submit -> hits mocked 409 server error
    await user.type(screen.getByLabelText(/adjustment reason/i), "Cycle count variance");
    await user.click(screen.getByRole("button", { name: /record adjustment/i }));

    await waitFor(() => {
      expect(screen.getByText(/Only 15 available in EAST/i)).toBeInTheDocument();
    });
  });

  it("renders Movement History, Transfers, Low-Stock Alerts, and Reports views", () => {
    mockPathname = "/inventory/movements";
    render(
      <StockMovementsView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        items={[
          {
            id: "mov_1",
            productId: "prod_1",
            sku: "NS-GLV-50L",
            productName: "Industrial Nitrile Safety Gloves",
            unitCode: "BOX",
            warehouseId: "wh_hq",
            warehouseCode: "HQ",
            warehouseName: "Chicago HQ",
            movementType: "OPENING_STOCK",
            quantity: 120,
            quantityDelta: 120,
            quantityBefore: 0,
            quantityAfter: 120,
            unitCost: 14.5,
            totalCost: 1740,
            referenceNumber: "OPN-NS-001",
            reason: "Initial count",
            notes: null,
            adjustmentId: "adj_1",
            transferId: null,
            actorName: "Elena Vance",
            actorEmail: "owner@northstar.demo",
            occurredAt: "2026-11-26T09:00:00.000Z",
            createdAt: "2026-11-26T09:00:00.000Z",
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
        summary={{
          totalMovements: 1,
          inboundMovements: 1,
          outboundMovements: 0,
          totalInboundUnits: 120,
          totalOutboundUnits: 0,
        }}
        metadata={SAMPLE_METADATA}
        alertCount={1}
        currentFilters={{
          search: "",
          warehouseId: "ALL",
          productId: "ALL",
          movementType: "ALL",
          dateFrom: "",
          dateTo: "",
          sortBy: "occurredAt",
          sortDir: "desc",
        }}
        canAdjustInventory
      />
    );
    expect(screen.getByText("OPN-NS-001")).toBeInTheDocument();
    expect(screen.getByText("Initial count")).toBeInTheDocument();

    cleanup();
    mockPathname = "/inventory/transfers";
    render(
      <StockTransfersView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        items={[
          {
            id: "trf_1",
            referenceNumber: "TRF-NS-1001",
            sourceWarehouseId: "wh_hq",
            sourceWarehouseCode: "HQ",
            sourceWarehouseName: "Chicago HQ",
            destinationWarehouseId: "wh_east",
            destinationWarehouseCode: "EAST",
            destinationWarehouseName: "East Fulfillment",
            status: "COMPLETED",
            reason: "Rebalance inventory",
            notes: null,
            actorName: "Elena Vance",
            actorEmail: "owner@northstar.demo",
            transferredAt: "2026-11-26T10:00:00.000Z",
            createdAt: "2026-11-26T10:00:00.000Z",
            itemCount: 1,
            totalQuantity: 15,
            totalValue: 217.5,
            items: [
              {
                id: "ti_1",
                productId: "prod_1",
                sku: "NS-GLV-50L",
                productName: "Industrial Nitrile Safety Gloves",
                unitCode: "BOX",
                quantity: 15,
                unitCost: 14.5,
                totalCost: 217.5,
              },
            ],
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
        summary={{
          totalTransfers: 1,
          totalUnitsTransferred: 15,
          totalValueTransferred: 217.5,
        }}
        metadata={SAMPLE_METADATA}
        alertCount={1}
        currentFilters={{
          search: "",
          warehouseId: "ALL",
          sortBy: "transferredAt",
          sortDir: "desc",
        }}
        canTransferInventory
      />
    );
    expect(screen.getByText("TRF-NS-1001")).toBeInTheDocument();

    cleanup();
    mockPathname = "/inventory/alerts";
    render(
      <LowStockAlertsView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        items={[
          {
            alertKey: "prod_1:wh_east",
            productId: "prod_1",
            sku: "NS-GLV-50L",
            productName: "Industrial Nitrile Safety Gloves",
            categoryName: "Safety Gear",
            unitCode: "BOX",
            warehouseId: "wh_east",
            warehouseCode: "EAST",
            warehouseName: "East Fulfillment",
            quantityOnHand: 15,
            reorderPoint: 40,
            minStockLevel: 25,
            reorderQuantity: 100,
            shortageQty: 25,
            suggestedOrderQty: 100,
            purchasePrice: 14.5,
            estimatedReplenishmentCost: 1450,
            preferredSupplierId: null,
            preferredSupplierName: null,
            severity: "LOW_STOCK",
            isUninitialized: false,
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
        summary={{
          totalAlerts: 1,
          lowStockAlerts: 1,
          outOfStockAlerts: 0,
          negativeStockAlerts: 0,
          estimatedTotalReplenishmentCost: 1450,
        }}
        metadata={SAMPLE_METADATA}
        currentFilters={{
          search: "",
          warehouseId: "ALL",
          severity: "ALL",
          sortBy: "shortage",
          sortDir: "desc",
        }}
        canAdjustInventory
      />
    );
    expect(screen.getByRole("button", { name: /restock/i })).toBeInTheDocument();

    cleanup();
    mockPathname = "/inventory/reports";
    render(
      <StockReportsView
        companyName="Northstar Supply Co."
        companyCurrency="USD"
        report={{
          dateFrom: null,
          dateTo: null,
          summary: {
            totalMovements: 4,
            totalInboundQty: 135,
            totalInboundValue: 1957.5,
            totalOutboundQty: 15,
            totalOutboundValue: 217.5,
            netQtyChange: 120,
            currentUnitsOnHand: 120,
            currentInventoryValue: 1740,
          },
          movementBreakdown: [
            {
              movementType: "OPENING_STOCK",
              count: 1,
              totalQuantity: 120,
              totalCost: 1740,
            },
          ],
          warehouseBreakdown: [],
          items: [
            {
              productId: "prod_1",
              sku: "NS-GLV-50L",
              productName: "Industrial Nitrile Safety Gloves",
              categoryName: "Safety Gear",
              unitCode: "BOX",
              openingQty: 0,
              inboundQty: 135,
              outboundQty: 15,
              netChange: 120,
              closingQty: 120,
              averageCost: 14.5,
              closingValue: 1740,
            },
          ],
          pagination: {
            page: 1,
            pageSize: 10,
            total: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        }}
        metadata={SAMPLE_METADATA}
        alertCount={1}
        currentFilters={{
          search: "",
          warehouseId: "ALL",
          dateFrom: "",
          dateTo: "",
          sortBy: "closingValue",
          sortDir: "desc",
        }}
      />
    );
    expect(screen.getByRole("link", { name: /export csv/i })).toHaveAttribute(
      "href",
      "/api/inventory/reports?format=csv"
    );
  });
});

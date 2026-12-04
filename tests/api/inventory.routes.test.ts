import { beforeEach, describe, expect, it, vi } from "vitest";
import { TenantAuthorizationError } from "@/lib/auth/tenant";
import { InventoryServiceError } from "@/services/inventory.service";

const tenantMocks = vi.hoisted(() => ({
  requireApiCompanyPermission: vi.fn(),
}));

const inventoryMocks = vi.hoisted(() => ({
  listStockBalances: vi.fn(),
  recordStockAdjustment: vi.fn(),
  listStockMovements: vi.fn(),
  listStockTransfers: vi.fn(),
  createStockTransfer: vi.fn(),
  listLowStockAlerts: vi.fn(),
  getStockMovementReport: vi.fn(),
  updateInventorySettings: vi.fn(),
}));

vi.mock("@/lib/auth/tenant", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/tenant")>();
  return {
    ...actual,
    requireApiCompanyPermission: tenantMocks.requireApiCompanyPermission,
  };
});

vi.mock("@/services/inventory.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/inventory.service")>();
  return {
    ...actual,
    ...inventoryMocks,
  };
});

import { POST as adjustPost } from "@/app/api/inventory/adjustments/route";
import { GET as alertsGet } from "@/app/api/inventory/alerts/route";
import { GET as movementsGet } from "@/app/api/inventory/movements/route";
import { GET as reportsGet } from "@/app/api/inventory/reports/route";
import { PATCH as settingsPatch } from "@/app/api/inventory/settings/route";
import { GET as stockGet } from "@/app/api/inventory/stock/route";
import {
  GET as transfersGet,
  POST as transfersPost,
} from "@/app/api/inventory/transfers/route";

describe("Inventory API route handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces authentication and tenant isolation on GET /api/inventory/stock", async () => {
    tenantMocks.requireApiCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError("UNAUTHORIZED", "Authentication required.", 401)
    );
    const unauthRes = await stockGet(
      new Request("http://localhost:3000/api/inventory/stock")
    );
    expect(unauthRes.status).toBe(401);

    tenantMocks.requireApiCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError("FORBIDDEN_COMPANY_ACCESS", "Forbidden", 403)
    );
    const crossTenantRes = await stockGet(
      new Request("http://localhost:3000/api/inventory/stock?companyId=comp_other")
    );
    expect(crossTenantRes.status).toBe(403);
    expect(tenantMocks.requireApiCompanyPermission).toHaveBeenCalledWith(
      "operations:read",
      "comp_other"
    );
  });

  it("enforces inventory:adjust permission and maps insufficient stock to 409", async () => {
    tenantMocks.requireApiCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError("FORBIDDEN_PERMISSION", "Forbidden", 403)
    );
    const staffRes = await adjustPost(
      new Request("http://localhost:3000/api/inventory/adjustments", {
        method: "POST",
        body: JSON.stringify({}),
      })
    );
    expect(staffRes.status).toBe(403);
    expect(tenantMocks.requireApiCompanyPermission).toHaveBeenCalledWith(
      "inventory:adjust",
      undefined
    );

    tenantMocks.requireApiCompanyPermission.mockResolvedValueOnce({
      session: { user: { id: "usr_mgr" } },
      membership: { companyId: "comp_a", role: "MANAGER" },
    });
    inventoryMocks.recordStockAdjustment.mockRejectedValueOnce(
      new InventoryServiceError("INSUFFICIENT_STOCK", "Insufficient stock", 409, {
        quantity: ["Only 3 available"],
      })
    );

    const insufficientRes = await adjustPost(
      new Request("http://localhost:3000/api/inventory/adjustments", {
        method: "POST",
        body: JSON.stringify({
          warehouseId: "wh_1",
          productId: "prod_1",
          adjustmentType: "DECREASE",
          quantity: 10,
          reason: "Shrinkage",
        }),
      })
    );
    const body = await insufficientRes.json();
    expect(insufficientRes.status).toBe(409);
    expect(body.code).toBe("INSUFFICIENT_STOCK");
    expect(body.issues.quantity).toBeDefined();
  });

  it("creates stock transfers with inventory:transfer permission and lists movements/alerts", async () => {
    tenantMocks.requireApiCompanyPermission.mockResolvedValue({
      session: { user: { id: "usr_mgr" } },
      membership: { companyId: "comp_a", role: "MANAGER" },
    });

    inventoryMocks.createStockTransfer.mockResolvedValueOnce({
      id: "trf_1",
      referenceNumber: "TRF-001",
    });
    const trfRes = await transfersPost(
      new Request("http://localhost:3000/api/inventory/transfers", {
        method: "POST",
        body: JSON.stringify({
          sourceWarehouseId: "wh_1",
          destinationWarehouseId: "wh_2",
          reason: "Rebalance",
          items: [{ productId: "prod_1", quantity: 4 }],
        }),
      })
    );
    expect(trfRes.status).toBe(201);
    expect(tenantMocks.requireApiCompanyPermission).toHaveBeenCalledWith(
      "inventory:transfer",
      undefined
    );

    inventoryMocks.listStockMovements.mockResolvedValueOnce({
      items: [],
      pagination: {},
    });
    const movRes = await movementsGet(
      new Request("http://localhost:3000/api/inventory/movements")
    );
    expect(movRes.status).toBe(200);

    inventoryMocks.listStockTransfers.mockResolvedValueOnce({
      items: [],
      pagination: {},
    });
    const trfListRes = await transfersGet(
      new Request("http://localhost:3000/api/inventory/transfers")
    );
    expect(trfListRes.status).toBe(200);

    inventoryMocks.listLowStockAlerts.mockResolvedValueOnce({
      items: [],
      pagination: {},
    });
    const alertsRes = await alertsGet(
      new Request("http://localhost:3000/api/inventory/alerts")
    );
    expect(alertsRes.status).toBe(200);
  });

  it("exports CSV stock movement reports and enforces company:update on settings", async () => {
    tenantMocks.requireApiCompanyPermission.mockResolvedValueOnce({
      session: { user: { id: "usr_owner" } },
      membership: { companyId: "comp_a", role: "OWNER" },
    });
    inventoryMocks.getStockMovementReport.mockResolvedValueOnce({
      items: [
        {
          sku: "NS-100",
          productName: 'Safety Rack, 72"',
          categoryName: "=SUM(A1:A2)",
          unitCode: "SET",
          openingQty: 5,
          inboundQty: 3,
          outboundQty: 2,
          netChange: 1,
          closingQty: 6,
          averageCost: 100,
          closingValue: 600,
        },
      ],
    });

    const csvRes = await reportsGet(
      new Request("http://localhost:3000/api/inventory/reports?format=csv")
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    expect(csvRes.headers.get("cache-control")).toBe("no-store, private");
    expect(csvRes.headers.get("x-content-type-options")).toBe("nosniff");
    const csvText = await csvRes.text();
    expect(csvText).toContain('"Safety Rack, 72"""');
    expect(csvText).toContain('"\'=SUM(A1:A2)"');

    tenantMocks.requireApiCompanyPermission.mockResolvedValueOnce({
      session: { user: { id: "usr_owner" } },
      membership: { companyId: "comp_a", role: "OWNER" },
    });
    inventoryMocks.updateInventorySettings.mockResolvedValueOnce({
      allowNegativeStock: true,
    });
    const patchRes = await settingsPatch(
      new Request("http://localhost:3000/api/inventory/settings", {
        method: "PATCH",
        body: JSON.stringify({ allowNegativeStock: true }),
      })
    );
    expect(patchRes.status).toBe(200);
    expect(tenantMocks.requireApiCompanyPermission).toHaveBeenLastCalledWith(
      "company:update",
      undefined
    );
  });
});

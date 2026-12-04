import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { TenantAuthorizationError } from "@/lib/auth/tenant";

const tenantMocks = vi.hoisted(() => ({
  requireCompanyPermission: vi.fn(),
  requireBranchInCompany: vi.fn(),
  canMemberAccessBranch: vi.fn(),
}));

vi.mock("@/lib/auth/tenant", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/tenant")>();
  return {
    ...actual,
    requireCompanyPermission: tenantMocks.requireCompanyPermission,
    requireBranchInCompany: tenantMocks.requireBranchInCompany,
    canMemberAccessBranch: tenantMocks.canMemberAccessBranch,
  };
});

import {
  computeNextBalanceState,
  computeStockHealthStatus,
  createStockTransfer,
  InventoryServiceError,
  recordStockAdjustment,
} from "@/services/inventory.service";

describe("Inventory service balance math and authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("computes moving weighted average cost and valuations with 4-decimal quantity precision", () => {
    const opening = computeNextBalanceState({
      currentQty: new Prisma.Decimal(0),
      currentAvgCost: new Prisma.Decimal(0),
      delta: new Prisma.Decimal("10.0000"),
      inboundUnitCost: new Prisma.Decimal("14.5000"),
      fallbackCost: new Prisma.Decimal("14.00"),
      allowNegativeStock: false,
    });

    expect(opening.quantityAfter.toString()).toBe("10");
    expect(opening.nextAverageCost.toString()).toBe("14.5");
    expect(opening.nextTotalValue.toString()).toBe("145");

    // Add 5 units @ 17.50 -> (145 + 87.5) / 15 = 15.50
    const addition = computeNextBalanceState({
      currentQty: opening.quantityAfter,
      currentAvgCost: opening.nextAverageCost,
      delta: new Prisma.Decimal("5.0000"),
      inboundUnitCost: new Prisma.Decimal("17.5000"),
      fallbackCost: new Prisma.Decimal("14.00"),
      allowNegativeStock: false,
    });

    expect(addition.quantityAfter.toString()).toBe("15");
    expect(addition.nextAverageCost.toString()).toBe("15.5");
    expect(addition.nextTotalValue.toString()).toBe("232.5");

    // Fractional decimal check (no IEEE-754 float drift)
    const fractional = computeNextBalanceState({
      currentQty: new Prisma.Decimal("0.1"),
      currentAvgCost: new Prisma.Decimal("10"),
      delta: new Prisma.Decimal("0.2"),
      inboundUnitCost: new Prisma.Decimal("10"),
      fallbackCost: new Prisma.Decimal("10"),
      allowNegativeStock: false,
    });
    expect(fractional.quantityAfter.toString()).toBe("0.3");
    expect(fractional.nextTotalValue.toString()).toBe("3");
  });

  it("enforces negative stock blocking unless company allowNegativeStock is enabled", () => {
    expect(() =>
      computeNextBalanceState({
        currentQty: new Prisma.Decimal("5"),
        currentAvgCost: new Prisma.Decimal("12"),
        delta: new Prisma.Decimal("-6"),
        fallbackCost: new Prisma.Decimal("12"),
        allowNegativeStock: false,
        productLabel: "SKU-1",
        warehouseLabel: "HQ",
      })
    ).toThrow(InventoryServiceError);

    const allowed = computeNextBalanceState({
      currentQty: new Prisma.Decimal("5"),
      currentAvgCost: new Prisma.Decimal("12"),
      delta: new Prisma.Decimal("-6"),
      fallbackCost: new Prisma.Decimal("12"),
      allowNegativeStock: true,
    });
    expect(allowed.quantityAfter.toString()).toBe("-1");
    expect(allowed.nextTotalValue.toString()).toBe("-12");
  });

  it("classifies stock health statuses accurately", () => {
    expect(computeStockHealthStatus(-2, 10, 5)).toBe("NEGATIVE");
    expect(computeStockHealthStatus(0, 10, 5)).toBe("OUT_OF_STOCK");
    expect(computeStockHealthStatus(10, 10, 5)).toBe("LOW_STOCK");
    expect(computeStockHealthStatus(8, 5, 10)).toBe("LOW_STOCK");
    expect(computeStockHealthStatus(11, 10, 5)).toBe("IN_STOCK");
    expect(computeStockHealthStatus(1, 0, 0)).toBe("IN_STOCK");
  });

  it("rejects unauthorized staff stock adjustments and transfers before opening a transaction", async () => {
    tenantMocks.requireCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError("FORBIDDEN_PERMISSION", "Forbidden", 403)
    );

    const prisma = { $transaction: vi.fn() } as unknown as PrismaClient;

    await expect(
      recordStockAdjustment(
        "usr_staff",
        "comp_a",
        {
          warehouseId: "wh_1",
          productId: "prod_1",
          adjustmentType: "INCREASE",
          quantity: 5,
          reason: "Unauthorized count",
        },
        prisma
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN_PERMISSION", status: 403 });

    tenantMocks.requireCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError("FORBIDDEN_PERMISSION", "Forbidden", 403)
    );

    await expect(
      createStockTransfer(
        "usr_staff",
        "comp_a",
        {
          sourceWarehouseId: "wh_1",
          destinationWarehouseId: "wh_2",
          reason: "Unauthorized transfer",
          items: [{ productId: "prod_1", quantity: 2 }],
        },
        prisma
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN_PERMISSION", status: 403 });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

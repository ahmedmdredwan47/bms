import { describe, expect, it } from "vitest";
import {
  inventorySettingsSchema,
  lowStockAlertQuerySchema,
  stockAdjustmentInputSchema,
  stockListQuerySchema,
  stockMovementQuerySchema,
  stockReportQuerySchema,
  stockTransferInputSchema,
} from "@/validation/inventory.schema";

describe("Inventory validation schemas", () => {
  it("validates decimal quantities up to 4 places, unit costs, and reasons on adjustments", () => {
    const valid = stockAdjustmentInputSchema.parse({
      warehouseId: "wh_1",
      productId: "prod_1",
      adjustmentType: "OPENING_STOCK",
      quantity: "12.3456",
      unitCost: "19.9925",
      referenceNumber: "opn-001",
      idempotencyKey: "idem-key-1234",
      reason: "Initial warehouse count",
    });

    expect(valid.quantity).toBe(12.3456);
    expect(valid.unitCost).toBe(19.9925);
    expect(valid.referenceNumber).toBe("OPN-001");

    // Reject > 4 decimals
    expect(
      stockAdjustmentInputSchema.safeParse({
        warehouseId: "wh_1",
        productId: "prod_1",
        adjustmentType: "INCREASE",
        quantity: 1.12345,
        reason: "Precision check",
      }).success
    ).toBe(false);

    // Reject zero / negative quantities or missing reason
    expect(
      stockAdjustmentInputSchema.safeParse({
        warehouseId: "wh_1",
        productId: "prod_1",
        adjustmentType: "DECREASE",
        quantity: 0,
        reason: "Zero qty",
      }).success
    ).toBe(false);

    expect(
      stockAdjustmentInputSchema.safeParse({
        warehouseId: "wh_1",
        productId: "prod_1",
        adjustmentType: "INCREASE",
        quantity: 5,
        reason: "no",
      }).success
    ).toBe(false);

    // Reject far-future timestamps
    expect(
      stockAdjustmentInputSchema.safeParse({
        warehouseId: "wh_1",
        productId: "prod_1",
        adjustmentType: "INCREASE",
        quantity: 5,
        reason: "Valid reason",
        occurredAt: new Date(Date.now() + 3600_000).toISOString(),
      }).success
    ).toBe(false);
  });

  it("validates stock transfers and blocks same-warehouse or duplicate-SKU lines", () => {
    const validTransfer = stockTransferInputSchema.parse({
      sourceWarehouseId: "wh_hq",
      destinationWarehouseId: "wh_east",
      reason: "Rebalance east coast stock",
      items: [
        { productId: "prod_1", quantity: 10.5 },
        { productId: "prod_2", quantity: 3 },
      ],
    });
    expect(validTransfer.items).toHaveLength(2);

    // Same source and destination
    expect(
      stockTransferInputSchema.safeParse({
        sourceWarehouseId: "wh_hq",
        destinationWarehouseId: "wh_hq",
        reason: "Self transfer attempt",
        items: [{ productId: "prod_1", quantity: 5 }],
      }).success
    ).toBe(false);

    // Duplicate product lines
    expect(
      stockTransferInputSchema.safeParse({
        sourceWarehouseId: "wh_hq",
        destinationWarehouseId: "wh_east",
        reason: "Duplicate line attempt",
        items: [
          { productId: "prod_1", quantity: 5 },
          { productId: "prod_1", quantity: 2 },
        ],
      }).success
    ).toBe(false);

    // Empty items array
    expect(
      stockTransferInputSchema.safeParse({
        sourceWarehouseId: "wh_hq",
        destinationWarehouseId: "wh_east",
        reason: "Empty transfer",
        items: [],
      }).success
    ).toBe(false);
  });

  it("validates inventory query schemas and settings payload", () => {
    const stockQ = stockListQuerySchema.parse({});
    expect(stockQ.page).toBe(1);
    expect(stockQ.pageSize).toBe(10);
    expect(stockQ.stockStatus).toBe("ALL");

    const movQ = stockMovementQuerySchema.parse({
      movementType: "TRANSFER_OUT",
      dateFrom: "2026-11-01",
      dateTo: "2026-11-30",
    });
    expect(movQ.movementType).toBe("TRANSFER_OUT");
    expect(movQ.dateFrom).toBe("2026-11-01");

    expect(stockMovementQuerySchema.safeParse({ dateFrom: "11/01/2026" }).success).toBe(
      false
    );

    expect(lowStockAlertQuerySchema.parse({}).severity).toBe("ALL");
    expect(stockReportQuerySchema.parse({}).sortBy).toBe("closingValue");
    expect(
      inventorySettingsSchema.parse({ allowNegativeStock: true }).allowNegativeStock
    ).toBe(true);
  });
});

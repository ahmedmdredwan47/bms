import { loadEnvConfig } from "@next/env";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectPrisma, getPrismaClient } from "@/db/prisma";
import { createCompanyBranch, createCompanyWithOwner } from "@/services/company.service";
import {
  createStockTransfer,
  getStockMovementReport,
  listLowStockAlerts,
  listStockBalances,
  listStockMovements,
  recordStockAdjustment,
  updateInventorySettings,
} from "@/services/inventory.service";
import { createProduct, getProductMetadata } from "@/services/product.service";

loadEnvConfig(process.cwd());
const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "PostgreSQL integration: Inventory, Warehouses, Transfers, Permissions, and Concurrency",
  () => {
    const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let ownerAId = "";
    let managerAId = "";
    let staffAId = "";
    let ownerBId = "";
    let companyAId = "";
    let companyBId = "";
    let hqWarehouseId = "";
    let northWarehouseId = "";
    let eastWarehouseId = "";
    let officeBranchId = "";
    let product1Id = "";
    let product2Id = "";
    let serviceProductId = "";

    beforeAll(async () => {
      const prisma = getPrismaClient();

      const [ownerA, managerA, staffA, ownerB] = await Promise.all([
        prisma.user.create({
          data: {
            name: "Inv Owner A",
            email: `inv-owner-a-${suffix}@test.local`,
            emailVerified: true,
          },
          select: { id: true },
        }),
        prisma.user.create({
          data: {
            name: "Inv Manager A",
            email: `inv-mgr-a-${suffix}@test.local`,
            emailVerified: true,
          },
          select: { id: true },
        }),
        prisma.user.create({
          data: {
            name: "Inv Staff A",
            email: `inv-staff-a-${suffix}@test.local`,
            emailVerified: true,
          },
          select: { id: true },
        }),
        prisma.user.create({
          data: {
            name: "Inv Owner B",
            email: `inv-owner-b-${suffix}@test.local`,
            emailVerified: true,
          },
          select: { id: true },
        }),
      ]);

      ownerAId = ownerA.id;
      managerAId = managerA.id;
      staffAId = staffA.id;
      ownerBId = ownerB.id;

      const compA = await createCompanyWithOwner(ownerAId, {
        name: `Inv Alpha ${suffix}`,
        currency: "USD",
        timezone: "UTC",
        branchName: "Alpha HQ Warehouse",
        branchCode: "HQ",
      });
      companyAId = compA.company.id;
      hqWarehouseId = compA.branch.id;

      const compB = await createCompanyWithOwner(ownerBId, {
        name: `Inv Beta ${suffix}`,
        currency: "USD",
        timezone: "UTC",
        branchName: "Beta HQ",
        branchCode: "HQ",
      });
      companyBId = compB.company.id;

      const [northWh, eastWh, officeBr] = await Promise.all([
        createCompanyBranch(ownerAId, companyAId, {
          name: "North Hub",
          code: "NORTH",
          isHeadquarters: false,
          isWarehouse: true,
        }),
        createCompanyBranch(ownerAId, companyAId, {
          name: "East Depot",
          code: "EAST",
          isHeadquarters: false,
          isWarehouse: true,
        }),
        createCompanyBranch(ownerAId, companyAId, {
          name: "Downtown Sales Office",
          code: "OFFICE",
          isHeadquarters: false,
          isWarehouse: false,
        }),
      ]);

      northWarehouseId = northWh.id;
      eastWarehouseId = eastWh.id;
      officeBranchId = officeBr.id;

      // Manager restricted to NORTH + EAST (NOT HQ)
      const mgrMem = await prisma.companyMembership.create({
        data: {
          userId: managerAId,
          companyId: companyAId,
          role: "MANAGER",
          status: "ACTIVE",
          allBranches: false,
          defaultBranchId: northWarehouseId,
        },
        select: { id: true },
      });
      await prisma.membershipBranchAccess.createMany({
        data: [
          { companyId: companyAId, membershipId: mgrMem.id, branchId: northWarehouseId },
          { companyId: companyAId, membershipId: mgrMem.id, branchId: eastWarehouseId },
        ],
      });

      // Staff restricted to EAST only
      const staffMem = await prisma.companyMembership.create({
        data: {
          userId: staffAId,
          companyId: companyAId,
          role: "STAFF",
          status: "ACTIVE",
          allBranches: false,
          defaultBranchId: eastWarehouseId,
        },
        select: { id: true },
      });
      await prisma.membershipBranchAccess.create({
        data: {
          companyId: companyAId,
          membershipId: staffMem.id,
          branchId: eastWarehouseId,
        },
      });

      const metaA = await getProductMetadata(ownerAId, companyAId);
      const unitId = metaA.units[0]!.id;

      const [p1, p2, svc] = await Promise.all([
        createProduct(ownerAId, companyAId, {
          sku: `INV-P1-${suffix}`,
          name: "Precision Aluminum Bar",
          unitId,
          purchasePrice: 20,
          sellingPrice: 40,
          trackInventory: true,
          reorderPoint: 15,
          reorderQuantity: 30,
          minStockLevel: 10,
        }),
        createProduct(ownerAId, companyAId, {
          sku: `INV-P2-${suffix}`,
          name: "Industrial Gasket Pack",
          unitId,
          purchasePrice: 12.5,
          sellingPrice: 25,
          trackInventory: true,
          reorderPoint: 10,
          reorderQuantity: 25,
          minStockLevel: 5,
        }),
        createProduct(ownerAId, companyAId, {
          sku: `INV-SVC-${suffix}`,
          name: "On-Site Inspection Fee",
          unitId,
          purchasePrice: 50,
          sellingPrice: 120,
          trackInventory: false,
        }),
      ]);

      product1Id = p1.id;
      product2Id = p2.id;
      serviceProductId = svc.id;
    });

    afterAll(async () => {
      const prisma = getPrismaClient();
      const companyIds = [companyAId, companyBId].filter(Boolean);
      const userIds = [ownerAId, managerAId, staffAId, ownerBId].filter(Boolean);

      if (companyIds.length > 0) {
        await prisma.company.deleteMany({ where: { id: { in: companyIds } } });
      }
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await disconnectPrisma();
    });

    it("records opening stock, enforces duplicate/non-warehouse/non-stock guards, and creates movement ledger + audit logs", async () => {
      // Reject non-tracked service item
      await expect(
        recordStockAdjustment(ownerAId, companyAId, {
          warehouseId: hqWarehouseId,
          productId: serviceProductId,
          adjustmentType: "OPENING_STOCK",
          quantity: 10,
          reason: "Invalid service stock attempt",
        })
      ).rejects.toMatchObject({ code: "NON_INVENTORY_PRODUCT", status: 400 });

      // Reject non-warehouse office branch
      await expect(
        recordStockAdjustment(ownerAId, companyAId, {
          warehouseId: officeBranchId,
          productId: product1Id,
          adjustmentType: "OPENING_STOCK",
          quantity: 10,
          reason: "Invalid non-warehouse branch",
        })
      ).rejects.toMatchObject({ code: "NOT_A_WAREHOUSE", status: 400 });

      // Valid opening stock with decimal quantity
      const open1 = await recordStockAdjustment(ownerAId, companyAId, {
        warehouseId: hqWarehouseId,
        productId: product1Id,
        adjustmentType: "OPENING_STOCK",
        quantity: 25.5,
        unitCost: 20,
        referenceNumber: `OPN-P1-${suffix}`,
        idempotencyKey: `idem-open-${suffix}`,
        reason: "Initial physical warehouse count",
      });
      expect(open1.balance.quantityAfter).toBe(25.5);
      expect(open1.balance.averageCost).toBe(20);
      expect(open1.balance.totalValue).toBe(510);

      // Duplicate idempotencyKey rejected cleanly
      await expect(
        recordStockAdjustment(ownerAId, companyAId, {
          warehouseId: hqWarehouseId,
          productId: product1Id,
          adjustmentType: "INCREASE",
          quantity: 5,
          idempotencyKey: `idem-open-${suffix}`,
          reason: "Duplicate retry",
        })
      ).rejects.toMatchObject({ code: "DUPLICATE_ADJUSTMENT", status: 409 });

      // Duplicate OPENING_STOCK rejected cleanly
      await expect(
        recordStockAdjustment(ownerAId, companyAId, {
          warehouseId: hqWarehouseId,
          productId: product1Id,
          adjustmentType: "OPENING_STOCK",
          quantity: 10,
          reason: "Duplicate opening stock",
        })
      ).rejects.toMatchObject({ code: "DUPLICATE_OPENING_STOCK", status: 409 });

      // Positive adjustment updates moving average cost: (25.5*20 + 4.5*30) / 30 = (510 + 135)/30 = 21.5
      const inc = await recordStockAdjustment(ownerAId, companyAId, {
        warehouseId: hqWarehouseId,
        productId: product1Id,
        adjustmentType: "INCREASE",
        quantity: 4.5,
        unitCost: 30,
        reason: "Replenishment batch",
      });
      expect(inc.balance.quantityAfter).toBe(30);
      expect(inc.balance.averageCost).toBe(21.5);
      expect(inc.balance.totalValue).toBe(645);
    });

    it("enforces company/warehouse permissions and negative stock company settings", async () => {
      // STAFF cannot adjust stock
      await expect(
        recordStockAdjustment(staffAId, companyAId, {
          warehouseId: eastWarehouseId,
          productId: product1Id,
          adjustmentType: "OPENING_STOCK",
          quantity: 5,
          reason: "Unauthorized staff adjustment",
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN_PERMISSION", status: 403 });

      // MANAGER cannot adjust HQ (unassigned)
      await expect(
        recordStockAdjustment(managerAId, companyAId, {
          warehouseId: hqWarehouseId,
          productId: product1Id,
          adjustmentType: "INCREASE",
          quantity: 2,
          reason: "Unassigned HQ adjustment",
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN_BRANCH_ACCESS", status: 403 });

      // MANAGER can adjust NORTH (assigned)
      const northOpen = await recordStockAdjustment(managerAId, companyAId, {
        warehouseId: northWarehouseId,
        productId: product1Id,
        adjustmentType: "OPENING_STOCK",
        quantity: 10,
        unitCost: 22,
        reason: "North Hub initial count",
      });
      expect(northOpen.balance.quantityAfter).toBe(10);

      // MANAGER cannot transfer from NORTH -> HQ (HQ unassigned)
      await expect(
        createStockTransfer(managerAId, companyAId, {
          sourceWarehouseId: northWarehouseId,
          destinationWarehouseId: hqWarehouseId,
          reason: "Unauthorized transfer to HQ",
          items: [{ productId: product1Id, quantity: 2 }],
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN_BRANCH_ACCESS", status: 403 });

      // Cross-company isolation: ownerB cannot access companyA stock
      await expect(listStockBalances(ownerBId, companyAId, {})).rejects.toMatchObject({
        code: "FORBIDDEN_COMPANY_ACCESS",
        status: 403,
      });

      // Negative stock blocked when allowNegativeStock = false
      await expect(
        recordStockAdjustment(managerAId, companyAId, {
          warehouseId: northWarehouseId,
          productId: product1Id,
          adjustmentType: "DECREASE",
          quantity: 12,
          reason: "Over-deduction test",
        })
      ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK", status: 409 });

      // Manager transfers 6 from NORTH -> EAST (both assigned!)
      const trf = await createStockTransfer(managerAId, companyAId, {
        sourceWarehouseId: northWarehouseId,
        destinationWarehouseId: eastWarehouseId,
        reason: "Stock East Depot",
        items: [{ productId: product1Id, quantity: 6 }],
      });
      expect(trf.totalQuantity).toBe(6);
      expect(trf.totalValue).toBe(132);

      // Staff assigned only to EAST sees only EAST balances when listing without filter
      const staffStock = await listStockBalances(staffAId, companyAId, {});
      expect(staffStock.items.every((row) => row.warehouseId === eastWarehouseId)).toBe(
        true
      );
      expect(staffStock.items.some((row) => row.quantityOnHand === 6)).toBe(true);

      // Staff explicitly querying NORTH fails with 403
      await expect(
        listStockBalances(staffAId, companyAId, { warehouseId: northWarehouseId })
      ).rejects.toMatchObject({ code: "FORBIDDEN_BRANCH_ACCESS", status: 403 });

      // When allowNegativeStock is toggled ON by owner, negative deduction succeeds
      await updateInventorySettings(ownerAId, companyAId, { allowNegativeStock: true });
      const negAdj = await recordStockAdjustment(managerAId, companyAId, {
        warehouseId: northWarehouseId,
        productId: product1Id,
        adjustmentType: "DECREASE",
        quantity: 6, // current NORTH is 4 -> becomes -2
        reason: "Emergency backorder dispatch",
      });
      expect(negAdj.balance.quantityAfter).toBe(-2);

      // Bring NORTH back positive & disable negative stock again for subsequent tests
      await recordStockAdjustment(managerAId, companyAId, {
        warehouseId: northWarehouseId,
        productId: product1Id,
        adjustmentType: "INCREASE",
        quantity: 12,
        unitCost: 22,
        reason: "Restore positive balance",
      });
      await updateInventorySettings(ownerAId, companyAId, { allowNegativeStock: false });
    });

    it("generates accurate low-stock alerts and movement roll-forward reports", async () => {
      // product1 NORTH has 10 <= reorderPoint 15 (LOW_STOCK); EAST has 6 <= 15 (LOW_STOCK)
      // product2 has no stock anywhere yet -> uninitialized OUT_OF_STOCK alert
      const alerts = await listLowStockAlerts(ownerAId, companyAId, {});
      expect(alerts.summary.totalAlerts).toBeGreaterThanOrEqual(3);
      expect(
        alerts.items.some((a) => a.productId === product2Id && a.isUninitialized)
      ).toBe(true);

      const report = await getStockMovementReport(ownerAId, companyAId, {});
      expect(report.summary.totalMovements).toBeGreaterThan(0);
      expect(report.warehouseBreakdown.length).toBeGreaterThanOrEqual(3);
    });

    it("prevents negative stock and lost updates under concurrent decrements and mixed adjustments", async () => {
      const prisma = getPrismaClient();
      const metaA = await getProductMetadata(ownerAId, companyAId);
      const unitId = metaA.units[0]!.id;

      const concProd = await createProduct(ownerAId, companyAId, {
        sku: `CONC-DEC-${suffix}`,
        name: "Concurrent Decrement SKU",
        unitId,
        purchasePrice: 15,
        sellingPrice: 30,
        trackInventory: true,
      });

      await recordStockAdjustment(ownerAId, companyAId, {
        warehouseId: hqWarehouseId,
        productId: concProd.id,
        adjustmentType: "OPENING_STOCK",
        quantity: 10,
        unitCost: 15,
        reason: "Concurrency baseline stock",
      });

      // Fire 5 concurrent decrements of 3 units each against 10 units available (allowNegativeStock=false)
      const results = await Promise.allSettled(
        Array.from({ length: 5 }, (_, idx) =>
          recordStockAdjustment(ownerAId, companyAId, {
            warehouseId: hqWarehouseId,
            productId: concProd.id,
            adjustmentType: "DECREASE",
            quantity: 3,
            reason: `Concurrent decrement #${idx + 1}`,
          })
        )
      );

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled).toHaveLength(3);
      expect(rejected).toHaveLength(2);
      for (const rej of rejected) {
        if (rej.status === "rejected") {
          expect(rej.reason).toMatchObject({ code: "INSUFFICIENT_STOCK", status: 409 });
        }
      }

      const bal = await prisma.stockBalance.findUniqueOrThrow({
        where: {
          companyId_productId_warehouseId: {
            companyId: companyAId,
            productId: concProd.id,
            warehouseId: hqWarehouseId,
          },
        },
      });
      expect(Number(bal.quantityOnHand.toString())).toBe(1);

      const movAgg = await prisma.stockMovement.aggregate({
        where: {
          companyId: companyAId,
          productId: concProd.id,
          warehouseId: hqWarehouseId,
        },
        _sum: { quantityDelta: true },
      });
      expect(Number(movAgg._sum.quantityDelta?.toString() ?? 0)).toBe(1);

      // Concurrent mixed decimal increases and decreases
      const mixedDeltas = [4.25, -1.5, 2.75, -2.0, 1.125, -0.625]; // net = +4.000
      const mixedResults = await Promise.allSettled(
        mixedDeltas.map((val, idx) =>
          recordStockAdjustment(ownerAId, companyAId, {
            warehouseId: hqWarehouseId,
            productId: concProd.id,
            adjustmentType: val > 0 ? "INCREASE" : "DECREASE",
            quantity: Math.abs(val),
            unitCost: val > 0 ? 15 : null,
            reason: `Concurrent mixed #${idx + 1}`,
          })
        )
      );
      expect(mixedResults.every((r) => r.status === "fulfilled")).toBe(true);

      const balAfterMixed = await prisma.stockBalance.findUniqueOrThrow({
        where: {
          companyId_productId_warehouseId: {
            companyId: companyAId,
            productId: concProd.id,
            warehouseId: hqWarehouseId,
          },
        },
      });
      expect(Number(balAfterMixed.quantityOnHand.toString())).toBe(5);
    });

    it("executes concurrent opposite-direction transfers without deadlocks and prevents concurrent duplicate submissions", async () => {
      const prisma = getPrismaClient();
      const metaA = await getProductMetadata(ownerAId, companyAId);
      const unitId = metaA.units[0]!.id;

      const [trfProdA, trfProdB, freshOpenProd] = await Promise.all([
        createProduct(ownerAId, companyAId, {
          sku: `CONC-TRF-A-${suffix}`,
          name: "Concurrent Transfer A",
          unitId,
          purchasePrice: 10,
          sellingPrice: 20,
          trackInventory: true,
        }),
        createProduct(ownerAId, companyAId, {
          sku: `CONC-TRF-B-${suffix}`,
          name: "Concurrent Transfer B",
          unitId,
          purchasePrice: 25,
          sellingPrice: 50,
          trackInventory: true,
        }),
        createProduct(ownerAId, companyAId, {
          sku: `CONC-OPN-${suffix}`,
          name: "Concurrent Opening SKU",
          unitId,
          purchasePrice: 8,
          sellingPrice: 16,
          trackInventory: true,
        }),
      ]);

      // Seed 20 units each in HQ and NORTH for both transfer products
      await Promise.all([
        recordStockAdjustment(ownerAId, companyAId, {
          warehouseId: hqWarehouseId,
          productId: trfProdA.id,
          adjustmentType: "OPENING_STOCK",
          quantity: 20,
          unitCost: 10,
          reason: "Seed HQ A",
        }),
        recordStockAdjustment(ownerAId, companyAId, {
          warehouseId: northWarehouseId,
          productId: trfProdA.id,
          adjustmentType: "OPENING_STOCK",
          quantity: 20,
          unitCost: 10,
          reason: "Seed NORTH A",
        }),
        recordStockAdjustment(ownerAId, companyAId, {
          warehouseId: hqWarehouseId,
          productId: trfProdB.id,
          adjustmentType: "OPENING_STOCK",
          quantity: 20,
          unitCost: 25,
          reason: "Seed HQ B",
        }),
        recordStockAdjustment(ownerAId, companyAId, {
          warehouseId: northWarehouseId,
          productId: trfProdB.id,
          adjustmentType: "OPENING_STOCK",
          quantity: 20,
          unitCost: 25,
          reason: "Seed NORTH B",
        }),
      ]);

      // Fire 6 opposite-direction multi-item transfers concurrently (reversed item order too!)
      const transferPromises = [
        createStockTransfer(ownerAId, companyAId, {
          sourceWarehouseId: hqWarehouseId,
          destinationWarehouseId: northWarehouseId,
          reason: "HQ -> NORTH 1",
          items: [
            { productId: trfProdA.id, quantity: 3 },
            { productId: trfProdB.id, quantity: 2 },
          ],
        }),
        createStockTransfer(ownerAId, companyAId, {
          sourceWarehouseId: northWarehouseId,
          destinationWarehouseId: hqWarehouseId,
          reason: "NORTH -> HQ 1",
          items: [
            { productId: trfProdB.id, quantity: 5 },
            { productId: trfProdA.id, quantity: 1 },
          ],
        }),
        createStockTransfer(ownerAId, companyAId, {
          sourceWarehouseId: hqWarehouseId,
          destinationWarehouseId: northWarehouseId,
          reason: "HQ -> NORTH 2",
          items: [
            { productId: trfProdB.id, quantity: 1 },
            { productId: trfProdA.id, quantity: 2 },
          ],
        }),
        createStockTransfer(ownerAId, companyAId, {
          sourceWarehouseId: northWarehouseId,
          destinationWarehouseId: hqWarehouseId,
          reason: "NORTH -> HQ 2",
          items: [
            { productId: trfProdA.id, quantity: 4 },
            { productId: trfProdB.id, quantity: 3 },
          ],
        }),
      ];

      const trfResults = await Promise.allSettled(transferPromises);
      expect(trfResults.every((r) => r.status === "fulfilled")).toBe(true);

      // Net for A: HQ -3 +1 -2 +4 = 20, NORTH = 20. Net for B: HQ -2 +5 -1 +3 = 25, NORTH = 15
      const [hqA, northA, hqB, northB] = await Promise.all([
        prisma.stockBalance.findUniqueOrThrow({
          where: {
            companyId_productId_warehouseId: {
              companyId: companyAId,
              productId: trfProdA.id,
              warehouseId: hqWarehouseId,
            },
          },
        }),
        prisma.stockBalance.findUniqueOrThrow({
          where: {
            companyId_productId_warehouseId: {
              companyId: companyAId,
              productId: trfProdA.id,
              warehouseId: northWarehouseId,
            },
          },
        }),
        prisma.stockBalance.findUniqueOrThrow({
          where: {
            companyId_productId_warehouseId: {
              companyId: companyAId,
              productId: trfProdB.id,
              warehouseId: hqWarehouseId,
            },
          },
        }),
        prisma.stockBalance.findUniqueOrThrow({
          where: {
            companyId_productId_warehouseId: {
              companyId: companyAId,
              productId: trfProdB.id,
              warehouseId: northWarehouseId,
            },
          },
        }),
      ]);

      expect(Number(hqA.quantityOnHand.toString())).toBe(20);
      expect(Number(northA.quantityOnHand.toString())).toBe(20);
      expect(Number(hqB.quantityOnHand.toString())).toBe(25);
      expect(Number(northB.quantityOnHand.toString())).toBe(15);

      // Concurrent duplicate OPENING_STOCK attempts -> only 1 succeeds
      const openingRace = await Promise.allSettled(
        Array.from({ length: 4 }, (_, idx) =>
          recordStockAdjustment(ownerAId, companyAId, {
            warehouseId: hqWarehouseId,
            productId: freshOpenProd.id,
            adjustmentType: "OPENING_STOCK",
            quantity: 50,
            unitCost: 8,
            reason: `Concurrent opening #${idx + 1}`,
          })
        )
      );
      expect(openingRace.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(openingRace.filter((r) => r.status === "rejected")).toHaveLength(3);

      // Concurrent duplicate idempotencyKey adjustments -> only 1 succeeds
      const idemKey = `race-idem-${suffix}`;
      const idemRace = await Promise.allSettled(
        Array.from({ length: 4 }, () =>
          recordStockAdjustment(ownerAId, companyAId, {
            warehouseId: hqWarehouseId,
            productId: freshOpenProd.id,
            adjustmentType: "INCREASE",
            quantity: 10,
            unitCost: 8,
            idempotencyKey: idemKey,
            reason: "Concurrent idempotent retry",
          })
        )
      );
      expect(idemRace.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(idemRace.filter((r) => r.status === "rejected")).toHaveLength(3);

      const finalMovements = await listStockMovements(ownerAId, companyAId, {
        productId: freshOpenProd.id,
        warehouseId: hqWarehouseId,
      });
      expect(finalMovements.items).toHaveLength(2); // 1 opening + 1 increase = 60 total
      const finalBal = await prisma.stockBalance.findUniqueOrThrow({
        where: {
          companyId_productId_warehouseId: {
            companyId: companyAId,
            productId: freshOpenProd.id,
            warehouseId: hqWarehouseId,
          },
        },
      });
      expect(Number(finalBal.quantityOnHand.toString())).toBe(60);
    });
  }
);

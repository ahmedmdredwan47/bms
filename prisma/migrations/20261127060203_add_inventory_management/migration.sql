-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('OPENING_STOCK', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'TRANSFER_IN', 'TRANSFER_OUT', 'PURCHASE_RECEIPT', 'SALE_OUT', 'RETURN_IN');

-- CreateEnum
CREATE TYPE "StockAdjustmentType" AS ENUM ('OPENING_STOCK', 'INCREASE', 'DECREASE');

-- CreateEnum
CREATE TYPE "StockTransferStatus" AS ENUM ('COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "isWarehouse" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "allowNegativeStock" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "stock_balances" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "quantityOnHand" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "averageCost" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "totalValue" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "lastMovementAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustments" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "adjustmentType" "StockAdjustmentType" NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "totalCost" DECIMAL(16,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "sourceWarehouseId" TEXT NOT NULL,
    "destinationWarehouseId" TEXT NOT NULL,
    "status" "StockTransferStatus" NOT NULL DEFAULT 'COMPLETED',
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "transferredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_items" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "transferId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "totalCost" DECIMAL(16,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_transfer_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "movementType" "StockMovementType" NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "quantityDelta" DECIMAL(14,4) NOT NULL,
    "quantityBefore" DECIMAL(14,4) NOT NULL,
    "quantityAfter" DECIMAL(14,4) NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "totalCost" DECIMAL(16,2) NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "adjustmentId" TEXT,
    "transferId" TEXT,
    "createdById" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_balances_companyId_warehouseId_idx" ON "stock_balances"("companyId", "warehouseId");

-- CreateIndex
CREATE INDEX "stock_balances_companyId_productId_idx" ON "stock_balances"("companyId", "productId");

-- CreateIndex
CREATE INDEX "stock_balances_companyId_quantityOnHand_idx" ON "stock_balances"("companyId", "quantityOnHand");

-- CreateIndex
CREATE INDEX "stock_balances_companyId_lastMovementAt_idx" ON "stock_balances"("companyId", "lastMovementAt");

-- CreateIndex
CREATE UNIQUE INDEX "stock_balances_id_companyId_key" ON "stock_balances"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_balances_companyId_productId_warehouseId_key" ON "stock_balances"("companyId", "productId", "warehouseId");

-- CreateIndex
CREATE INDEX "stock_adjustments_companyId_warehouseId_occurredAt_idx" ON "stock_adjustments"("companyId", "warehouseId", "occurredAt");

-- CreateIndex
CREATE INDEX "stock_adjustments_companyId_productId_occurredAt_idx" ON "stock_adjustments"("companyId", "productId", "occurredAt");

-- CreateIndex
CREATE INDEX "stock_adjustments_companyId_adjustmentType_occurredAt_idx" ON "stock_adjustments"("companyId", "adjustmentType", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_id_companyId_key" ON "stock_adjustments"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_companyId_referenceNumber_key" ON "stock_adjustments"("companyId", "referenceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_companyId_idempotencyKey_key" ON "stock_adjustments"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "stock_transfers_companyId_sourceWarehouseId_transferredAt_idx" ON "stock_transfers"("companyId", "sourceWarehouseId", "transferredAt");

-- CreateIndex
CREATE INDEX "stock_transfers_companyId_destinationWarehouseId_transferre_idx" ON "stock_transfers"("companyId", "destinationWarehouseId", "transferredAt");

-- CreateIndex
CREATE INDEX "stock_transfers_companyId_transferredAt_idx" ON "stock_transfers"("companyId", "transferredAt");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_id_companyId_key" ON "stock_transfers"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_companyId_referenceNumber_key" ON "stock_transfers"("companyId", "referenceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_companyId_idempotencyKey_key" ON "stock_transfers"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "stock_transfer_items_companyId_transferId_idx" ON "stock_transfer_items"("companyId", "transferId");

-- CreateIndex
CREATE INDEX "stock_transfer_items_companyId_productId_idx" ON "stock_transfer_items"("companyId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_items_transferId_productId_key" ON "stock_transfer_items"("transferId", "productId");

-- CreateIndex
CREATE INDEX "stock_movements_companyId_occurredAt_idx" ON "stock_movements"("companyId", "occurredAt");

-- CreateIndex
CREATE INDEX "stock_movements_companyId_warehouseId_occurredAt_idx" ON "stock_movements"("companyId", "warehouseId", "occurredAt");

-- CreateIndex
CREATE INDEX "stock_movements_companyId_productId_occurredAt_idx" ON "stock_movements"("companyId", "productId", "occurredAt");

-- CreateIndex
CREATE INDEX "stock_movements_companyId_movementType_occurredAt_idx" ON "stock_movements"("companyId", "movementType", "occurredAt");

-- CreateIndex
CREATE INDEX "stock_movements_companyId_referenceNumber_idx" ON "stock_movements"("companyId", "referenceNumber");

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_warehouseId_companyId_fkey" FOREIGN KEY ("warehouseId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_warehouseId_companyId_fkey" FOREIGN KEY ("warehouseId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_sourceWarehouseId_companyId_fkey" FOREIGN KEY ("sourceWarehouseId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_destinationWarehouseId_companyId_fkey" FOREIGN KEY ("destinationWarehouseId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_transferId_companyId_fkey" FOREIGN KEY ("transferId", "companyId") REFERENCES "stock_transfers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_warehouseId_companyId_fkey" FOREIGN KEY ("warehouseId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_adjustmentId_companyId_fkey" FOREIGN KEY ("adjustmentId", "companyId") REFERENCES "stock_adjustments"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_transferId_companyId_fkey" FOREIGN KEY ("transferId", "companyId") REFERENCES "stock_transfers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Inventory Integrity Constraints & Partial Unique Indexes
CREATE UNIQUE INDEX "stock_movements_unique_opening_stock_key" ON "stock_movements"("companyId", "productId", "warehouseId") WHERE "movementType" = 'OPENING_STOCK';

ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_average_cost_non_negative" CHECK ("averageCost" >= 0);

ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_unit_cost_non_negative" CHECK ("unitCost" >= 0);
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_reason_non_empty" CHECK (char_length(trim("reason")) >= 3);

ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_distinct_warehouses" CHECK ("sourceWarehouseId" <> "destinationWarehouseId");
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_reason_non_empty" CHECK (char_length(trim("reason")) >= 3);

ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_unit_cost_non_negative" CHECK ("unitCost" >= 0);

ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_delta_nonzero" CHECK ("quantityDelta" <> 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_unit_cost_non_negative" CHECK ("unitCost" >= 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_reason_non_empty" CHECK (char_length(trim("reason")) >= 3);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_balance_math" CHECK ("quantityAfter" = "quantityBefore" + "quantityDelta");

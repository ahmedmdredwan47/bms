import "server-only";

import { randomUUID } from "node:crypto";
import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import { Prisma } from "@/generated/prisma/client";
import { AccountingServiceError } from "@/services/accounting.shared";
import {
  getSystemAccountsMapInTx,
  postSystemJournalEntryInTx,
} from "@/services/accounting-posting.service";
import {
  canMemberAccessBranch,
  requireBranchInCompany,
  requireCompanyPermission,
  TenantAuthorizationError,
  type VerifiedMembershipRecord,
} from "@/lib/auth/tenant";
import {
  computePaginationWindow,
  isPrismaUniqueViolation,
  type PaginationMetaDTO,
} from "@/services/master-data.shared";
import {
  inventorySettingsSchema,
  lowStockAlertQuerySchema,
  stockAdjustmentInputSchema,
  stockListQuerySchema,
  stockMovementQuerySchema,
  stockReportQuerySchema,
  stockTransferInputSchema,
  stockTransferQuerySchema,
  type InventorySettingsInput,
  type LowStockAlertQueryInput,
  type StockAdjustmentInput,
  type StockAdjustmentTypeValue,
  type StockListQueryInput,
  type StockMovementQueryInput,
  type StockMovementTypeValue,
  type StockReportQueryInput,
  type StockStatusFilterValue,
  type StockTransferInput,
  type StockTransferQueryInput,
} from "@/validation/inventory.schema";
import type { ZodType } from "zod";

export type InventoryServiceErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "PRODUCT_NOT_FOUND"
  | "PRODUCT_ARCHIVED"
  | "NON_INVENTORY_PRODUCT"
  | "WAREHOUSE_NOT_FOUND"
  | "WAREHOUSE_INACTIVE"
  | "NOT_A_WAREHOUSE"
  | "SAME_WAREHOUSE_TRANSFER"
  | "INSUFFICIENT_STOCK"
  | "DUPLICATE_ADJUSTMENT"
  | "DUPLICATE_REFERENCE"
  | "DUPLICATE_OPENING_STOCK";

export class InventoryServiceError extends Error {
  readonly code: InventoryServiceErrorCode;
  readonly status: 400 | 404 | 409;
  readonly issues?: Record<string, string[]>;

  constructor(
    code: InventoryServiceErrorCode,
    message: string,
    status: 400 | 404 | 409,
    issues?: Record<string, string[]>
  ) {
    super(message);
    this.name = "InventoryServiceError";
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

export type StockHealthStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" | "NEGATIVE";

export interface WarehouseOptionDTO {
  id: string;
  name: string;
  code: string;
  city: string | null;
  country: string | null;
  isHeadquarters: boolean;
  isWarehouse: boolean;
  isActive: boolean;
}

export interface WarehouseInventorySummaryDTO extends WarehouseOptionDTO {
  skuCount: number;
  totalUnitsOnHand: number;
  totalValuation: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface InventoryProductOptionDTO {
  id: string;
  sku: string;
  name: string;
  unitCode: string | null;
  purchasePrice: number;
  reorderPoint: number;
  minStockLevel: number;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  balancesByWarehouse: Record<string, number>;
  openingStockWarehouses: string[];
}

export interface InventoryMetadataDTO {
  allowNegativeStock: boolean;
  warehouses: WarehouseOptionDTO[];
  categories: Array<{ id: string; name: string }>;
  products: InventoryProductOptionDTO[];
}

export interface StockBalanceRowDTO {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  productName: string;
  productStatus: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  categoryId: string | null;
  categoryName: string | null;
  unitCode: string | null;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  quantityOnHand: number;
  averageCost: number;
  totalValue: number;
  reorderPoint: number;
  minStockLevel: number;
  maxStockLevel: number | null;
  stockStatus: StockHealthStatus;
  lastMovementAt: string | null;
  updatedAt: string;
}

export interface StockSummaryMetricsDTO {
  totalBalanceRows: number;
  distinctSkusInStock: number;
  totalUnitsOnHand: number;
  totalValuation: number;
  lowStockCount: number;
  outOfStockCount: number;
  negativeStockCount: number;
  uninitializedTrackedProducts: number;
}

export interface StockBalanceListResultDTO {
  items: StockBalanceRowDTO[];
  pagination: PaginationMetaDTO;
  summary: StockSummaryMetricsDTO;
  allowNegativeStock: boolean;
}

export interface StockMovementRowDTO {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  unitCode: string | null;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  movementType: StockMovementTypeValue;
  quantity: number;
  quantityDelta: number;
  quantityBefore: number;
  quantityAfter: number;
  unitCost: number;
  totalCost: number;
  referenceNumber: string;
  reason: string;
  notes: string | null;
  adjustmentId: string | null;
  transferId: string | null;
  salesInvoiceId?: string | null;
  goodsReceiptId?: string | null;
  actorName: string | null;
  actorEmail: string | null;
  occurredAt: string;
  createdAt: string;
}

export interface StockMovementSummaryDTO {
  totalMovements: number;
  inboundMovements: number;
  outboundMovements: number;
  totalInboundUnits: number;
  totalOutboundUnits: number;
}

export interface StockMovementListResultDTO {
  items: StockMovementRowDTO[];
  pagination: PaginationMetaDTO;
  summary: StockMovementSummaryDTO;
}

export interface StockTransferItemDTO {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  unitCode: string | null;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export interface StockTransferRowDTO {
  id: string;
  referenceNumber: string;
  sourceWarehouseId: string;
  sourceWarehouseCode: string;
  sourceWarehouseName: string;
  destinationWarehouseId: string;
  destinationWarehouseCode: string;
  destinationWarehouseName: string;
  status: "COMPLETED" | "CANCELLED";
  reason: string;
  notes: string | null;
  actorName: string | null;
  actorEmail: string | null;
  transferredAt: string;
  createdAt: string;
  itemCount: number;
  totalQuantity: number;
  totalValue: number;
  items: StockTransferItemDTO[];
}

export interface StockTransferListResultDTO {
  items: StockTransferRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalTransfers: number;
    totalUnitsTransferred: number;
    totalValueTransferred: number;
  };
}

export interface LowStockAlertRowDTO {
  alertKey: string;
  productId: string;
  sku: string;
  productName: string;
  categoryName: string | null;
  unitCode: string | null;
  warehouseId: string | null;
  warehouseCode: string | null;
  warehouseName: string | null;
  quantityOnHand: number;
  reorderPoint: number;
  minStockLevel: number;
  reorderQuantity: number;
  shortageQty: number;
  suggestedOrderQty: number;
  purchasePrice: number;
  estimatedReplenishmentCost: number;
  preferredSupplierId: string | null;
  preferredSupplierName: string | null;
  severity: "LOW_STOCK" | "OUT_OF_STOCK" | "NEGATIVE";
  isUninitialized: boolean;
}

export interface LowStockAlertListResultDTO {
  items: LowStockAlertRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalAlerts: number;
    lowStockAlerts: number;
    outOfStockAlerts: number;
    negativeStockAlerts: number;
    estimatedTotalReplenishmentCost: number;
  };
}

export interface StockReportProductRowDTO {
  productId: string;
  sku: string;
  productName: string;
  categoryName: string | null;
  unitCode: string | null;
  openingQty: number;
  inboundQty: number;
  outboundQty: number;
  netChange: number;
  closingQty: number;
  averageCost: number;
  closingValue: number;
}

export interface StockMovementReportDTO {
  dateFrom: string | null;
  dateTo: string | null;
  summary: {
    totalMovements: number;
    totalInboundQty: number;
    totalInboundValue: number;
    totalOutboundQty: number;
    totalOutboundValue: number;
    netQtyChange: number;
    currentUnitsOnHand: number;
    currentInventoryValue: number;
  };
  movementBreakdown: Array<{
    movementType: StockMovementTypeValue;
    count: number;
    totalQuantity: number;
    totalCost: number;
  }>;
  warehouseBreakdown: WarehouseInventorySummaryDTO[];
  items: StockReportProductRowDTO[];
  pagination: PaginationMetaDTO;
}

export interface ProductInventorySnapshotDTO {
  totalOnHand: number;
  totalValue: number;
  warehouses: Array<{
    warehouseId: string;
    warehouseCode: string;
    warehouseName: string;
    quantityOnHand: number;
    averageCost: number;
    totalValue: number;
    stockStatus: StockHealthStatus;
    lastMovementAt: string | null;
  }>;
  recentMovements: StockMovementRowDTO[];
}

export interface StockAdjustmentResultDTO {
  adjustment: {
    id: string;
    referenceNumber: string;
    adjustmentType: StockAdjustmentTypeValue;
    warehouseId: string;
    warehouseCode: string;
    warehouseName: string;
    productId: string;
    sku: string;
    productName: string;
    quantity: number;
    unitCost: number;
    totalCost: number;
    reason: string;
    notes: string | null;
    occurredAt: string;
  };
  balance: {
    warehouseId: string;
    productId: string;
    quantityBefore: number;
    quantityAfter: number;
    averageCost: number;
    totalValue: number;
  };
  movementId: string;
}

interface LockedStockBalance {
  id: string;
  productId: string;
  warehouseId: string;
  quantityOnHand: Prisma.Decimal;
  averageCost: Prisma.Decimal;
  totalValue: Prisma.Decimal;
}

const ZERO = new Prisma.Decimal(0);

function toDecimal(
  value: Prisma.Decimal | number | string | null | undefined
): Prisma.Decimal {
  if (value === null || value === undefined) {
    return ZERO;
  }
  if (value instanceof Prisma.Decimal) {
    return value;
  }
  return new Prisma.Decimal(String(value));
}

function toFixedNumber(
  value: Prisma.Decimal | number | string | null | undefined,
  decimals = 4
): number {
  const dec = toDecimal(value).toDecimalPlaces(decimals, Prisma.Decimal.ROUND_HALF_UP);
  return Number(dec.toFixed(decimals));
}

function parseInventoryInput<T>(
  schema: ZodType<T>,
  input: unknown,
  fallbackMessage = "Invalid inventory request."
): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
      if (!fieldErrors[key]) {
        fieldErrors[key] = [];
      }
      fieldErrors[key].push(issue.message);
    }
    throw new InventoryServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? fallbackMessage,
      400,
      fieldErrors
    );
  }
  return parsed.data;
}

function generateReferenceNumber(prefix: "OPN" | "ADJ" | "TRF"): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:TZ.]/g, "")
    .slice(0, 12);
  const rand = randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function computeStockHealthStatus(
  quantityOnHand: number,
  reorderPoint: number,
  minStockLevel: number
): StockHealthStatus {
  if (quantityOnHand < 0) return "NEGATIVE";
  if (quantityOnHand === 0) return "OUT_OF_STOCK";
  const threshold = Math.max(reorderPoint, minStockLevel);
  if (threshold > 0 && quantityOnHand <= threshold) {
    return "LOW_STOCK";
  }
  return "IN_STOCK";
}

/**
 * Pure arbitrary-precision balance and moving-weighted-average cost calculator.
 * Enforces negative stock protection strictly according to company settings.
 */
export function computeNextBalanceState(params: {
  currentQty: Prisma.Decimal;
  currentAvgCost: Prisma.Decimal;
  delta: Prisma.Decimal;
  inboundUnitCost?: Prisma.Decimal | null;
  fallbackCost: Prisma.Decimal;
  allowNegativeStock: boolean;
  productLabel?: string;
  warehouseLabel?: string;
}): {
  quantityBefore: Prisma.Decimal;
  quantityAfter: Prisma.Decimal;
  nextAverageCost: Prisma.Decimal;
  nextTotalValue: Prisma.Decimal;
  effectiveUnitCost: Prisma.Decimal;
  movementTotalCost: Prisma.Decimal;
} {
  const {
    currentQty,
    currentAvgCost,
    delta,
    inboundUnitCost,
    fallbackCost,
    allowNegativeStock,
    productLabel = "selected product",
    warehouseLabel = "selected warehouse",
  } = params;

  const quantityBefore = currentQty.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  const quantityAfter = quantityBefore
    .plus(delta)
    .toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

  if (delta.gt(0)) {
    const effectiveUnitCost = (inboundUnitCost ?? fallbackCost).toDecimalPlaces(
      4,
      Prisma.Decimal.ROUND_HALF_UP
    );

    let nextAverageCost: Prisma.Decimal;
    if (quantityBefore.lte(0)) {
      nextAverageCost = quantityAfter.gt(0)
        ? effectiveUnitCost
        : currentAvgCost.gt(0)
          ? currentAvgCost
          : effectiveUnitCost;
    } else {
      const existingVal = quantityBefore.times(currentAvgCost);
      const incomingVal = delta.times(effectiveUnitCost);
      nextAverageCost = existingVal
        .plus(incomingVal)
        .div(quantityAfter)
        .toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
    }

    const nextTotalValue = quantityAfter
      .times(nextAverageCost)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const movementTotalCost = delta
      .times(effectiveUnitCost)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    return {
      quantityBefore,
      quantityAfter,
      nextAverageCost,
      nextTotalValue,
      effectiveUnitCost,
      movementTotalCost,
    };
  }

  // Outbound / reduction
  if (!allowNegativeStock && quantityAfter.lt(0)) {
    throw new InventoryServiceError(
      "INSUFFICIENT_STOCK",
      `Insufficient stock for ${productLabel} in ${warehouseLabel}. Available: ${quantityBefore.toString()}, requested reduction: ${delta.abs().toString()}.`,
      409,
      {
        quantity: [
          `Only ${quantityBefore.toString()} available in ${warehouseLabel}. Negative stock is disabled by company settings.`,
        ],
      }
    );
  }

  const effectiveUnitCost = (
    currentAvgCost.gt(0) ? currentAvgCost : fallbackCost
  ).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  const nextAverageCost = currentAvgCost.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  const nextTotalValue = quantityAfter
    .times(nextAverageCost)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const movementTotalCost = delta
    .abs()
    .times(effectiveUnitCost)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return {
    quantityBefore,
    quantityAfter,
    nextAverageCost,
    nextTotalValue,
    effectiveUnitCost,
    movementTotalCost,
  };
}

function getUniqueConstraintTarget(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const meta = (error as { meta?: { target?: unknown } }).meta;
  if (Array.isArray(meta?.target)) {
    return meta.target.join(",");
  }
  if (typeof meta?.target === "string") {
    return meta.target;
  }
  return error instanceof Error ? error.message : "";
}

function mapUniqueInventoryError(error: unknown): never {
  const target = getUniqueConstraintTarget(error).toLowerCase();
  if (target.includes("opening_stock")) {
    throw new InventoryServiceError(
      "DUPLICATE_OPENING_STOCK",
      "Opening stock has already been recorded for this product and warehouse.",
      409,
      {
        adjustmentType: [
          "Opening stock already exists for this product in the selected warehouse.",
        ],
      }
    );
  }
  if (target.includes("idempotency")) {
    throw new InventoryServiceError(
      "DUPLICATE_ADJUSTMENT",
      "This stock operation has already been submitted and recorded.",
      409
    );
  }
  if (target.includes("reference")) {
    throw new InventoryServiceError(
      "DUPLICATE_REFERENCE",
      "Reference number already exists in this company.",
      409,
      { referenceNumber: ["Reference number is already in use."] }
    );
  }
  throw error;
}

async function getAccessibleWarehouses(
  companyId: string,
  membership: VerifiedMembershipRecord,
  prisma: PrismaClient,
  requestedWarehouseId?: string | null,
  options?: { includeNonWarehouseBranches?: boolean }
): Promise<{
  warehouses: WarehouseOptionDTO[];
  accessibleIds: string[];
}> {
  if (requestedWarehouseId) {
    const branch = await requireBranchInCompany(
      companyId,
      requestedWarehouseId,
      membership,
      prisma
    );
    if (!branch.isActive && membership.role !== "OWNER" && membership.role !== "ADMIN") {
      throw new TenantAuthorizationError(
        "FORBIDDEN_BRANCH_ACCESS",
        "You do not have access to an inactive warehouse.",
        403
      );
    }
    if (!options?.includeNonWarehouseBranches && branch.isWarehouse === false) {
      throw new InventoryServiceError(
        "NOT_A_WAREHOUSE",
        `Branch "${branch.name}" is not enabled as an inventory warehouse.`,
        400,
        { warehouseId: ["Selected branch is not an inventory warehouse."] }
      );
    }
  }

  const branches = await prisma.branch.findMany({
    where: {
      companyId,
      ...(options?.includeNonWarehouseBranches
        ? {}
        : { isWarehouse: true, isActive: true }),
    },
    orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      code: true,
      city: true,
      country: true,
      isHeadquarters: true,
      isWarehouse: true,
      isActive: true,
    },
  });

  const authorized = branches.filter(
    (branch) =>
      canMemberAccessBranch(membership, branch.id) &&
      (branch.isActive || membership.role === "OWNER" || membership.role === "ADMIN")
  );

  const accessibleIds = requestedWarehouseId
    ? [requestedWarehouseId]
    : authorized.filter((b) => b.isActive && b.isWarehouse).map((b) => b.id);

  return {
    warehouses: authorized,
    accessibleIds,
  };
}

/**
 * Acquires PostgreSQL row locks (`FOR UPDATE`) on `stock_balances` in canonical
 * `(productId, warehouseId)` ascending order so concurrent transactions cannot
 * deadlock or lose updates.
 */
async function lockStockBalancesInTx(
  tx: Prisma.TransactionClient,
  companyId: string,
  pairs: Array<{ productId: string; warehouseId: string }>
): Promise<Map<string, LockedStockBalance>> {
  const dedupedMap = new Map<string, { productId: string; warehouseId: string }>();
  for (const pair of pairs) {
    dedupedMap.set(`${pair.productId}:${pair.warehouseId}`, pair);
  }

  const sortedPairs = Array.from(dedupedMap.values()).sort((a, b) => {
    const prodCmp = a.productId.localeCompare(b.productId);
    if (prodCmp !== 0) return prodCmp;
    return a.warehouseId.localeCompare(b.warehouseId);
  });

  if (sortedPairs.length === 0) {
    return new Map();
  }

  for (const pair of sortedPairs) {
    const newId = `sb_${randomUUID().replace(/-/g, "")}`;
    await tx.$executeRaw`
      INSERT INTO "stock_balances" (
        "id",
        "companyId",
        "productId",
        "warehouseId",
        "quantityOnHand",
        "averageCost",
        "totalValue",
        "createdAt",
        "updatedAt"
      )
      VALUES (${newId}, ${companyId}, ${pair.productId}, ${pair.warehouseId}, 0, 0, 0, NOW(), NOW())
      ON CONFLICT ("companyId", "productId", "warehouseId") DO NOTHING
    `;
  }

  const tupleSql = Prisma.join(
    sortedPairs.map((pair) => Prisma.sql`(${pair.productId}, ${pair.warehouseId})`)
  );

  const lockedRows = await tx.$queryRaw<
    Array<{
      id: string;
      productId: string;
      warehouseId: string;
      quantityOnHand: Prisma.Decimal | string;
      averageCost: Prisma.Decimal | string;
      totalValue: Prisma.Decimal | string;
    }>
  >`
    SELECT
      "id",
      "productId",
      "warehouseId",
      "quantityOnHand",
      "averageCost",
      "totalValue"
    FROM "stock_balances"
    WHERE "companyId" = ${companyId}
      AND ("productId", "warehouseId") IN (${tupleSql})
    ORDER BY "productId" ASC, "warehouseId" ASC
    FOR UPDATE
  `;

  const result = new Map<string, LockedStockBalance>();
  for (const row of lockedRows) {
    result.set(`${row.productId}:${row.warehouseId}`, {
      id: row.id,
      productId: row.productId,
      warehouseId: row.warehouseId,
      quantityOnHand: toDecimal(row.quantityOnHand),
      averageCost: toDecimal(row.averageCost),
      totalValue: toDecimal(row.totalValue),
    });
  }

  return result;
}

async function assertValidActiveWarehouseInTx(
  tx: Prisma.TransactionClient,
  companyId: string,
  warehouseId: string,
  membership: VerifiedMembershipRecord,
  fieldPath:
    "warehouseId" | "sourceWarehouseId" | "destinationWarehouseId" = "warehouseId"
) {
  const branch = await tx.branch.findFirst({
    where: { id: warehouseId, companyId },
    select: {
      id: true,
      companyId: true,
      name: true,
      code: true,
      isActive: true,
      isWarehouse: true,
    },
  });

  if (!branch) {
    throw new TenantAuthorizationError(
      "BRANCH_NOT_FOUND",
      "Warehouse does not exist in this company.",
      404
    );
  }

  if (!canMemberAccessBranch(membership, branch.id)) {
    throw new TenantAuthorizationError(
      "FORBIDDEN_BRANCH_ACCESS",
      `You do not have warehouse access to "${branch.name}" (${branch.code}).`,
      403
    );
  }

  if (!branch.isActive) {
    throw new InventoryServiceError(
      "WAREHOUSE_INACTIVE",
      `Warehouse "${branch.name}" (${branch.code}) is inactive.`,
      409,
      { [fieldPath]: ["Selected warehouse is inactive."] }
    );
  }

  if (!branch.isWarehouse) {
    throw new InventoryServiceError(
      "NOT_A_WAREHOUSE",
      `Branch "${branch.name}" (${branch.code}) is not configured as a warehouse.`,
      400,
      { [fieldPath]: ["Selected branch is not enabled for inventory storage."] }
    );
  }

  return branch;
}

function buildDateRangeFilter(
  dateFrom: string | null,
  dateTo: string | null
): Prisma.DateTimeFilter | undefined {
  if (!dateFrom && !dateTo) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (dateFrom) {
    filter.gte = new Date(`${dateFrom}T00:00:00.000Z`);
  }
  if (dateTo) {
    filter.lte = new Date(`${dateTo}T23:59:59.999Z`);
  }
  return filter;
}

export async function recordStockAdjustment(
  actorUserId: string,
  companyId: string,
  input: StockAdjustmentInput,
  prismaClient?: PrismaClient
): Promise<StockAdjustmentResultDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "inventory:adjust"
  );
  const data = parseInventoryInput(
    stockAdjustmentInputSchema,
    input,
    "Invalid stock adjustment input."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const occurredAt = data.occurredAt ? new Date(data.occurredAt) : new Date();
  const referenceNumber =
    data.referenceNumber ??
    generateReferenceNumber(data.adjustmentType === "OPENING_STOCK" ? "OPN" : "ADJ");

  try {
    return await prisma.$transaction(async (tx) => {
      const companyRows = await tx.$queryRaw<Array<{ allowNegativeStock: boolean }>>`
        SELECT "allowNegativeStock"
        FROM "companies"
        WHERE "id" = ${companyId}
        FOR SHARE
      `;
      const allowNegativeStock = companyRows[0]?.allowNegativeStock ?? false;

      if (data.idempotencyKey) {
        const existingIdempotent = await tx.stockAdjustment.findUnique({
          where: {
            companyId_idempotencyKey: {
              companyId,
              idempotencyKey: data.idempotencyKey,
            },
          },
          select: { id: true },
        });
        if (existingIdempotent) {
          throw new InventoryServiceError(
            "DUPLICATE_ADJUSTMENT",
            "This stock adjustment has already been recorded.",
            409
          );
        }
      }

      const existingRef = await tx.stockAdjustment.findUnique({
        where: {
          companyId_referenceNumber: { companyId, referenceNumber },
        },
        select: { id: true },
      });
      if (existingRef) {
        throw new InventoryServiceError(
          "DUPLICATE_REFERENCE",
          `Reference number "${referenceNumber}" already exists in this company.`,
          409,
          { referenceNumber: [`Reference "${referenceNumber}" is already in use.`] }
        );
      }

      const warehouse = await assertValidActiveWarehouseInTx(
        tx,
        companyId,
        data.warehouseId,
        membership,
        "warehouseId"
      );

      const product = await tx.product.findFirst({
        where: { id: data.productId, companyId },
        select: {
          id: true,
          sku: true,
          name: true,
          status: true,
          trackInventory: true,
          purchasePrice: true,
        },
      });

      if (!product) {
        throw new InventoryServiceError(
          "PRODUCT_NOT_FOUND",
          "Product record was not found in this company.",
          404,
          { productId: ["Selected product was not found."] }
        );
      }

      if (product.status === "ARCHIVED") {
        throw new InventoryServiceError(
          "PRODUCT_ARCHIVED",
          `Product ${product.sku} is archived and cannot receive stock movements.`,
          409,
          { productId: ["Archived products cannot be adjusted."] }
        );
      }

      if (!product.trackInventory) {
        throw new InventoryServiceError(
          "NON_INVENTORY_PRODUCT",
          `Product ${product.sku} has inventory tracking disabled.`,
          400,
          { productId: ["Inventory tracking is disabled for this product."] }
        );
      }

      if (data.adjustmentType === "OPENING_STOCK") {
        const existingOpening = await tx.stockMovement.findFirst({
          where: {
            companyId,
            productId: product.id,
            warehouseId: warehouse.id,
          },
          select: { id: true, movementType: true },
        });
        if (existingOpening) {
          throw new InventoryServiceError(
            "DUPLICATE_OPENING_STOCK",
            existingOpening.movementType === "OPENING_STOCK"
              ? `Opening stock has already been recorded for ${product.sku} in ${warehouse.name}.`
              : `Stock movements already exist for ${product.sku} in ${warehouse.name}. Use a stock adjustment instead.`,
            409,
            {
              adjustmentType: [
                "Opening stock can only be recorded once before other movements occur.",
              ],
            }
          );
        }
      }

      const balances = await lockStockBalancesInTx(tx, companyId, [
        { productId: product.id, warehouseId: warehouse.id },
      ]);
      const locked = balances.get(`${product.id}:${warehouse.id}`);
      if (!locked) {
        throw new InventoryServiceError(
          "NOT_FOUND",
          "Failed to initialize warehouse stock lock.",
          404
        );
      }

      const qtyDec = new Prisma.Decimal(data.quantity.toFixed(4));
      const delta = data.adjustmentType === "DECREASE" ? qtyDec.negated() : qtyDec;
      const inboundUnitCost =
        data.adjustmentType === "DECREASE"
          ? null
          : data.unitCost !== null
            ? new Prisma.Decimal(data.unitCost.toFixed(4))
            : null;
      const fallbackCost = toDecimal(product.purchasePrice);

      const nextState = computeNextBalanceState({
        currentQty: locked.quantityOnHand,
        currentAvgCost: locked.averageCost,
        delta,
        inboundUnitCost,
        fallbackCost,
        allowNegativeStock,
        productLabel: `${product.sku} (${product.name})`,
        warehouseLabel: `${warehouse.name} (${warehouse.code})`,
      });

      const inventoryValueDelta = nextState.nextTotalValue
        .minus(locked.totalValue)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      await tx.stockBalance.update({
        where: { id: locked.id },
        data: {
          quantityOnHand: nextState.quantityAfter,
          averageCost: nextState.nextAverageCost,
          totalValue: nextState.nextTotalValue,
          lastMovementAt: occurredAt,
        },
      });

      const adjustment = await tx.stockAdjustment.create({
        data: {
          companyId,
          warehouseId: warehouse.id,
          productId: product.id,
          referenceNumber,
          idempotencyKey: data.idempotencyKey,
          adjustmentType: data.adjustmentType,
          quantity: qtyDec,
          unitCost: nextState.effectiveUnitCost,
          totalCost: nextState.movementTotalCost,
          reason: data.reason,
          notes: data.notes,
          createdById: actorUserId,
          occurredAt,
        },
      });

      const movementType: StockMovementTypeValue =
        data.adjustmentType === "OPENING_STOCK"
          ? "OPENING_STOCK"
          : data.adjustmentType === "INCREASE"
            ? "ADJUSTMENT_IN"
            : "ADJUSTMENT_OUT";

      const movement = await tx.stockMovement.create({
        data: {
          companyId,
          productId: product.id,
          warehouseId: warehouse.id,
          movementType,
          quantity: qtyDec,
          quantityDelta: delta,
          quantityBefore: nextState.quantityBefore,
          quantityAfter: nextState.quantityAfter,
          unitCost: nextState.effectiveUnitCost,
          totalCost: nextState.movementTotalCost,
          referenceNumber,
          reason: data.reason,
          notes: data.notes,
          adjustmentId: adjustment.id,
          createdById: actorUserId,
          occurredAt,
        },
      });

      if (!inventoryValueDelta.eq(0)) {
        const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
        const inventoryAsset = setup.requireBySystemCode("INVENTORY_ASSET");
        const offsetAccount =
          data.adjustmentType === "OPENING_STOCK"
            ? setup.requireBySystemCode("OPENING_BALANCE_EQUITY")
            : setup.requireBySystemCode("INVENTORY_ADJUSTMENT");
        const absAmount = inventoryValueDelta.abs();

        await postSystemJournalEntryInTx(tx, {
          companyId,
          branchId: warehouse.id,
          entryDate: occurredAt,
          sourceType: "STOCK_ADJUSTMENT",
          sourceId: adjustment.id,
          reference: adjustment.referenceNumber,
          description: `Stock adjustment ${adjustment.referenceNumber} (${data.adjustmentType}) - ${product.sku}`,
          currency: setup.company.currency,
          postedById: actorUserId,
          createdById: actorUserId,
          lines: inventoryValueDelta.gt(0)
            ? [
                {
                  accountId: inventoryAsset.id,
                  branchId: warehouse.id,
                  debit: absAmount,
                  description: `Inventory valuation increase (${product.sku})`,
                },
                {
                  accountId: offsetAccount.id,
                  branchId: warehouse.id,
                  credit: absAmount,
                  description: `${data.adjustmentType === "OPENING_STOCK" ? "Opening stock equity" : "Stock adjustment offset"} (${product.sku})`,
                },
              ]
            : [
                {
                  accountId: offsetAccount.id,
                  branchId: warehouse.id,
                  debit: absAmount,
                  description: `Stock adjustment reduction (${product.sku})`,
                },
                {
                  accountId: inventoryAsset.id,
                  branchId: warehouse.id,
                  credit: absAmount,
                  description: `Inventory valuation decrease (${product.sku})`,
                },
              ],
        });
      }

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action:
            data.adjustmentType === "OPENING_STOCK"
              ? "STOCK_OPENING_RECORDED"
              : "STOCK_ADJUSTMENT_RECORDED",
          targetType: "StockAdjustment",
          targetId: adjustment.id,
          metadata: {
            referenceNumber,
            adjustmentType: data.adjustmentType,
            warehouseId: warehouse.id,
            warehouseCode: warehouse.code,
            productId: product.id,
            sku: product.sku,
            quantityDelta: toFixedNumber(delta, 4),
            quantityAfter: toFixedNumber(nextState.quantityAfter, 4),
            unitCost: toFixedNumber(nextState.effectiveUnitCost, 4),
            reason: data.reason,
          },
        },
      });

      return {
        adjustment: {
          id: adjustment.id,
          referenceNumber: adjustment.referenceNumber,
          adjustmentType: adjustment.adjustmentType,
          warehouseId: warehouse.id,
          warehouseCode: warehouse.code,
          warehouseName: warehouse.name,
          productId: product.id,
          sku: product.sku,
          productName: product.name,
          quantity: toFixedNumber(qtyDec, 4),
          unitCost: toFixedNumber(nextState.effectiveUnitCost, 4),
          totalCost: toFixedNumber(nextState.movementTotalCost, 2),
          reason: adjustment.reason,
          notes: adjustment.notes,
          occurredAt: adjustment.occurredAt.toISOString(),
        },
        balance: {
          warehouseId: warehouse.id,
          productId: product.id,
          quantityBefore: toFixedNumber(nextState.quantityBefore, 4),
          quantityAfter: toFixedNumber(nextState.quantityAfter, 4),
          averageCost: toFixedNumber(nextState.nextAverageCost, 4),
          totalValue: toFixedNumber(nextState.nextTotalValue, 2),
        },
        movementId: movement.id,
      };
    });
  } catch (error) {
    if (
      error instanceof InventoryServiceError ||
      error instanceof TenantAuthorizationError ||
      error instanceof AccountingServiceError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapUniqueInventoryError(error);
    }
    throw error;
  }
}

export async function createStockTransfer(
  actorUserId: string,
  companyId: string,
  input: StockTransferInput,
  prismaClient?: PrismaClient
): Promise<StockTransferRowDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "inventory:transfer"
  );
  const data = parseInventoryInput(
    stockTransferInputSchema,
    input,
    "Invalid stock transfer input."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const transferredAt = data.transferredAt ? new Date(data.transferredAt) : new Date();
  const referenceNumber = data.referenceNumber ?? generateReferenceNumber("TRF");

  try {
    const createdTransferId = await prisma.$transaction(async (tx) => {
      const companyRows = await tx.$queryRaw<Array<{ allowNegativeStock: boolean }>>`
        SELECT "allowNegativeStock"
        FROM "companies"
        WHERE "id" = ${companyId}
        FOR SHARE
      `;
      const allowNegativeStock = companyRows[0]?.allowNegativeStock ?? false;

      if (data.idempotencyKey) {
        const existingIdempotent = await tx.stockTransfer.findUnique({
          where: {
            companyId_idempotencyKey: {
              companyId,
              idempotencyKey: data.idempotencyKey,
            },
          },
          select: { id: true },
        });
        if (existingIdempotent) {
          throw new InventoryServiceError(
            "DUPLICATE_ADJUSTMENT",
            "This stock transfer has already been submitted and recorded.",
            409
          );
        }
      }

      const existingRef = await tx.stockTransfer.findUnique({
        where: {
          companyId_referenceNumber: { companyId, referenceNumber },
        },
        select: { id: true },
      });
      if (existingRef) {
        throw new InventoryServiceError(
          "DUPLICATE_REFERENCE",
          `Transfer reference "${referenceNumber}" already exists in this company.`,
          409,
          { referenceNumber: [`Reference "${referenceNumber}" is already in use.`] }
        );
      }

      const [sourceWarehouse, destWarehouse] = await Promise.all([
        assertValidActiveWarehouseInTx(
          tx,
          companyId,
          data.sourceWarehouseId,
          membership,
          "sourceWarehouseId"
        ),
        assertValidActiveWarehouseInTx(
          tx,
          companyId,
          data.destinationWarehouseId,
          membership,
          "destinationWarehouseId"
        ),
      ]);

      if (sourceWarehouse.id === destWarehouse.id) {
        throw new InventoryServiceError(
          "SAME_WAREHOUSE_TRANSFER",
          "Source and destination warehouses must be different.",
          400,
          {
            destinationWarehouseId: [
              "Destination warehouse must differ from source warehouse.",
            ],
          }
        );
      }

      const productIds = data.items.map((item) => item.productId);
      const products = await tx.product.findMany({
        where: { companyId, id: { in: productIds } },
        select: {
          id: true,
          sku: true,
          name: true,
          status: true,
          trackInventory: true,
          purchasePrice: true,
        },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      for (let i = 0; i < data.items.length; i += 1) {
        const item = data.items[i]!;
        const product = productMap.get(item.productId);
        if (!product) {
          throw new InventoryServiceError(
            "PRODUCT_NOT_FOUND",
            "One or more selected products were not found in this company.",
            404,
            { [`items.${i}.productId`]: ["Product does not belong to this company."] }
          );
        }
        if (product.status === "ARCHIVED") {
          throw new InventoryServiceError(
            "PRODUCT_ARCHIVED",
            `Product ${product.sku} is archived and cannot be transferred.`,
            409,
            { [`items.${i}.productId`]: ["Archived products cannot be transferred."] }
          );
        }
        if (!product.trackInventory) {
          throw new InventoryServiceError(
            "NON_INVENTORY_PRODUCT",
            `Product ${product.sku} has inventory tracking disabled.`,
            400,
            {
              [`items.${i}.productId`]: [
                "Inventory tracking is disabled for this product.",
              ],
            }
          );
        }
      }

      const lockPairs: Array<{ productId: string; warehouseId: string }> = [];
      for (const item of data.items) {
        lockPairs.push({ productId: item.productId, warehouseId: sourceWarehouse.id });
        lockPairs.push({ productId: item.productId, warehouseId: destWarehouse.id });
      }
      const lockedBalances = await lockStockBalancesInTx(tx, companyId, lockPairs);

      const transfer = await tx.stockTransfer.create({
        data: {
          companyId,
          referenceNumber,
          idempotencyKey: data.idempotencyKey,
          sourceWarehouseId: sourceWarehouse.id,
          destinationWarehouseId: destWarehouse.id,
          status: "COMPLETED",
          reason: data.reason,
          notes: data.notes,
          createdById: actorUserId,
          transferredAt,
        },
      });

      let totalSourceReduction = ZERO;
      let totalDestIncrease = ZERO;

      for (const item of data.items) {
        const product = productMap.get(item.productId)!;
        const srcLocked = lockedBalances.get(`${product.id}:${sourceWarehouse.id}`);
        const dstLocked = lockedBalances.get(`${product.id}:${destWarehouse.id}`);
        if (!srcLocked || !dstLocked) {
          throw new InventoryServiceError(
            "NOT_FOUND",
            "Failed to lock source and destination warehouse balances.",
            404
          );
        }

        const qtyDec = new Prisma.Decimal(item.quantity.toFixed(4));
        const fallbackCost = toDecimal(product.purchasePrice);

        const srcNext = computeNextBalanceState({
          currentQty: srcLocked.quantityOnHand,
          currentAvgCost: srcLocked.averageCost,
          delta: qtyDec.negated(),
          fallbackCost,
          allowNegativeStock,
          productLabel: `${product.sku} (${product.name})`,
          warehouseLabel: `${sourceWarehouse.name} (${sourceWarehouse.code})`,
        });

        const dstNext = computeNextBalanceState({
          currentQty: dstLocked.quantityOnHand,
          currentAvgCost: dstLocked.averageCost,
          delta: qtyDec,
          inboundUnitCost: srcNext.effectiveUnitCost,
          fallbackCost,
          allowNegativeStock,
          productLabel: `${product.sku} (${product.name})`,
          warehouseLabel: `${destWarehouse.name} (${destWarehouse.code})`,
        });

        const srcDeltaReduction = srcLocked.totalValue
          .minus(srcNext.nextTotalValue)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        const dstDeltaIncrease = dstNext.nextTotalValue
          .minus(dstLocked.totalValue)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        totalSourceReduction = totalSourceReduction.plus(srcDeltaReduction);
        totalDestIncrease = totalDestIncrease.plus(dstDeltaIncrease);

        srcLocked.quantityOnHand = srcNext.quantityAfter;
        srcLocked.averageCost = srcNext.nextAverageCost;
        srcLocked.totalValue = srcNext.nextTotalValue;
        dstLocked.quantityOnHand = dstNext.quantityAfter;
        dstLocked.averageCost = dstNext.nextAverageCost;
        dstLocked.totalValue = dstNext.nextTotalValue;

        await Promise.all([
          tx.stockBalance.update({
            where: { id: srcLocked.id },
            data: {
              quantityOnHand: srcNext.quantityAfter,
              averageCost: srcNext.nextAverageCost,
              totalValue: srcNext.nextTotalValue,
              lastMovementAt: transferredAt,
            },
          }),
          tx.stockBalance.update({
            where: { id: dstLocked.id },
            data: {
              quantityOnHand: dstNext.quantityAfter,
              averageCost: dstNext.nextAverageCost,
              totalValue: dstNext.nextTotalValue,
              lastMovementAt: transferredAt,
            },
          }),
        ]);

        await tx.stockTransferItem.create({
          data: {
            companyId,
            transferId: transfer.id,
            productId: product.id,
            quantity: qtyDec,
            unitCost: srcNext.effectiveUnitCost,
            totalCost: srcNext.movementTotalCost,
          },
        });

        await tx.stockMovement.createMany({
          data: [
            {
              companyId,
              productId: product.id,
              warehouseId: sourceWarehouse.id,
              movementType: "TRANSFER_OUT",
              quantity: qtyDec,
              quantityDelta: qtyDec.negated(),
              quantityBefore: srcNext.quantityBefore,
              quantityAfter: srcNext.quantityAfter,
              unitCost: srcNext.effectiveUnitCost,
              totalCost: srcNext.movementTotalCost,
              referenceNumber,
              reason: `${data.reason} (to ${destWarehouse.code})`,
              notes: data.notes,
              transferId: transfer.id,
              createdById: actorUserId,
              occurredAt: transferredAt,
            },
            {
              companyId,
              productId: product.id,
              warehouseId: destWarehouse.id,
              movementType: "TRANSFER_IN",
              quantity: qtyDec,
              quantityDelta: qtyDec,
              quantityBefore: dstNext.quantityBefore,
              quantityAfter: dstNext.quantityAfter,
              unitCost: dstNext.effectiveUnitCost,
              totalCost: dstNext.movementTotalCost,
              referenceNumber,
              reason: `${data.reason} (from ${sourceWarehouse.code})`,
              notes: data.notes,
              transferId: transfer.id,
              createdById: actorUserId,
              occurredAt: transferredAt,
            },
          ],
        });
      }

      const transferSrcTotal = totalSourceReduction.toDecimalPlaces(
        2,
        Prisma.Decimal.ROUND_HALF_UP
      );
      const transferDstTotal = totalDestIncrease.toDecimalPlaces(
        2,
        Prisma.Decimal.ROUND_HALF_UP
      );
      if (!transferSrcTotal.eq(0) || !transferDstTotal.eq(0)) {
        const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
        const inventoryAsset = setup.requireBySystemCode("INVENTORY_ASSET");
        const varianceAccount = setup.requireBySystemCode("PURCHASE_VARIANCE");
        const roundingDiff = transferDstTotal
          .minus(transferSrcTotal)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        const transferLines = [
          ...(transferDstTotal.gt(0)
            ? [
                {
                  accountId: inventoryAsset.id,
                  branchId: destWarehouse.id,
                  debit: transferDstTotal,
                  description: `Stock transfer in (${destWarehouse.code})`,
                },
              ]
            : transferDstTotal.lt(0)
              ? [
                  {
                    accountId: inventoryAsset.id,
                    branchId: destWarehouse.id,
                    credit: transferDstTotal.abs(),
                    description: `Stock transfer dest adjustment (${destWarehouse.code})`,
                  },
                ]
              : []),
          ...(transferSrcTotal.gt(0)
            ? [
                {
                  accountId: inventoryAsset.id,
                  branchId: sourceWarehouse.id,
                  credit: transferSrcTotal,
                  description: `Stock transfer out (${sourceWarehouse.code})`,
                },
              ]
            : transferSrcTotal.lt(0)
              ? [
                  {
                    accountId: inventoryAsset.id,
                    branchId: sourceWarehouse.id,
                    debit: transferSrcTotal.abs(),
                    description: `Stock transfer source adjustment (${sourceWarehouse.code})`,
                  },
                ]
              : []),
          ...(roundingDiff.gt(0)
            ? [
                {
                  accountId: varianceAccount.id,
                  branchId: destWarehouse.id,
                  credit: roundingDiff,
                  description: `Transfer rounding variance (${transfer.referenceNumber})`,
                },
              ]
            : roundingDiff.lt(0)
              ? [
                  {
                    accountId: varianceAccount.id,
                    branchId: destWarehouse.id,
                    debit: roundingDiff.abs(),
                    description: `Transfer rounding variance (${transfer.referenceNumber})`,
                  },
                ]
              : []),
        ];

        if (transferLines.length >= 2) {
          await postSystemJournalEntryInTx(tx, {
            companyId,
            branchId: sourceWarehouse.id,
            entryDate: transferredAt,
            sourceType: "STOCK_TRANSFER",
            sourceId: transfer.id,
            reference: transfer.referenceNumber,
            description: `Stock transfer ${transfer.referenceNumber}: ${sourceWarehouse.code} -> ${destWarehouse.code}`,
            currency: setup.company.currency,
            postedById: actorUserId,
            createdById: actorUserId,
            lines: transferLines,
          });
        }
      }

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "STOCK_TRANSFER_COMPLETED",
          targetType: "StockTransfer",
          targetId: transfer.id,
          metadata: {
            referenceNumber,
            sourceWarehouseCode: sourceWarehouse.code,
            destinationWarehouseCode: destWarehouse.code,
            lineCount: data.items.length,
            reason: data.reason,
          },
        },
      });

      return transfer.id;
    });

    const created = await prisma.stockTransfer.findFirst({
      where: { id: createdTransferId, companyId },
      include: {
        sourceWarehouse: { select: { id: true, code: true, name: true } },
        destinationWarehouse: { select: { id: true, code: true, name: true } },
        createdBy: { select: { name: true, email: true } },
        items: {
          include: {
            product: {
              select: {
                id: true,
                sku: true,
                name: true,
                unit: { select: { code: true } },
              },
            },
          },
          orderBy: { product: { sku: "asc" } },
        },
      },
    });

    if (!created) {
      throw new InventoryServiceError(
        "NOT_FOUND",
        "Created transfer was not found.",
        404
      );
    }

    return mapStockTransferRow(created);
  } catch (error) {
    if (
      error instanceof InventoryServiceError ||
      error instanceof TenantAuthorizationError ||
      error instanceof AccountingServiceError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapUniqueInventoryError(error);
    }
    throw error;
  }
}

function mapStockTransferRow(record: {
  id: string;
  referenceNumber: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  status: "COMPLETED" | "CANCELLED";
  reason: string;
  notes: string | null;
  transferredAt: Date;
  createdAt: Date;
  sourceWarehouse: { id: string; code: string; name: string };
  destinationWarehouse: { id: string; code: string; name: string };
  createdBy: { name: string; email: string } | null;
  items: Array<{
    id: string;
    productId: string;
    quantity: Prisma.Decimal;
    unitCost: Prisma.Decimal;
    totalCost: Prisma.Decimal;
    product: {
      id: string;
      sku: string;
      name: string;
      unit: { code: string } | null;
    };
  }>;
}): StockTransferRowDTO {
  let totalQty = ZERO;
  let totalValue = ZERO;
  const mappedItems: StockTransferItemDTO[] = record.items.map((item) => {
    totalQty = totalQty.plus(item.quantity);
    totalValue = totalValue.plus(item.totalCost);
    return {
      id: item.id,
      productId: item.productId,
      sku: item.product.sku,
      productName: item.product.name,
      unitCode: item.product.unit?.code ?? null,
      quantity: toFixedNumber(item.quantity, 4),
      unitCost: toFixedNumber(item.unitCost, 4),
      totalCost: toFixedNumber(item.totalCost, 2),
    };
  });

  return {
    id: record.id,
    referenceNumber: record.referenceNumber,
    sourceWarehouseId: record.sourceWarehouseId,
    sourceWarehouseCode: record.sourceWarehouse.code,
    sourceWarehouseName: record.sourceWarehouse.name,
    destinationWarehouseId: record.destinationWarehouseId,
    destinationWarehouseCode: record.destinationWarehouse.code,
    destinationWarehouseName: record.destinationWarehouse.name,
    status: record.status,
    reason: record.reason,
    notes: record.notes,
    actorName: record.createdBy?.name ?? null,
    actorEmail: record.createdBy?.email ?? null,
    transferredAt: record.transferredAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    itemCount: mappedItems.length,
    totalQuantity: toFixedNumber(totalQty, 4),
    totalValue: toFixedNumber(totalValue, 2),
    items: mappedItems,
  };
}

export async function getInventoryFormMetadata(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
): Promise<InventoryMetadataDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const [{ warehouses, accessibleIds }, company, categories, products] =
    await Promise.all([
      getAccessibleWarehouses(companyId, membership, prisma),
      prisma.company.findUnique({
        where: { id: companyId },
        select: { allowNegativeStock: true },
      }),
      prisma.productCategory.findMany({
        where: { companyId, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.product.findMany({
        where: {
          companyId,
          trackInventory: true,
          status: { not: "ARCHIVED" },
        },
        orderBy: [{ status: "asc" }, { name: "asc" }],
        select: {
          id: true,
          sku: true,
          name: true,
          purchasePrice: true,
          reorderPoint: true,
          minStockLevel: true,
          status: true,
          unit: { select: { code: true } },
        },
      }),
    ]);

  const [balances, existingOpeningMovements] =
    accessibleIds.length > 0
      ? await Promise.all([
          prisma.stockBalance.findMany({
            where: { companyId, warehouseId: { in: accessibleIds } },
            select: { productId: true, warehouseId: true, quantityOnHand: true },
          }),
          prisma.stockMovement.findMany({
            where: {
              companyId,
              warehouseId: { in: accessibleIds },
            },
            distinct: ["productId", "warehouseId"],
            select: { productId: true, warehouseId: true },
          }),
        ])
      : [[], []];

  const balanceByProduct = new Map<string, Record<string, number>>();
  for (const row of balances) {
    const existing = balanceByProduct.get(row.productId) ?? {};
    existing[row.warehouseId] = toFixedNumber(row.quantityOnHand, 4);
    balanceByProduct.set(row.productId, existing);
  }

  const openingByProduct = new Map<string, string[]>();
  for (const mov of existingOpeningMovements) {
    const list = openingByProduct.get(mov.productId) ?? [];
    list.push(mov.warehouseId);
    openingByProduct.set(mov.productId, list);
  }

  return {
    allowNegativeStock: company?.allowNegativeStock ?? false,
    warehouses,
    categories,
    products: products.map((product) => ({
      id: product.id,
      sku: product.sku,
      name: product.name,
      unitCode: product.unit?.code ?? null,
      purchasePrice: toFixedNumber(product.purchasePrice, 2),
      reorderPoint: product.reorderPoint,
      minStockLevel: product.minStockLevel,
      status: product.status,
      balancesByWarehouse: balanceByProduct.get(product.id) ?? {},
      openingStockWarehouses: openingByProduct.get(product.id) ?? [],
    })),
  };
}

function buildStockStatusSqlCondition(status: StockStatusFilterValue): Prisma.Sql {
  switch (status) {
    case "NEGATIVE":
      return Prisma.sql`AND sb."quantityOnHand" < 0`;
    case "OUT_OF_STOCK":
      return Prisma.sql`AND sb."quantityOnHand" = 0`;
    case "LOW_STOCK":
      return Prisma.sql`AND sb."quantityOnHand" > 0 AND GREATEST(p."reorderPoint", p."minStockLevel") > 0 AND sb."quantityOnHand" <= GREATEST(p."reorderPoint", p."minStockLevel")`;
    case "IN_STOCK":
      return Prisma.sql`AND sb."quantityOnHand" > 0 AND (GREATEST(p."reorderPoint", p."minStockLevel") = 0 OR sb."quantityOnHand" > GREATEST(p."reorderPoint", p."minStockLevel"))`;
    default:
      return Prisma.empty;
  }
}

export async function listStockBalances(
  actorUserId: string,
  companyId: string,
  rawQuery: StockListQueryInput = {},
  prismaClient?: PrismaClient
): Promise<StockBalanceListResultDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseInventoryInput(
    stockListQuerySchema,
    rawQuery,
    "Invalid stock balance filters."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const { accessibleIds } = await getAccessibleWarehouses(
    companyId,
    membership,
    prisma,
    query.warehouseId
  );

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { allowNegativeStock: true },
  });
  const allowNegativeStock = company?.allowNegativeStock ?? false;

  if (accessibleIds.length === 0) {
    return {
      items: [],
      pagination: {
        page: 1,
        pageSize: query.pageSize,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
      summary: {
        totalBalanceRows: 0,
        distinctSkusInStock: 0,
        totalUnitsOnHand: 0,
        totalValuation: 0,
        lowStockCount: 0,
        outOfStockCount: 0,
        negativeStockCount: 0,
        uninitializedTrackedProducts: 0,
      },
      allowNegativeStock,
    };
  }

  const warehouseSql = Prisma.join(accessibleIds.map((id) => Prisma.sql`${id}`));
  const searchPattern = query.search ? `%${query.search}%` : null;

  const baseWhereSql = Prisma.sql`
    sb."companyId" = ${companyId}
    AND sb."warehouseId" IN (${warehouseSql})
    AND p."status" <> 'ARCHIVED'
  `;

  const filterWhereSql = Prisma.sql`
    ${baseWhereSql}
    ${query.categoryId ? Prisma.sql`AND p."categoryId" = ${query.categoryId}` : Prisma.empty}
    ${
      searchPattern
        ? Prisma.sql`AND (
            p."sku" ILIKE ${searchPattern}
            OR COALESCE(p."barcode", '') ILIKE ${searchPattern}
            OR p."name" ILIKE ${searchPattern}
            OR COALESCE(pc."name", '') ILIKE ${searchPattern}
            OR b."name" ILIKE ${searchPattern}
            OR b."code" ILIKE ${searchPattern}
          )`
        : Prisma.empty
    }
    ${buildStockStatusSqlCondition(query.stockStatus)}
  `;

  const orderByMap: Record<typeof query.sortBy, Prisma.Sql> = {
    sku: Prisma.sql`p."sku"`,
    productName: Prisma.sql`p."name"`,
    warehouseName: Prisma.sql`b."name"`,
    quantityOnHand: Prisma.sql`sb."quantityOnHand"`,
    averageCost: Prisma.sql`sb."averageCost"`,
    totalValue: Prisma.sql`sb."totalValue"`,
    lastMovementAt: Prisma.sql`sb."lastMovementAt"`,
  };
  const orderCol = orderByMap[query.sortBy];
  const orderDirSql =
    query.sortDir === "desc" ? Prisma.sql`DESC NULLS LAST` : Prisma.sql`ASC NULLS LAST`;

  const [countRows, summaryRows, uninitializedRows] = await Promise.all([
    prisma.$queryRaw<Array<{ total: number }>>`
      SELECT COUNT(*)::int AS "total"
      FROM "stock_balances" sb
      INNER JOIN "products" p ON p."id" = sb."productId" AND p."companyId" = sb."companyId"
      INNER JOIN "branches" b ON b."id" = sb."warehouseId" AND b."companyId" = sb."companyId"
      LEFT JOIN "product_categories" pc ON pc."id" = p."categoryId"
      WHERE ${filterWhereSql}
    `,
    prisma.$queryRaw<
      Array<{
        totalBalanceRows: number;
        distinctSkusInStock: number;
        totalUnitsOnHand: string;
        totalValuation: string;
        lowStockCount: number;
        outOfStockCount: number;
        negativeStockCount: number;
      }>
    >`
      SELECT
        COUNT(*)::int AS "totalBalanceRows",
        COUNT(DISTINCT CASE WHEN sb."quantityOnHand" > 0 THEN sb."productId" END)::int AS "distinctSkusInStock",
        COALESCE(SUM(sb."quantityOnHand"), 0)::text AS "totalUnitsOnHand",
        COALESCE(SUM(sb."totalValue"), 0)::text AS "totalValuation",
        COUNT(*) FILTER (
          WHERE p."trackInventory" = true
            AND p."status" = 'ACTIVE'
            AND sb."quantityOnHand" > 0
            AND GREATEST(p."reorderPoint", p."minStockLevel") > 0
            AND sb."quantityOnHand" <= GREATEST(p."reorderPoint", p."minStockLevel")
        )::int AS "lowStockCount",
        COUNT(*) FILTER (WHERE sb."quantityOnHand" = 0)::int AS "outOfStockCount",
        COUNT(*) FILTER (WHERE sb."quantityOnHand" < 0)::int AS "negativeStockCount"
      FROM "stock_balances" sb
      INNER JOIN "products" p ON p."id" = sb."productId" AND p."companyId" = sb."companyId"
      WHERE ${baseWhereSql}
    `,
    prisma.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS "count"
      FROM "products" p
      WHERE p."companyId" = ${companyId}
        AND p."trackInventory" = true
        AND p."status" = 'ACTIVE'
        AND NOT EXISTS (
          SELECT 1
          FROM "stock_balances" sb
          WHERE sb."companyId" = p."companyId"
            AND sb."productId" = p."id"
            AND sb."warehouseId" IN (${warehouseSql})
        )
    `,
  ]);

  const total = countRows[0]?.total ?? 0;
  const pagination = computePaginationWindow(query.page, query.pageSize, total);

  const rows =
    total > 0
      ? await prisma.$queryRaw<
          Array<{
            id: string;
            productId: string;
            sku: string;
            barcode: string | null;
            productName: string;
            productStatus: "ACTIVE" | "INACTIVE" | "ARCHIVED";
            categoryId: string | null;
            categoryName: string | null;
            unitCode: string | null;
            warehouseId: string;
            warehouseCode: string;
            warehouseName: string;
            quantityOnHand: string;
            averageCost: string;
            totalValue: string;
            reorderPoint: number;
            minStockLevel: number;
            maxStockLevel: number | null;
            lastMovementAt: Date | null;
            updatedAt: Date;
          }>
        >`
          SELECT
            sb."id",
            sb."productId",
            p."sku",
            p."barcode",
            p."name" AS "productName",
            p."status" AS "productStatus",
            p."categoryId",
            pc."name" AS "categoryName",
            pu."code" AS "unitCode",
            sb."warehouseId",
            b."code" AS "warehouseCode",
            b."name" AS "warehouseName",
            sb."quantityOnHand"::text AS "quantityOnHand",
            sb."averageCost"::text AS "averageCost",
            sb."totalValue"::text AS "totalValue",
            p."reorderPoint",
            p."minStockLevel",
            p."maxStockLevel",
            sb."lastMovementAt",
            sb."updatedAt"
          FROM "stock_balances" sb
          INNER JOIN "products" p ON p."id" = sb."productId" AND p."companyId" = sb."companyId"
          INNER JOIN "branches" b ON b."id" = sb."warehouseId" AND b."companyId" = sb."companyId"
          LEFT JOIN "product_categories" pc ON pc."id" = p."categoryId"
          LEFT JOIN "product_units" pu ON pu."id" = p."unitId"
          WHERE ${filterWhereSql}
          ORDER BY ${orderCol} ${orderDirSql}, sb."id" ASC
          LIMIT ${pagination.take}
          OFFSET ${pagination.skip}
        `
      : [];

  const summaryRow = summaryRows[0];
  return {
    items: rows.map((row) => {
      const qty = toFixedNumber(row.quantityOnHand, 4);
      return {
        id: row.id,
        productId: row.productId,
        sku: row.sku,
        barcode: row.barcode,
        productName: row.productName,
        productStatus: row.productStatus,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        unitCode: row.unitCode,
        warehouseId: row.warehouseId,
        warehouseCode: row.warehouseCode,
        warehouseName: row.warehouseName,
        quantityOnHand: qty,
        averageCost: toFixedNumber(row.averageCost, 4),
        totalValue: toFixedNumber(row.totalValue, 2),
        reorderPoint: row.reorderPoint,
        minStockLevel: row.minStockLevel,
        maxStockLevel: row.maxStockLevel,
        stockStatus: computeStockHealthStatus(qty, row.reorderPoint, row.minStockLevel),
        lastMovementAt: row.lastMovementAt ? row.lastMovementAt.toISOString() : null,
        updatedAt: row.updatedAt.toISOString(),
      };
    }),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: pagination.total,
      totalPages: pagination.totalPages,
      hasNextPage: pagination.hasNextPage,
      hasPreviousPage: pagination.hasPreviousPage,
    },
    summary: {
      totalBalanceRows: summaryRow?.totalBalanceRows ?? 0,
      distinctSkusInStock: summaryRow?.distinctSkusInStock ?? 0,
      totalUnitsOnHand: toFixedNumber(summaryRow?.totalUnitsOnHand, 4),
      totalValuation: toFixedNumber(summaryRow?.totalValuation, 2),
      lowStockCount: summaryRow?.lowStockCount ?? 0,
      outOfStockCount: summaryRow?.outOfStockCount ?? 0,
      negativeStockCount: summaryRow?.negativeStockCount ?? 0,
      uninitializedTrackedProducts: uninitializedRows[0]?.count ?? 0,
    },
    allowNegativeStock,
  };
}

export async function listStockMovements(
  actorUserId: string,
  companyId: string,
  rawQuery: StockMovementQueryInput = {},
  prismaClient?: PrismaClient
): Promise<StockMovementListResultDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseInventoryInput(
    stockMovementQuerySchema,
    rawQuery,
    "Invalid stock movement filters."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const { accessibleIds } = await getAccessibleWarehouses(
    companyId,
    membership,
    prisma,
    query.warehouseId
  );

  if (accessibleIds.length === 0) {
    return {
      items: [],
      pagination: {
        page: 1,
        pageSize: query.pageSize,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
      summary: {
        totalMovements: 0,
        inboundMovements: 0,
        outboundMovements: 0,
        totalInboundUnits: 0,
        totalOutboundUnits: 0,
      },
    };
  }

  const occurredAtFilter = buildDateRangeFilter(query.dateFrom, query.dateTo);
  const where: Prisma.StockMovementWhereInput = {
    companyId,
    warehouseId: { in: accessibleIds },
    ...(query.productId ? { productId: query.productId } : {}),
    ...(query.movementType !== "ALL" ? { movementType: query.movementType } : {}),
    ...(occurredAtFilter ? { occurredAt: occurredAtFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { referenceNumber: { contains: query.search, mode: "insensitive" } },
            { reason: { contains: query.search, mode: "insensitive" } },
            { product: { sku: { contains: query.search, mode: "insensitive" } } },
            { product: { name: { contains: query.search, mode: "insensitive" } } },
            { warehouse: { name: { contains: query.search, mode: "insensitive" } } },
            { warehouse: { code: { contains: query.search, mode: "insensitive" } } },
            { createdBy: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.StockMovementOrderByWithRelationInput
  > = {
    occurredAt: (dir) => ({ occurredAt: dir }),
    movementType: (dir) => ({ movementType: dir }),
    quantityDelta: (dir) => ({ quantityDelta: dir }),
    totalCost: (dir) => ({ totalCost: dir }),
    referenceNumber: (dir) => ({ referenceNumber: dir }),
  };

  const [total, inboundAgg, outboundAgg] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.aggregate({
      where: { ...where, quantityDelta: { gt: 0 } },
      _count: { _all: true },
      _sum: { quantity: true },
    }),
    prisma.stockMovement.aggregate({
      where: { ...where, quantityDelta: { lt: 0 } },
      _count: { _all: true },
      _sum: { quantity: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const rows =
    total > 0
      ? await prisma.stockMovement.findMany({
          where,
          orderBy: [
            sortMap[query.sortBy](query.sortDir),
            { createdAt: "desc" },
            { id: "asc" },
          ],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            product: {
              select: {
                id: true,
                sku: true,
                name: true,
                unit: { select: { code: true } },
              },
            },
            warehouse: { select: { id: true, code: true, name: true } },
            createdBy: { select: { name: true, email: true } },
          },
        })
      : [];

  return {
    items: rows.map((row) => ({
      id: row.id,
      productId: row.productId,
      sku: row.product.sku,
      productName: row.product.name,
      unitCode: row.product.unit?.code ?? null,
      warehouseId: row.warehouseId,
      warehouseCode: row.warehouse.code,
      warehouseName: row.warehouse.name,
      movementType: row.movementType,
      quantity: toFixedNumber(row.quantity, 4),
      quantityDelta: toFixedNumber(row.quantityDelta, 4),
      quantityBefore: toFixedNumber(row.quantityBefore, 4),
      quantityAfter: toFixedNumber(row.quantityAfter, 4),
      unitCost: toFixedNumber(row.unitCost, 4),
      totalCost: toFixedNumber(row.totalCost, 2),
      referenceNumber: row.referenceNumber,
      reason: row.reason,
      notes: row.notes,
      adjustmentId: row.adjustmentId,
      transferId: row.transferId,
      salesInvoiceId: row.salesInvoiceId,
      goodsReceiptId: row.goodsReceiptId,
      actorName: row.createdBy?.name ?? null,
      actorEmail: row.createdBy?.email ?? null,
      occurredAt: row.occurredAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    })),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: pagination.total,
      totalPages: pagination.totalPages,
      hasNextPage: pagination.hasNextPage,
      hasPreviousPage: pagination.hasPreviousPage,
    },
    summary: {
      totalMovements: total,
      inboundMovements: inboundAgg._count._all,
      outboundMovements: outboundAgg._count._all,
      totalInboundUnits: toFixedNumber(inboundAgg._sum.quantity, 4),
      totalOutboundUnits: toFixedNumber(outboundAgg._sum.quantity, 4),
    },
  };
}

export async function listStockTransfers(
  actorUserId: string,
  companyId: string,
  rawQuery: StockTransferQueryInput = {},
  prismaClient?: PrismaClient
): Promise<StockTransferListResultDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseInventoryInput(
    stockTransferQuerySchema,
    rawQuery,
    "Invalid stock transfer filters."
  );
  const prisma = prismaClient ?? getPrismaClient();

  if (query.sourceWarehouseId) {
    await requireBranchInCompany(companyId, query.sourceWarehouseId, membership, prisma);
  }
  if (query.destinationWarehouseId) {
    await requireBranchInCompany(
      companyId,
      query.destinationWarehouseId,
      membership,
      prisma
    );
  }

  const { accessibleIds } = await getAccessibleWarehouses(
    companyId,
    membership,
    prisma,
    query.warehouseId
  );

  if (accessibleIds.length === 0) {
    return {
      items: [],
      pagination: {
        page: 1,
        pageSize: query.pageSize,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
      summary: {
        totalTransfers: 0,
        totalUnitsTransferred: 0,
        totalValueTransferred: 0,
      },
    };
  }

  const dateFilter = buildDateRangeFilter(query.dateFrom, query.dateTo);
  const where: Prisma.StockTransferWhereInput = {
    companyId,
    AND: [
      {
        OR: [
          { sourceWarehouseId: { in: accessibleIds } },
          { destinationWarehouseId: { in: accessibleIds } },
        ],
      },
      ...(query.sourceWarehouseId
        ? [{ sourceWarehouseId: query.sourceWarehouseId }]
        : []),
      ...(query.destinationWarehouseId
        ? [{ destinationWarehouseId: query.destinationWarehouseId }]
        : []),
    ],
    ...(dateFilter ? { transferredAt: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { referenceNumber: { contains: query.search, mode: "insensitive" } },
            { reason: { contains: query.search, mode: "insensitive" } },
            {
              sourceWarehouse: { name: { contains: query.search, mode: "insensitive" } },
            },
            {
              destinationWarehouse: {
                name: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              items: {
                some: {
                  product: {
                    OR: [
                      { sku: { contains: query.search, mode: "insensitive" } },
                      { name: { contains: query.search, mode: "insensitive" } },
                    ],
                  },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [total, itemAgg] = await Promise.all([
    prisma.stockTransfer.count({ where }),
    prisma.stockTransferItem.aggregate({
      where: {
        companyId,
        transfer: where,
      },
      _sum: { quantity: true, totalCost: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const rows =
    total > 0
      ? await prisma.stockTransfer.findMany({
          where,
          orderBy: [
            query.sortBy === "referenceNumber"
              ? { referenceNumber: query.sortDir }
              : { transferredAt: query.sortDir },
            { id: "asc" },
          ],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            sourceWarehouse: { select: { id: true, code: true, name: true } },
            destinationWarehouse: { select: { id: true, code: true, name: true } },
            createdBy: { select: { name: true, email: true } },
            items: {
              include: {
                product: {
                  select: {
                    id: true,
                    sku: true,
                    name: true,
                    unit: { select: { code: true } },
                  },
                },
              },
              orderBy: { product: { sku: "asc" } },
            },
          },
        })
      : [];

  return {
    items: rows.map(mapStockTransferRow),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: pagination.total,
      totalPages: pagination.totalPages,
      hasNextPage: pagination.hasNextPage,
      hasPreviousPage: pagination.hasPreviousPage,
    },
    summary: {
      totalTransfers: total,
      totalUnitsTransferred: toFixedNumber(itemAgg._sum.quantity, 4),
      totalValueTransferred: toFixedNumber(itemAgg._sum.totalCost, 2),
    },
  };
}

export async function listLowStockAlerts(
  actorUserId: string,
  companyId: string,
  rawQuery: LowStockAlertQueryInput = {},
  prismaClient?: PrismaClient
): Promise<LowStockAlertListResultDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseInventoryInput(
    lowStockAlertQuerySchema,
    rawQuery,
    "Invalid low-stock alert filters."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const { accessibleIds } = await getAccessibleWarehouses(
    companyId,
    membership,
    prisma,
    query.warehouseId
  );

  if (accessibleIds.length === 0) {
    return {
      items: [],
      pagination: {
        page: 1,
        pageSize: query.pageSize,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
      summary: {
        totalAlerts: 0,
        lowStockAlerts: 0,
        outOfStockAlerts: 0,
        negativeStockAlerts: 0,
        estimatedTotalReplenishmentCost: 0,
      },
    };
  }

  const [balances, uninitializedProducts] = await Promise.all([
    prisma.stockBalance.findMany({
      where: {
        companyId,
        warehouseId: { in: accessibleIds },
        product: {
          trackInventory: true,
          status: "ACTIVE",
        },
      },
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            purchasePrice: true,
            reorderPoint: true,
            minStockLevel: true,
            reorderQuantity: true,
            category: { select: { name: true } },
            unit: { select: { code: true } },
            preferredSupplier: { select: { id: true, name: true } },
          },
        },
      },
    }),
    !query.warehouseId
      ? prisma.product.findMany({
          where: {
            companyId,
            trackInventory: true,
            status: "ACTIVE",
            OR: [{ reorderPoint: { gt: 0 } }, { minStockLevel: { gt: 0 } }],
            stockBalances: {
              none: {
                warehouseId: { in: accessibleIds },
              },
            },
          },
          include: {
            category: { select: { name: true } },
            unit: { select: { code: true } },
            preferredSupplier: { select: { id: true, name: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const allAlerts: LowStockAlertRowDTO[] = [];

  for (const row of balances) {
    const qty = toFixedNumber(row.quantityOnHand, 4);
    const threshold = Math.max(row.product.reorderPoint, row.product.minStockLevel);
    const health = computeStockHealthStatus(
      qty,
      row.product.reorderPoint,
      row.product.minStockLevel
    );
    if (health === "IN_STOCK") {
      continue;
    }

    const shortageQty = Math.max(0, Number((threshold - qty).toFixed(4)));
    const suggestedOrderQty =
      row.product.reorderQuantity > 0
        ? Math.max(row.product.reorderQuantity, Math.ceil(shortageQty))
        : Math.max(1, Math.ceil(shortageQty));
    const purchasePrice = toFixedNumber(row.product.purchasePrice, 2);

    allAlerts.push({
      alertKey: `${row.productId}:${row.warehouseId}`,
      productId: row.productId,
      sku: row.product.sku,
      productName: row.product.name,
      categoryName: row.product.category?.name ?? null,
      unitCode: row.product.unit?.code ?? null,
      warehouseId: row.warehouseId,
      warehouseCode: row.warehouse.code,
      warehouseName: row.warehouse.name,
      quantityOnHand: qty,
      reorderPoint: row.product.reorderPoint,
      minStockLevel: row.product.minStockLevel,
      reorderQuantity: row.product.reorderQuantity,
      shortageQty,
      suggestedOrderQty,
      purchasePrice,
      estimatedReplenishmentCost: Number((suggestedOrderQty * purchasePrice).toFixed(2)),
      preferredSupplierId: row.product.preferredSupplier?.id ?? null,
      preferredSupplierName: row.product.preferredSupplier?.name ?? null,
      severity: health,
      isUninitialized: false,
    });
  }

  for (const product of uninitializedProducts) {
    const threshold = Math.max(product.reorderPoint, product.minStockLevel);
    const suggestedOrderQty =
      product.reorderQuantity > 0
        ? Math.max(product.reorderQuantity, threshold)
        : Math.max(1, threshold);
    const purchasePrice = toFixedNumber(product.purchasePrice, 2);

    allAlerts.push({
      alertKey: `${product.id}:uninitialized`,
      productId: product.id,
      sku: product.sku,
      productName: product.name,
      categoryName: product.category?.name ?? null,
      unitCode: product.unit?.code ?? null,
      warehouseId: null,
      warehouseCode: null,
      warehouseName: null,
      quantityOnHand: 0,
      reorderPoint: product.reorderPoint,
      minStockLevel: product.minStockLevel,
      reorderQuantity: product.reorderQuantity,
      shortageQty: threshold,
      suggestedOrderQty,
      purchasePrice,
      estimatedReplenishmentCost: Number((suggestedOrderQty * purchasePrice).toFixed(2)),
      preferredSupplierId: product.preferredSupplier?.id ?? null,
      preferredSupplierName: product.preferredSupplier?.name ?? null,
      severity: "OUT_OF_STOCK",
      isUninitialized: true,
    });
  }

  const summary = {
    totalAlerts: allAlerts.length,
    lowStockAlerts: allAlerts.filter((a) => a.severity === "LOW_STOCK").length,
    outOfStockAlerts: allAlerts.filter((a) => a.severity === "OUT_OF_STOCK").length,
    negativeStockAlerts: allAlerts.filter((a) => a.severity === "NEGATIVE").length,
    estimatedTotalReplenishmentCost: Number(
      allAlerts.reduce((acc, row) => acc + row.estimatedReplenishmentCost, 0).toFixed(2)
    ),
  };

  const searchLower = query.search.toLowerCase();
  const filtered = allAlerts.filter((alert) => {
    if (query.severity !== "ALL" && alert.severity !== query.severity) {
      return false;
    }
    if (!searchLower) return true;
    return (
      alert.sku.toLowerCase().includes(searchLower) ||
      alert.productName.toLowerCase().includes(searchLower) ||
      (alert.warehouseName?.toLowerCase().includes(searchLower) ?? false) ||
      (alert.warehouseCode?.toLowerCase().includes(searchLower) ?? false) ||
      (alert.preferredSupplierName?.toLowerCase().includes(searchLower) ?? false)
    );
  });

  filtered.sort((a, b) => {
    let cmp = 0;
    switch (query.sortBy) {
      case "sku":
        cmp = a.sku.localeCompare(b.sku);
        break;
      case "productName":
        cmp = a.productName.localeCompare(b.productName);
        break;
      case "quantityOnHand":
        cmp = a.quantityOnHand - b.quantityOnHand;
        break;
      case "shortage":
      default:
        cmp = a.shortageQty - b.shortageQty;
        break;
    }
    if (cmp !== 0) {
      return query.sortDir === "asc" ? cmp : -cmp;
    }
    return a.sku.localeCompare(b.sku);
  });

  const pagination = computePaginationWindow(query.page, query.pageSize, filtered.length);
  const paged = filtered.slice(pagination.skip, pagination.skip + pagination.take);

  return {
    items: paged,
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: pagination.total,
      totalPages: pagination.totalPages,
      hasNextPage: pagination.hasNextPage,
      hasPreviousPage: pagination.hasPreviousPage,
    },
    summary,
  };
}

export async function listWarehousesWithInventory(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
): Promise<WarehouseInventorySummaryDTO[]> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const { warehouses } = await getAccessibleWarehouses(
    companyId,
    membership,
    prisma,
    null,
    { includeNonWarehouseBranches: true }
  );

  if (warehouses.length === 0) {
    return [];
  }

  const warehouseIds = warehouses.map((w) => w.id);
  const balances = await prisma.stockBalance.findMany({
    where: {
      companyId,
      warehouseId: { in: warehouseIds },
      product: { status: { not: "ARCHIVED" } },
    },
    select: {
      warehouseId: true,
      quantityOnHand: true,
      totalValue: true,
      product: {
        select: {
          trackInventory: true,
          status: true,
          reorderPoint: true,
          minStockLevel: true,
        },
      },
    },
  });

  const statsMap = new Map<
    string,
    {
      skuCount: number;
      units: Prisma.Decimal;
      val: Prisma.Decimal;
      low: number;
      out: number;
    }
  >();

  for (const row of balances) {
    const entry = statsMap.get(row.warehouseId) ?? {
      skuCount: 0,
      units: ZERO,
      val: ZERO,
      low: 0,
      out: 0,
    };
    const qty = toFixedNumber(row.quantityOnHand, 4);
    entry.skuCount += 1;
    entry.units = entry.units.plus(row.quantityOnHand);
    entry.val = entry.val.plus(row.totalValue);

    if (row.product.trackInventory && row.product.status === "ACTIVE") {
      const health = computeStockHealthStatus(
        qty,
        row.product.reorderPoint,
        row.product.minStockLevel
      );
      if (health === "LOW_STOCK") entry.low += 1;
      if (health === "OUT_OF_STOCK" || health === "NEGATIVE") entry.out += 1;
    }
    statsMap.set(row.warehouseId, entry);
  }

  return warehouses.map((w) => {
    const stats = statsMap.get(w.id);
    return {
      ...w,
      skuCount: stats?.skuCount ?? 0,
      totalUnitsOnHand: toFixedNumber(stats?.units, 4),
      totalValuation: toFixedNumber(stats?.val, 2),
      lowStockCount: stats?.low ?? 0,
      outOfStockCount: stats?.out ?? 0,
    };
  });
}

export async function getStockMovementReport(
  actorUserId: string,
  companyId: string,
  rawQuery: StockReportQueryInput = {},
  prismaClient?: PrismaClient
): Promise<StockMovementReportDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseInventoryInput(
    stockReportQuerySchema,
    rawQuery,
    "Invalid stock movement report filters."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const { accessibleIds } = await getAccessibleWarehouses(
    companyId,
    membership,
    prisma,
    query.warehouseId
  );

  const warehouseBreakdown = await listWarehousesWithInventory(
    actorUserId,
    companyId,
    prisma
  );

  if (accessibleIds.length === 0) {
    return {
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      summary: {
        totalMovements: 0,
        totalInboundQty: 0,
        totalInboundValue: 0,
        totalOutboundQty: 0,
        totalOutboundValue: 0,
        netQtyChange: 0,
        currentUnitsOnHand: 0,
        currentInventoryValue: 0,
      },
      movementBreakdown: [],
      warehouseBreakdown,
      items: [],
      pagination: {
        page: 1,
        pageSize: query.pageSize,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    };
  }

  const dateFilter = buildDateRangeFilter(query.dateFrom, query.dateTo);
  const movementWhere: Prisma.StockMovementWhereInput = {
    companyId,
    warehouseId: { in: accessibleIds },
    ...(dateFilter ? { occurredAt: dateFilter } : {}),
  };

  const [groupedByType, periodMovements, postPeriodMovements, currentBalances] =
    await Promise.all([
      prisma.stockMovement.groupBy({
        by: ["movementType"],
        where: movementWhere,
        _count: { _all: true },
        _sum: { quantity: true, totalCost: true },
      }),
      prisma.stockMovement.findMany({
        where: movementWhere,
        select: {
          productId: true,
          quantityDelta: true,
          quantity: true,
          totalCost: true,
        },
      }),
      query.dateTo
        ? prisma.stockMovement.findMany({
            where: {
              companyId,
              warehouseId: { in: accessibleIds },
              occurredAt: { gt: new Date(`${query.dateTo}T23:59:59.999Z`) },
            },
            select: { productId: true, quantityDelta: true },
          })
        : Promise.resolve([]),
      prisma.stockBalance.findMany({
        where: {
          companyId,
          warehouseId: { in: accessibleIds },
          product: { status: { not: "ARCHIVED" } },
        },
        include: {
          product: {
            select: {
              id: true,
              sku: true,
              name: true,
              purchasePrice: true,
              category: { select: { name: true } },
              unit: { select: { code: true } },
            },
          },
        },
      }),
    ]);

  const periodProductStats = new Map<
    string,
    { inbound: Prisma.Decimal; outbound: Prisma.Decimal; net: Prisma.Decimal }
  >();
  let totalInboundQty = ZERO;
  let totalInboundValue = ZERO;
  let totalOutboundQty = ZERO;
  let totalOutboundValue = ZERO;
  let totalMovements = 0;

  for (const mov of periodMovements) {
    totalMovements += 1;
    const entry = periodProductStats.get(mov.productId) ?? {
      inbound: ZERO,
      outbound: ZERO,
      net: ZERO,
    };
    const delta = toDecimal(mov.quantityDelta);
    if (delta.gt(0)) {
      entry.inbound = entry.inbound.plus(delta);
      totalInboundQty = totalInboundQty.plus(delta);
      totalInboundValue = totalInboundValue.plus(mov.totalCost);
    } else {
      const absDelta = delta.abs();
      entry.outbound = entry.outbound.plus(absDelta);
      totalOutboundQty = totalOutboundQty.plus(absDelta);
      totalOutboundValue = totalOutboundValue.plus(mov.totalCost);
    }
    entry.net = entry.net.plus(delta);
    periodProductStats.set(mov.productId, entry);
  }

  const postPeriodNetByProduct = new Map<string, Prisma.Decimal>();
  for (const mov of postPeriodMovements) {
    const existing = postPeriodNetByProduct.get(mov.productId) ?? ZERO;
    postPeriodNetByProduct.set(mov.productId, existing.plus(mov.quantityDelta));
  }

  const currentByProduct = new Map<
    string,
    {
      sku: string;
      name: string;
      categoryName: string | null;
      unitCode: string | null;
      qty: Prisma.Decimal;
      val: Prisma.Decimal;
      fallbackCost: Prisma.Decimal;
    }
  >();

  let currentUnitsOnHand = ZERO;
  let currentInventoryValue = ZERO;

  for (const bal of currentBalances) {
    currentUnitsOnHand = currentUnitsOnHand.plus(bal.quantityOnHand);
    currentInventoryValue = currentInventoryValue.plus(bal.totalValue);
    const existing = currentByProduct.get(bal.productId);
    if (existing) {
      existing.qty = existing.qty.plus(bal.quantityOnHand);
      existing.val = existing.val.plus(bal.totalValue);
    } else {
      currentByProduct.set(bal.productId, {
        sku: bal.product.sku,
        name: bal.product.name,
        categoryName: bal.product.category?.name ?? null,
        unitCode: bal.product.unit?.code ?? null,
        qty: toDecimal(bal.quantityOnHand),
        val: toDecimal(bal.totalValue),
        fallbackCost: toDecimal(bal.product.purchasePrice),
      });
    }
  }

  // Include products that had period movements even if zero balance rows remain
  const missingProductIds = Array.from(periodProductStats.keys()).filter(
    (id) => !currentByProduct.has(id)
  );
  if (missingProductIds.length > 0) {
    const extraProducts = await prisma.product.findMany({
      where: { companyId, id: { in: missingProductIds } },
      select: {
        id: true,
        sku: true,
        name: true,
        purchasePrice: true,
        category: { select: { name: true } },
        unit: { select: { code: true } },
      },
    });
    for (const prod of extraProducts) {
      currentByProduct.set(prod.id, {
        sku: prod.sku,
        name: prod.name,
        categoryName: prod.category?.name ?? null,
        unitCode: prod.unit?.code ?? null,
        qty: ZERO,
        val: ZERO,
        fallbackCost: toDecimal(prod.purchasePrice),
      });
    }
  }

  const reportRows: StockReportProductRowDTO[] = [];
  for (const [productId, prod] of currentByProduct.entries()) {
    const period = periodProductStats.get(productId);
    const postNet = postPeriodNetByProduct.get(productId) ?? ZERO;
    const closingQtyDec = prod.qty.minus(postNet);
    const inboundDec = period?.inbound ?? ZERO;
    const outboundDec = period?.outbound ?? ZERO;
    const netDec = period?.net ?? ZERO;
    const openingQtyDec = closingQtyDec.minus(netDec);

    const avgCostDec = prod.qty.gt(0) ? prod.val.div(prod.qty) : prod.fallbackCost;
    const closingValueDec = query.dateTo ? closingQtyDec.times(avgCostDec) : prod.val;

    reportRows.push({
      productId,
      sku: prod.sku,
      productName: prod.name,
      categoryName: prod.categoryName,
      unitCode: prod.unitCode,
      openingQty: toFixedNumber(openingQtyDec, 4),
      inboundQty: toFixedNumber(inboundDec, 4),
      outboundQty: toFixedNumber(outboundDec, 4),
      netChange: toFixedNumber(netDec, 4),
      closingQty: toFixedNumber(closingQtyDec, 4),
      averageCost: toFixedNumber(avgCostDec, 4),
      closingValue: toFixedNumber(closingValueDec, 2),
    });
  }

  const searchLower = query.search.toLowerCase();
  const filteredRows = searchLower
    ? reportRows.filter(
        (r) =>
          r.sku.toLowerCase().includes(searchLower) ||
          r.productName.toLowerCase().includes(searchLower) ||
          (r.categoryName?.toLowerCase().includes(searchLower) ?? false)
      )
    : reportRows;

  filteredRows.sort((a, b) => {
    let cmp = 0;
    switch (query.sortBy) {
      case "sku":
        cmp = a.sku.localeCompare(b.sku);
        break;
      case "productName":
        cmp = a.productName.localeCompare(b.productName);
        break;
      case "inboundQty":
        cmp = a.inboundQty - b.inboundQty;
        break;
      case "outboundQty":
        cmp = a.outboundQty - b.outboundQty;
        break;
      case "netChange":
        cmp = a.netChange - b.netChange;
        break;
      case "closingValue":
      default:
        cmp = a.closingValue - b.closingValue;
        break;
    }
    if (cmp !== 0) {
      return query.sortDir === "asc" ? cmp : -cmp;
    }
    return a.sku.localeCompare(b.sku);
  });

  const pagination = computePaginationWindow(
    query.page,
    query.pageSize,
    filteredRows.length
  );

  return {
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    summary: {
      totalMovements,
      totalInboundQty: toFixedNumber(totalInboundQty, 4),
      totalInboundValue: toFixedNumber(totalInboundValue, 2),
      totalOutboundQty: toFixedNumber(totalOutboundQty, 4),
      totalOutboundValue: toFixedNumber(totalOutboundValue, 2),
      netQtyChange: toFixedNumber(totalInboundQty.minus(totalOutboundQty), 4),
      currentUnitsOnHand: toFixedNumber(currentUnitsOnHand, 4),
      currentInventoryValue: toFixedNumber(currentInventoryValue, 2),
    },
    movementBreakdown: groupedByType
      .map((group) => ({
        movementType: group.movementType,
        count: group._count._all,
        totalQuantity: toFixedNumber(group._sum.quantity, 4),
        totalCost: toFixedNumber(group._sum.totalCost, 2),
      }))
      .sort((a, b) => b.count - a.count),
    warehouseBreakdown: warehouseBreakdown.filter((w) => accessibleIds.includes(w.id)),
    items: filteredRows.slice(pagination.skip, pagination.skip + pagination.take),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: pagination.total,
      totalPages: pagination.totalPages,
      hasNextPage: pagination.hasNextPage,
      hasPreviousPage: pagination.hasPreviousPage,
    },
  };
}

export async function getProductInventorySnapshot(
  actorUserId: string,
  companyId: string,
  productId: string,
  prismaClient?: PrismaClient
): Promise<ProductInventorySnapshotDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const product = await prisma.product.findFirst({
    where: { id: productId, companyId },
    select: { id: true, reorderPoint: true, minStockLevel: true },
  });
  if (!product) {
    return { totalOnHand: 0, totalValue: 0, warehouses: [], recentMovements: [] };
  }

  const { accessibleIds } = await getAccessibleWarehouses(companyId, membership, prisma);
  if (accessibleIds.length === 0) {
    return { totalOnHand: 0, totalValue: 0, warehouses: [], recentMovements: [] };
  }

  const [balances, movementList] = await Promise.all([
    prisma.stockBalance.findMany({
      where: {
        companyId,
        productId,
        warehouseId: { in: accessibleIds },
      },
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
      },
      orderBy: { warehouse: { name: "asc" } },
    }),
    listStockMovements(
      actorUserId,
      companyId,
      { productId, page: 1, pageSize: 10, sortBy: "occurredAt", sortDir: "desc" },
      prisma
    ),
  ]);

  let totalOnHand = ZERO;
  let totalValue = ZERO;
  const warehouses = balances.map((bal) => {
    totalOnHand = totalOnHand.plus(bal.quantityOnHand);
    totalValue = totalValue.plus(bal.totalValue);
    const qty = toFixedNumber(bal.quantityOnHand, 4);
    return {
      warehouseId: bal.warehouseId,
      warehouseCode: bal.warehouse.code,
      warehouseName: bal.warehouse.name,
      quantityOnHand: qty,
      averageCost: toFixedNumber(bal.averageCost, 4),
      totalValue: toFixedNumber(bal.totalValue, 2),
      stockStatus: computeStockHealthStatus(
        qty,
        product.reorderPoint,
        product.minStockLevel
      ),
      lastMovementAt: bal.lastMovementAt ? bal.lastMovementAt.toISOString() : null,
    };
  });

  return {
    totalOnHand: toFixedNumber(totalOnHand, 4),
    totalValue: toFixedNumber(totalValue, 2),
    warehouses,
    recentMovements: movementList.items,
  };
}

export async function updateInventorySettings(
  actorUserId: string,
  companyId: string,
  input: InventorySettingsInput,
  prismaClient?: PrismaClient
): Promise<{ allowNegativeStock: boolean }> {
  await requireCompanyPermission(actorUserId, companyId, "company:update");
  const data = parseInventoryInput(
    inventorySettingsSchema,
    input,
    "Invalid inventory settings payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const updated = await tx.company.update({
      where: { id: companyId },
      data: { allowNegativeStock: data.allowNegativeStock },
      select: { allowNegativeStock: true },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "INVENTORY_SETTINGS_UPDATED",
        targetType: "Company",
        targetId: companyId,
        metadata: { allowNegativeStock: updated.allowNegativeStock },
      },
    });

    return { allowNegativeStock: updated.allowNegativeStock };
  });
}

export interface InventoryDocumentMovementLine {
  productId: string;
  quantity: Prisma.Decimal | number;
  unitCost?: Prisma.Decimal | number | null;
  notes?: string | null;
}

export interface AppliedDocumentStockMovement {
  productId: string;
  sku: string;
  trackInventory: boolean;
  movementId: string | null;
  quantityBefore: Prisma.Decimal;
  quantityAfter: Prisma.Decimal;
  unitCost: Prisma.Decimal;
  totalCost: Prisma.Decimal;
  inventoryValueDelta: Prisma.Decimal;
}

/**
 * Shared transactional stock movement executor for Sales and Purchasing documents.
 * Uses the same row-level locking (`FOR UPDATE` in canonical order), warehouse validation,
 * moving-weighted-average costing, and negative-stock protections as manual adjustments.
 */
export async function applyDocumentStockMovementsInTx(
  tx: Prisma.TransactionClient,
  params: {
    companyId: string;
    actorUserId: string;
    membership: VerifiedMembershipRecord;
    warehouseId: string;
    direction: "INBOUND" | "OUTBOUND";
    movementType: "PURCHASE_RECEIPT" | "SALE_OUT" | "RETURN_IN" | "ADJUSTMENT_OUT";
    referenceNumber: string;
    reason: string;
    occurredAt?: Date;
    notes?: string | null;
    salesInvoiceId?: string | null;
    goodsReceiptId?: string | null;
    lines: InventoryDocumentMovementLine[];
  }
): Promise<AppliedDocumentStockMovement[]> {
  if (params.lines.length === 0) {
    return [];
  }

  const occurredAt = params.occurredAt ?? new Date();
  const companyRows = await tx.$queryRaw<Array<{ allowNegativeStock: boolean }>>`
    SELECT "allowNegativeStock"
    FROM "companies"
    WHERE "id" = ${params.companyId}
    FOR SHARE
  `;
  const companyAllowNegativeStock = companyRows[0]?.allowNegativeStock ?? false;

  const warehouse = await assertValidActiveWarehouseInTx(
    tx,
    params.companyId,
    params.warehouseId,
    params.membership,
    "warehouseId"
  );

  const uniqueProductIds = Array.from(
    new Set(params.lines.map((line) => line.productId))
  );
  const products = await tx.product.findMany({
    where: { companyId: params.companyId, id: { in: uniqueProductIds } },
    select: {
      id: true,
      sku: true,
      name: true,
      status: true,
      trackInventory: true,
      allowBackorder: true,
      purchasePrice: true,
    },
  });
  const productMap = new Map(products.map((product) => [product.id, product]));

  const trackedPairs: Array<{ productId: string; warehouseId: string }> = [];
  for (let i = 0; i < params.lines.length; i += 1) {
    const line = params.lines[i]!;
    const product = productMap.get(line.productId);
    if (!product) {
      throw new InventoryServiceError(
        "PRODUCT_NOT_FOUND",
        "One or more selected products were not found in this company.",
        404,
        { [`items.${i}.productId`]: ["Selected product was not found in this company."] }
      );
    }
    if (product.status === "ARCHIVED" && params.movementType !== "RETURN_IN") {
      throw new InventoryServiceError(
        "PRODUCT_ARCHIVED",
        `Product ${product.sku} is archived and cannot be moved in inventory.`,
        409,
        {
          [`items.${i}.productId`]: ["Archived products cannot receive stock movements."],
        }
      );
    }
    if (product.trackInventory) {
      trackedPairs.push({ productId: product.id, warehouseId: warehouse.id });
    }
  }

  const lockedBalances = await lockStockBalancesInTx(tx, params.companyId, trackedPairs);
  const results: AppliedDocumentStockMovement[] = [];

  for (const line of params.lines) {
    const product = productMap.get(line.productId)!;
    const qtyDec = toDecimal(line.quantity).toDecimalPlaces(
      4,
      Prisma.Decimal.ROUND_HALF_UP
    );
    if (qtyDec.lte(0)) {
      throw new InventoryServiceError(
        "INVALID_INPUT",
        `Quantity for ${product.sku} must be greater than zero.`,
        400
      );
    }

    if (!product.trackInventory) {
      const unitCost = toDecimal(line.unitCost ?? product.purchasePrice).toDecimalPlaces(
        4,
        Prisma.Decimal.ROUND_HALF_UP
      );
      results.push({
        productId: product.id,
        sku: product.sku,
        trackInventory: false,
        movementId: null,
        quantityBefore: ZERO,
        quantityAfter: ZERO,
        unitCost,
        totalCost: qtyDec
          .times(unitCost)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
        inventoryValueDelta: ZERO,
      });
      continue;
    }

    const locked = lockedBalances.get(`${product.id}:${warehouse.id}`);
    if (!locked) {
      throw new InventoryServiceError(
        "NOT_FOUND",
        "Failed to initialize warehouse stock lock.",
        404
      );
    }

    const delta = params.direction === "OUTBOUND" ? qtyDec.negated() : qtyDec;
    const inboundUnitCost =
      params.direction === "INBOUND"
        ? line.unitCost !== null && line.unitCost !== undefined
          ? toDecimal(line.unitCost).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP)
          : toDecimal(product.purchasePrice)
        : null;

    const allowNegativeForLine =
      params.direction === "OUTBOUND"
        ? companyAllowNegativeStock || product.allowBackorder
        : companyAllowNegativeStock;

    const nextState = computeNextBalanceState({
      currentQty: locked.quantityOnHand,
      currentAvgCost: locked.averageCost,
      delta,
      inboundUnitCost,
      fallbackCost: toDecimal(product.purchasePrice),
      allowNegativeStock: allowNegativeForLine,
      productLabel: `${product.sku} (${product.name})`,
      warehouseLabel: `${warehouse.name} (${warehouse.code})`,
    });

    const inventoryValueDelta = nextState.nextTotalValue
      .minus(locked.totalValue)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    locked.quantityOnHand = nextState.quantityAfter;
    locked.averageCost = nextState.nextAverageCost;
    locked.totalValue = nextState.nextTotalValue;

    await tx.stockBalance.update({
      where: { id: locked.id },
      data: {
        quantityOnHand: nextState.quantityAfter,
        averageCost: nextState.nextAverageCost,
        totalValue: nextState.nextTotalValue,
        lastMovementAt: occurredAt,
      },
    });

    const movement = await tx.stockMovement.create({
      data: {
        companyId: params.companyId,
        productId: product.id,
        warehouseId: warehouse.id,
        movementType: params.movementType,
        quantity: qtyDec,
        quantityDelta: delta,
        quantityBefore: nextState.quantityBefore,
        quantityAfter: nextState.quantityAfter,
        unitCost: nextState.effectiveUnitCost,
        totalCost: nextState.movementTotalCost,
        referenceNumber: params.referenceNumber,
        reason: params.reason,
        notes: line.notes ?? params.notes ?? null,
        salesInvoiceId: params.salesInvoiceId ?? null,
        goodsReceiptId: params.goodsReceiptId ?? null,
        createdById: params.actorUserId,
        occurredAt,
      },
      select: { id: true },
    });

    results.push({
      productId: product.id,
      sku: product.sku,
      trackInventory: true,
      movementId: movement.id,
      quantityBefore: nextState.quantityBefore,
      quantityAfter: nextState.quantityAfter,
      unitCost: nextState.effectiveUnitCost,
      totalCost: nextState.movementTotalCost,
      inventoryValueDelta,
    });
  }

  return results;
}

/**
 * Resolves the branch IDs accessible to a membership for tenant/branch isolation in list queries.
 * Returns null when unrestricted (OWNER, ADMIN, or allBranches).
 */
export async function resolveAccessibleBranchScope(
  companyId: string,
  membership: VerifiedMembershipRecord,
  prismaClient?: PrismaClient,
  requestedBranchId?: string | null
): Promise<string[] | null> {
  if (requestedBranchId) {
    await requireBranchInCompany(companyId, requestedBranchId, membership, prismaClient);
    return [requestedBranchId];
  }

  if (
    membership.role === "OWNER" ||
    membership.role === "ADMIN" ||
    membership.allBranches
  ) {
    return null;
  }

  return membership.branchAssignments.map((entry) => entry.branchId);
}

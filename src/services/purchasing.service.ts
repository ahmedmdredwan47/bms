import "server-only";

import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  canMemberAccessBranch,
  requireCompanyPermission,
  TenantAuthorizationError,
  type VerifiedMembershipRecord,
} from "@/lib/auth/tenant";
import {
  assertAccessibleBranchInTx,
  CommercialServiceError,
  computeCommercialDocumentTotals,
  formatAddressBlock,
  generateDocumentNumber,
  getConstraintTargetText,
  isInvoiceOverdue,
  normalizeDocumentNumber,
  parseCommercialInput,
  roundMoney,
  roundQtyOrRate,
  toDec,
  toMoneyNumber,
  toQtyNumber,
  ZERO_DEC,
  type DiscountTypeValue,
  type PaymentMethodValue,
} from "@/services/commercial.shared";
import {
  applyDocumentStockMovementsInTx,
  InventoryServiceError,
  resolveAccessibleBranchScope,
} from "@/services/inventory.service";
import {
  AccountingServiceError,
  allocateProportionallyByWeight,
} from "@/services/accounting.shared";
import {
  getSystemAccountsMapInTx,
  postReversalJournalEntryInTx,
  postSystemJournalEntryInTx,
  resolveFinancialAccountInTx,
} from "@/services/accounting-posting.service";
import {
  computePaginationWindow,
  isPrismaUniqueViolation,
  type EntityAuditEventDTO,
  type PaginationMetaDTO,
} from "@/services/master-data.shared";
import {
  directSupplierBillInputSchema,
  generateSupplierBillFromPoSchema,
  purchaseOrderInputSchema,
  purchaseOrderQuerySchema,
  purchaseOrderStatusActionSchema,
  purchaseReceiptQuerySchema,
  receivePurchaseGoodsSchema,
  supplierBillQuerySchema,
  supplierPaymentInputSchema,
  supplierPaymentQuerySchema,
  type DirectSupplierBillInput,
  type GenerateSupplierBillFromPoInput,
  type PurchaseOrderInput,
  type PurchaseOrderQueryInput,
  type PurchaseOrderStatusActionInput,
  type PurchaseOrderStatusValue,
  type PurchaseReceiptQueryInput,
  type ReceivePurchaseGoodsInput,
  type SupplierBillQueryInput,
  type SupplierBillStatusValue,
  type SupplierPaymentInput,
  type SupplierPaymentQueryInput,
} from "@/validation/purchasing.schema";
import { voidDocumentSchema, type VoidDocumentInput } from "@/validation/sales.schema";

export interface PurchaseOrderItemDTO {
  id: string;
  lineNumber: number;
  productId: string;
  productSku: string;
  productName: string;
  unitCode: string | null;
  description: string | null;
  orderedQty: number;
  receivedQty: number;
  billedQty: number;
  remainingToReceive: number;
  remainingToBill: number;
  unitCost: number;
  grossAmount: number;
  discountType: DiscountTypeValue;
  discountValue: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
}

export interface PurchaseOrderRowDTO {
  id: string;
  poNumber: string;
  status: PurchaseOrderStatusValue;
  orderDate: string;
  expectedDate: string | null;
  orderedAt: string | null;
  receivedAt: string | null;
  supplierId: string;
  supplierName: string;
  supplierCode: string | null;
  branchId: string;
  branchCode: string;
  branchName: string;
  currency: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  totalAmount: number;
  itemCount: number;
  receiptCount: number;
  billCount: number;
  totalOrderedUnits: number;
  totalReceivedUnits: number;
  totalBilledUnits: number;
  createdAt: string;
}

export interface PurchaseReceiptRowDTO {
  id: string;
  receiptNumber: string;
  purchaseOrderId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  receivedAt: string;
  notes: string | null;
  receivedByName: string | null;
  itemCount: number;
  totalQuantityReceived: number;
  totalCost: number;
  items: Array<{
    id: string;
    purchaseOrderItemId: string;
    productId: string;
    productSku: string;
    productName: string;
    unitCode: string | null;
    quantityReceived: number;
    unitCost: number;
    totalCost: number;
  }>;
  createdAt: string;
}

export interface SupplierPaymentRowDTO {
  id: string;
  paymentNumber: string;
  referenceNumber: string | null;
  paymentDate: string;
  paymentMethod: PaymentMethodValue;
  amount: number;
  currency: string;
  notes: string | null;
  supplierBillId: string;
  billNumber: string;
  supplierId: string;
  supplierName: string;
  branchId: string;
  branchName: string;
  recordedByName: string | null;
  createdAt: string;
}

export interface SupplierBillRowDTO {
  id: string;
  billNumber: string;
  vendorInvoiceNumber: string | null;
  status: SupplierBillStatusValue;
  isOverdue: boolean;
  billDate: string;
  dueDate: string | null;
  supplierId: string;
  supplierName: string;
  supplierCode: string | null;
  branchId: string;
  branchCode: string;
  branchName: string;
  purchaseOrderId: string | null;
  poNumber: string | null;
  currency: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  itemCount: number;
  paymentCount: number;
  createdAt: string;
}

export interface SupplierBillDetailDTO extends SupplierBillRowDTO {
  discountType: DiscountTypeValue;
  discountValue: number;
  lineDiscountTotal: number;
  documentDiscountAmount: number;
  supplierNameSnapshot: string;
  supplierEmailSnapshot: string | null;
  supplierTaxIdSnapshot: string | null;
  supplierAddressSnapshot: string | null;
  notes: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  createdByName: string | null;
  items: Array<{
    id: string;
    lineNumber: number;
    purchaseOrderItemId: string | null;
    productId: string;
    productSku: string;
    productName: string;
    unitCode: string | null;
    description: string | null;
    quantity: number;
    unitCost: number;
    grossAmount: number;
    discountType: DiscountTypeValue;
    discountValue: number;
    discountAmount: number;
    taxRate: number;
    taxAmount: number;
    lineTotal: number;
  }>;
  payments: SupplierPaymentRowDTO[];
  auditLogs: EntityAuditEventDTO[];
}

export interface PurchaseOrderDetailDTO extends PurchaseOrderRowDTO {
  discountType: DiscountTypeValue;
  discountValue: number;
  lineDiscountTotal: number;
  documentDiscountAmount: number;
  supplierAddressSnapshot: string | null;
  notes: string | null;
  terms: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  approvedByName: string | null;
  createdByName: string | null;
  items: PurchaseOrderItemDTO[];
  receipts: PurchaseReceiptRowDTO[];
  bills: SupplierBillRowDTO[];
  auditLogs: EntityAuditEventDTO[];
}

export interface PurchasingMetadataDTO {
  companyCurrency: string;
  suppliers: Array<{
    id: string;
    code: string | null;
    name: string;
    email: string | null;
    paymentTerms: string | null;
    leadTimeDays: number | null;
  }>;
  warehouses: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  products: Array<{
    id: string;
    sku: string;
    name: string;
    unitCode: string | null;
    purchasePrice: number;
    taxRate: number;
    trackInventory: boolean;
    preferredSupplierId: string | null;
  }>;
}

function mapPurchasingUniqueError(error: unknown): never {
  const target = getConstraintTargetText(error);
  if (target.includes("idempotency")) {
    throw new CommercialServiceError(
      "DUPLICATE_PAYMENT",
      "This purchasing request has already been processed.",
      409
    );
  }
  if (target.includes("ponumber")) {
    throw new CommercialServiceError(
      "DUPLICATE_NUMBER",
      "Purchase order number already exists in this company.",
      409,
      { poNumber: ["Purchase order number is already in use."] }
    );
  }
  if (target.includes("receiptnumber")) {
    throw new CommercialServiceError(
      "DUPLICATE_NUMBER",
      "Goods receipt number already exists in this company.",
      409,
      { receiptNumber: ["Goods receipt number is already in use."] }
    );
  }
  if (target.includes("billnumber")) {
    throw new CommercialServiceError(
      "DUPLICATE_NUMBER",
      "Supplier bill number already exists in this company.",
      409,
      { billNumber: ["Supplier bill number is already in use."] }
    );
  }
  if (target.includes("referencenumber") || target.includes("paymentnumber")) {
    throw new CommercialServiceError(
      "DUPLICATE_PAYMENT",
      "A supplier payment with this payment or reference number has already been recorded.",
      409,
      { referenceNumber: ["Payment reference number is already in use."] }
    );
  }
  throw error;
}

function buildDateFilter(
  dateFrom: string | null,
  dateTo: string | null
): Prisma.DateTimeFilter | undefined {
  if (!dateFrom && !dateTo) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (dateFrom) filter.gte = new Date(`${dateFrom}T00:00:00.000Z`);
  if (dateTo) filter.lte = new Date(`${dateTo}T23:59:59.999Z`);
  return filter;
}

function assertRecordBranchAccess(
  membership: VerifiedMembershipRecord,
  branchId: string
): void {
  if (!canMemberAccessBranch(membership, branchId)) {
    throw new TenantAuthorizationError(
      "FORBIDDEN_BRANCH_ACCESS",
      "You do not have access to this warehouse/branch document.",
      403
    );
  }
}

async function resolvePurchaseDocumentLinesInTx(
  tx: Prisma.TransactionClient,
  companyId: string,
  supplierId: string,
  branchId: string,
  membership: VerifiedMembershipRecord,
  items: Array<{
    productId: string;
    description: string | null;
    quantity: number;
    unitCost: number;
    discountType: DiscountTypeValue;
    discountValue: number;
    taxRate: number;
    expenseAccountId?: string | null;
  }>,
  docDiscount: { discountType: DiscountTypeValue; discountValue: number }
) {
  const [branch, supplier, company] = await Promise.all([
    assertAccessibleBranchInTx(tx, companyId, branchId, membership, {
      requireWarehouse: true,
      fieldPath: "branchId",
    }),
    tx.supplier.findFirst({
      where: { id: supplierId, companyId },
      include: {
        addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
      },
    }),
    tx.company.findUnique({
      where: { id: companyId },
      select: { currency: true },
    }),
  ]);

  if (!supplier) {
    throw new CommercialServiceError(
      "SUPPLIER_NOT_FOUND",
      "Selected supplier does not exist in this company.",
      404,
      { supplierId: ["Selected supplier was not found."] }
    );
  }
  if (supplier.status === "ARCHIVED") {
    throw new CommercialServiceError(
      "ARCHIVED_REFERENCE",
      `Supplier "${supplier.name}" is archived and cannot be used on new orders.`,
      409,
      { supplierId: ["Archived suppliers cannot be selected."] }
    );
  }

  const productIds = Array.from(new Set(items.map((item) => item.productId)));
  const products = await tx.product.findMany({
    where: { companyId, id: { in: productIds } },
    select: {
      id: true,
      sku: true,
      name: true,
      status: true,
      trackInventory: true,
      unit: { select: { code: true } },
    },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  for (let i = 0; i < items.length; i += 1) {
    const product = productMap.get(items[i]!.productId);
    if (!product) {
      throw new CommercialServiceError(
        "PRODUCT_NOT_FOUND",
        "One or more selected products do not exist in this company.",
        404,
        { [`items.${i}.productId`]: ["Selected product was not found."] }
      );
    }
    if (product.status === "ARCHIVED") {
      throw new CommercialServiceError(
        "ARCHIVED_REFERENCE",
        `Product ${product.sku} is archived and cannot be purchased.`,
        409,
        { [`items.${i}.productId`]: ["Archived products cannot be selected."] }
      );
    }
  }

  const totals = computeCommercialDocumentTotals({
    lines: items.map((item) => ({
      quantity: item.quantity,
      unitAmount: item.unitCost,
      discountType: item.discountType,
      discountValue: item.discountValue,
      taxRate: item.taxRate,
    })),
    discountType: docDiscount.discountType,
    discountValue: docDiscount.discountValue,
  });

  const resolvedItems = items.map((item, idx) => {
    const product = productMap.get(item.productId)!;
    const calc = totals.lines[idx]!;
    return {
      lineNumber: calc.lineNumber,
      productId: product.id,
      productSku: product.sku,
      productName: product.name,
      trackInventory: product.trackInventory,
      unitCode: product.unit?.code ?? null,
      description: item.description,
      expenseAccountId: item.expenseAccountId ?? null,
      quantity: calc.quantity,
      unitCost: calc.unitAmount,
      grossAmount: calc.grossAmount,
      discountType: calc.discountType,
      discountValue: calc.discountValue,
      discountAmount: calc.discountAmount,
      taxRate: calc.taxRate,
      taxAmount: calc.taxAmount,
      lineTotal: calc.lineTotal,
    };
  });

  const primaryAddr =
    supplier.addresses.find((a) => a.isDefault) ?? supplier.addresses[0];

  return {
    branch,
    supplier,
    currency: company?.currency ?? "USD",
    totals,
    resolvedItems,
    supplierAddressSnapshot: formatAddressBlock(primaryAddr),
  };
}

async function syncSupplierPurchaseSummaryInTx(
  tx: Prisma.TransactionClient,
  params: {
    companyId: string;
    purchaseOrderId: string;
    supplierId: string;
    branchId: string;
    reference: string;
    status: PurchaseOrderStatusValue;
    orderDate: Date;
    expectedDate: Date | null;
    receivedDate: Date | null;
    itemCount: number;
    totalAmount: Prisma.Decimal;
    currency: string;
    notes: string | null;
  }
) {
  await tx.supplierPurchase.upsert({
    where: {
      purchaseOrderId_companyId: {
        purchaseOrderId: params.purchaseOrderId,
        companyId: params.companyId,
      },
    },
    update: {
      supplierId: params.supplierId,
      branchId: params.branchId,
      reference: params.reference,
      status: params.status,
      orderDate: params.orderDate,
      expectedDate: params.expectedDate,
      receivedDate: params.receivedDate,
      itemCount: params.itemCount,
      totalAmount: params.totalAmount,
      currency: params.currency,
      notes: params.notes,
    },
    create: {
      companyId: params.companyId,
      purchaseOrderId: params.purchaseOrderId,
      supplierId: params.supplierId,
      branchId: params.branchId,
      reference: params.reference,
      status: params.status,
      orderDate: params.orderDate,
      expectedDate: params.expectedDate,
      receivedDate: params.receivedDate,
      itemCount: params.itemCount,
      totalAmount: params.totalAmount,
      currency: params.currency,
      notes: params.notes,
    },
  });
}

export async function getPurchasingFormMetadata(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
): Promise<PurchasingMetadataDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const [company, suppliers, branches, products] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: { currency: true },
    }),
    prisma.supplier.findMany({
      where: { companyId, status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        email: true,
        paymentTerms: true,
        leadTimeDays: true,
      },
    }),
    prisma.branch.findMany({
      where: { companyId, isActive: true, isWarehouse: true },
      orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
      select: { id: true, code: true, name: true },
    }),
    prisma.product.findMany({
      where: { companyId, status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        sku: true,
        name: true,
        purchasePrice: true,
        taxRate: true,
        trackInventory: true,
        preferredSupplierId: true,
        unit: { select: { code: true } },
      },
    }),
  ]);

  return {
    companyCurrency: company?.currency ?? "USD",
    suppliers,
    warehouses: branches.filter((b) => canMemberAccessBranch(membership, b.id)),
    products: products.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      unitCode: p.unit?.code ?? null,
      purchasePrice: toMoneyNumber(p.purchasePrice),
      taxRate: Number(p.taxRate.toString()),
      trackInventory: p.trackInventory,
      preferredSupplierId: p.preferredSupplierId,
    })),
  };
}

export async function listPurchaseOrders(
  actorUserId: string,
  companyId: string,
  rawQuery: PurchaseOrderQueryInput = {},
  prismaClient?: PrismaClient
): Promise<{
  items: PurchaseOrderRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    draft: number;
    openOrders: number;
    receivedOrders: number;
    billedOrPaid: number;
    totalSpend: number;
  };
}> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseCommercialInput(
    purchaseOrderQuerySchema,
    rawQuery,
    "Invalid purchase order query filters."
  );
  const prisma = prismaClient ?? getPrismaClient();
  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );

  if (branchScope && branchScope.length === 0) {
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
        total: 0,
        draft: 0,
        openOrders: 0,
        receivedOrders: 0,
        billedOrPaid: 0,
        totalSpend: 0,
      },
    };
  }

  const baseScope: Prisma.PurchaseOrderWhereInput = {
    companyId,
    ...(branchScope ? { branchId: { in: branchScope } } : {}),
  };
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);
  const where: Prisma.PurchaseOrderWhereInput = {
    ...baseScope,
    ...(query.status !== "ALL" ? { status: query.status } : {}),
    ...(query.supplierId ? { supplierId: query.supplierId } : {}),
    ...(dateFilter ? { orderDate: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { poNumber: { contains: query.search, mode: "insensitive" } },
            { supplierNameSnapshot: { contains: query.search, mode: "insensitive" } },
            { supplier: { code: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, draft, openOrders, receivedOrders, billedOrPaid, spendAgg] =
    await Promise.all([
      prisma.purchaseOrder.count({ where }),
      prisma.purchaseOrder.count({ where: { ...baseScope, status: "DRAFT" } }),
      prisma.purchaseOrder.count({
        where: { ...baseScope, status: { in: ["ORDERED", "PARTIALLY_RECEIVED"] } },
      }),
      prisma.purchaseOrder.count({ where: { ...baseScope, status: "RECEIVED" } }),
      prisma.purchaseOrder.count({
        where: { ...baseScope, status: { in: ["BILLED", "PAID"] } },
      }),
      prisma.purchaseOrder.aggregate({
        where: { ...baseScope, status: { not: "CANCELLED" } },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
    ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.PurchaseOrderOrderByWithRelationInput
  > = {
    orderDate: (dir) => ({ orderDate: dir }),
    poNumber: (dir) => ({ poNumber: dir }),
    totalAmount: (dir) => ({ totalAmount: dir }),
    status: (dir) => ({ status: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  const rows =
    total > 0
      ? await prisma.purchaseOrder.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "asc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            supplier: { select: { id: true, name: true, code: true } },
            branch: { select: { id: true, code: true, name: true } },
            items: {
              select: { orderedQty: true, receivedQty: true, billedQty: true },
            },
            _count: { select: { receipts: true, bills: true } },
          },
        })
      : [];

  return {
    items: rows.map((row) => {
      let orderedSum = ZERO_DEC;
      let receivedSum = ZERO_DEC;
      let billedSum = ZERO_DEC;
      for (const item of row.items) {
        orderedSum = orderedSum.plus(item.orderedQty);
        receivedSum = receivedSum.plus(item.receivedQty);
        billedSum = billedSum.plus(item.billedQty);
      }

      return {
        id: row.id,
        poNumber: row.poNumber,
        status: row.status,
        orderDate: row.orderDate.toISOString(),
        expectedDate: row.expectedDate ? row.expectedDate.toISOString() : null,
        orderedAt: row.orderedAt ? row.orderedAt.toISOString() : null,
        receivedAt: row.receivedAt ? row.receivedAt.toISOString() : null,
        supplierId: row.supplierId,
        supplierName: row.supplierNameSnapshot,
        supplierCode: row.supplier.code,
        branchId: row.branchId,
        branchCode: row.branch.code,
        branchName: row.branch.name,
        currency: row.currency,
        subtotal: toMoneyNumber(row.subtotal),
        discountTotal: toMoneyNumber(row.discountTotal),
        taxTotal: toMoneyNumber(row.taxTotal),
        totalAmount: toMoneyNumber(row.totalAmount),
        itemCount: row.items.length,
        receiptCount: row._count.receipts,
        billCount: row._count.bills,
        totalOrderedUnits: toQtyNumber(orderedSum),
        totalReceivedUnits: toQtyNumber(receivedSum),
        totalBilledUnits: toQtyNumber(billedSum),
        createdAt: row.createdAt.toISOString(),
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
      total: spendAgg._count._all,
      draft,
      openOrders,
      receivedOrders,
      billedOrPaid,
      totalSpend: toMoneyNumber(spendAgg._sum.totalAmount),
    },
  };
}

export async function getPurchaseOrderById(
  actorUserId: string,
  companyId: string,
  purchaseOrderId: string,
  prismaClient?: PrismaClient
): Promise<PurchaseOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const record = await prisma.purchaseOrder.findFirst({
    where: { id: purchaseOrderId, companyId },
    include: {
      supplier: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, code: true, name: true } },
      approvedBy: { select: { name: true, email: true } },
      createdBy: { select: { name: true, email: true } },
      items: { orderBy: { lineNumber: "asc" } },
      receipts: {
        orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
        include: {
          warehouse: { select: { id: true, code: true, name: true } },
          supplier: { select: { id: true, name: true } },
          receivedBy: { select: { name: true, email: true } },
          items: { orderBy: { productSku: "asc" } },
        },
      },
      bills: {
        orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
        include: {
          supplier: { select: { id: true, name: true, code: true } },
          branch: { select: { id: true, code: true, name: true } },
          _count: { select: { items: true, payments: true } },
        },
      },
    },
  });

  if (!record) {
    throw new CommercialServiceError("NOT_FOUND", "Purchase order was not found.", 404);
  }
  assertRecordBranchAccess(membership, record.branchId);

  const auditLogs = await prisma.auditLog.findMany({
    where: { companyId, targetType: "PurchaseOrder", targetId: purchaseOrderId },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { actor: { select: { name: true, email: true } } },
  });

  let orderedSum = ZERO_DEC;
  let receivedSum = ZERO_DEC;
  let billedSum = ZERO_DEC;

  const items: PurchaseOrderItemDTO[] = record.items.map((item) => {
    orderedSum = orderedSum.plus(item.orderedQty);
    receivedSum = receivedSum.plus(item.receivedQty);
    billedSum = billedSum.plus(item.billedQty);
    const remRec = item.orderedQty.minus(item.receivedQty);
    const remBill = item.receivedQty.minus(item.billedQty);

    return {
      id: item.id,
      lineNumber: item.lineNumber,
      productId: item.productId,
      productSku: item.productSku,
      productName: item.productName,
      unitCode: item.unitCode,
      description: item.description,
      orderedQty: toQtyNumber(item.orderedQty),
      receivedQty: toQtyNumber(item.receivedQty),
      billedQty: toQtyNumber(item.billedQty),
      remainingToReceive: toQtyNumber(remRec),
      remainingToBill: Math.max(0, toQtyNumber(remBill)),
      unitCost: toQtyNumber(item.unitCost),
      grossAmount: toMoneyNumber(item.grossAmount),
      discountType: item.discountType,
      discountValue: toQtyNumber(item.discountValue),
      discountAmount: toMoneyNumber(item.discountAmount),
      taxRate: Number(item.taxRate.toString()),
      taxAmount: toMoneyNumber(item.taxAmount),
      lineTotal: toMoneyNumber(item.lineTotal),
    };
  });

  return {
    id: record.id,
    poNumber: record.poNumber,
    status: record.status,
    orderDate: record.orderDate.toISOString(),
    expectedDate: record.expectedDate ? record.expectedDate.toISOString() : null,
    orderedAt: record.orderedAt ? record.orderedAt.toISOString() : null,
    receivedAt: record.receivedAt ? record.receivedAt.toISOString() : null,
    supplierId: record.supplierId,
    supplierName: record.supplierNameSnapshot,
    supplierCode: record.supplier.code,
    branchId: record.branchId,
    branchCode: record.branch.code,
    branchName: record.branch.name,
    currency: record.currency,
    discountType: record.discountType,
    discountValue: toQtyNumber(record.discountValue),
    subtotal: toMoneyNumber(record.subtotal),
    lineDiscountTotal: toMoneyNumber(record.lineDiscountTotal),
    documentDiscountAmount: toMoneyNumber(record.documentDiscountAmount),
    discountTotal: toMoneyNumber(record.discountTotal),
    taxTotal: toMoneyNumber(record.taxTotal),
    totalAmount: toMoneyNumber(record.totalAmount),
    itemCount: items.length,
    receiptCount: record.receipts.length,
    billCount: record.bills.length,
    totalOrderedUnits: toQtyNumber(orderedSum),
    totalReceivedUnits: toQtyNumber(receivedSum),
    totalBilledUnits: toQtyNumber(billedSum),
    supplierAddressSnapshot: record.supplierAddressSnapshot,
    notes: record.notes,
    terms: record.terms,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    cancelReason: record.cancelReason,
    approvedByName: record.approvedBy?.name ?? record.approvedBy?.email ?? null,
    createdByName: record.createdBy?.name ?? record.createdBy?.email ?? null,
    createdAt: record.createdAt.toISOString(),
    items,
    receipts: record.receipts.map((rec) => {
      let totalQty = ZERO_DEC;
      let totalCost = ZERO_DEC;
      const mappedItems = rec.items.map((ri) => {
        totalQty = totalQty.plus(ri.quantityReceived);
        totalCost = totalCost.plus(ri.totalCost);
        return {
          id: ri.id,
          purchaseOrderItemId: ri.purchaseOrderItemId,
          productId: ri.productId,
          productSku: ri.productSku,
          productName: ri.productName,
          unitCode: ri.unitCode,
          quantityReceived: toQtyNumber(ri.quantityReceived),
          unitCost: toQtyNumber(ri.unitCost),
          totalCost: toMoneyNumber(ri.totalCost),
        };
      });

      return {
        id: rec.id,
        receiptNumber: rec.receiptNumber,
        purchaseOrderId: record.id,
        poNumber: record.poNumber,
        supplierId: rec.supplierId,
        supplierName: rec.supplier.name,
        warehouseId: rec.warehouseId,
        warehouseCode: rec.warehouse.code,
        warehouseName: rec.warehouse.name,
        receivedAt: rec.receivedAt.toISOString(),
        notes: rec.notes,
        receivedByName: rec.receivedBy?.name ?? rec.receivedBy?.email ?? null,
        itemCount: mappedItems.length,
        totalQuantityReceived: toQtyNumber(totalQty),
        totalCost: toMoneyNumber(totalCost),
        items: mappedItems,
        createdAt: rec.createdAt.toISOString(),
      };
    }),
    bills: record.bills.map((bill) => ({
      id: bill.id,
      billNumber: bill.billNumber,
      vendorInvoiceNumber: bill.vendorInvoiceNumber,
      status: bill.status,
      isOverdue: isInvoiceOverdue(bill.status, bill.dueDate, bill.balanceDue),
      billDate: bill.billDate.toISOString(),
      dueDate: bill.dueDate ? bill.dueDate.toISOString() : null,
      supplierId: bill.supplierId,
      supplierName: bill.supplierNameSnapshot,
      supplierCode: bill.supplier.code,
      branchId: bill.branchId,
      branchCode: bill.branch.code,
      branchName: bill.branch.name,
      purchaseOrderId: bill.purchaseOrderId,
      poNumber: record.poNumber,
      currency: bill.currency,
      subtotal: toMoneyNumber(bill.subtotal),
      discountTotal: toMoneyNumber(bill.discountTotal),
      taxTotal: toMoneyNumber(bill.taxTotal),
      totalAmount: toMoneyNumber(bill.totalAmount),
      paidAmount: toMoneyNumber(bill.paidAmount),
      balanceDue: toMoneyNumber(bill.balanceDue),
      itemCount: bill._count.items,
      paymentCount: bill._count.payments,
      createdAt: bill.createdAt.toISOString(),
    })),
    auditLogs: auditLogs.map((log) => ({
      id: log.id,
      action: log.action,
      actorName: log.actor?.name ?? null,
      actorEmail: log.actor?.email ?? null,
      createdAt: log.createdAt.toISOString(),
      metadata: log.metadata,
    })),
  };
}

export async function createPurchaseOrder(
  actorUserId: string,
  companyId: string,
  input: PurchaseOrderInput,
  prismaClient?: PrismaClient
): Promise<PurchaseOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseCommercialInput(
    purchaseOrderInputSchema,
    input,
    "Invalid purchase order payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const poNumber = data.poNumber ?? generateDocumentNumber("PO");
  const poNumberNormalized = normalizeDocumentNumber(poNumber);
  const orderDate = data.orderDate ? new Date(data.orderDate) : new Date();
  const expectedDate = data.expectedDate ? new Date(data.expectedDate) : null;

  try {
    const createdId = await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.purchaseOrder.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_NUMBER",
            "This purchase order has already been submitted.",
            409
          );
        }
      }

      const dup = await tx.purchaseOrder.findUnique({
        where: { companyId_poNumberNormalized: { companyId, poNumberNormalized } },
        select: { id: true },
      });
      if (dup) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Purchase order "${poNumber}" already exists in this company.`,
          409,
          { poNumber: [`PO "${poNumber}" is already in use.`] }
        );
      }

      const resolved = await resolvePurchaseDocumentLinesInTx(
        tx,
        companyId,
        data.supplierId,
        data.branchId,
        membership,
        data.items,
        { discountType: data.discountType, discountValue: data.discountValue }
      );

      const po = await tx.purchaseOrder.create({
        data: {
          companyId,
          branchId: resolved.branch.id,
          supplierId: resolved.supplier.id,
          poNumber,
          poNumberNormalized,
          idempotencyKey: data.idempotencyKey,
          status: "DRAFT",
          orderDate,
          expectedDate,
          currency: resolved.currency,
          supplierNameSnapshot: resolved.supplier.name,
          supplierAddressSnapshot: resolved.supplierAddressSnapshot,
          discountType: resolved.totals.discountType,
          discountValue: resolved.totals.discountValue,
          subtotal: resolved.totals.subtotal,
          lineDiscountTotal: resolved.totals.lineDiscountTotal,
          documentDiscountAmount: resolved.totals.documentDiscountAmount,
          discountTotal: resolved.totals.discountTotal,
          taxTotal: resolved.totals.taxTotal,
          totalAmount: resolved.totals.totalAmount,
          notes: data.notes,
          terms: data.terms,
          createdById: actorUserId,
          updatedById: actorUserId,
          items: {
            create: resolved.resolvedItems.map((line) => ({
              lineNumber: line.lineNumber,
              productId: line.productId,
              productSku: line.productSku,
              productName: line.productName,
              unitCode: line.unitCode,
              description: line.description,
              orderedQty: line.quantity,
              unitCost: line.unitCost,
              grossAmount: line.grossAmount,
              discountType: line.discountType,
              discountValue: line.discountValue,
              discountAmount: line.discountAmount,
              taxRate: line.taxRate,
              taxAmount: line.taxAmount,
              lineTotal: line.lineTotal,
            })),
          },
        },
        select: { id: true },
      });

      await syncSupplierPurchaseSummaryInTx(tx, {
        companyId,
        purchaseOrderId: po.id,
        supplierId: resolved.supplier.id,
        branchId: resolved.branch.id,
        reference: poNumber,
        status: "DRAFT",
        orderDate,
        expectedDate,
        receivedDate: null,
        itemCount: resolved.resolvedItems.length,
        totalAmount: resolved.totals.totalAmount,
        currency: resolved.currency,
        notes: data.notes,
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "PURCHASE_ORDER_CREATED",
          targetType: "PurchaseOrder",
          targetId: po.id,
          metadata: {
            poNumber,
            supplierId: resolved.supplier.id,
            totalAmount: toMoneyNumber(resolved.totals.totalAmount),
          },
        },
      });

      return po.id;
    });

    return getPurchaseOrderById(actorUserId, companyId, createdId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapPurchasingUniqueError(error);
    }
    throw error;
  }
}

export async function updatePurchaseOrder(
  actorUserId: string,
  companyId: string,
  purchaseOrderId: string,
  input: PurchaseOrderInput,
  prismaClient?: PrismaClient
): Promise<PurchaseOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseCommercialInput(
    purchaseOrderInputSchema,
    input,
    "Invalid purchase order payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  try {
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: PurchaseOrderStatusValue;
          branchId: string;
          poNumber: string;
          orderDate: Date;
        }>
      >`
        SELECT "id", "status", "branchId", "poNumber", "orderDate"
        FROM "purchase_orders"
        WHERE "id" = ${purchaseOrderId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;
      const existing = locked[0];
      if (!existing) {
        throw new CommercialServiceError(
          "NOT_FOUND",
          "Purchase order was not found.",
          404
        );
      }
      assertRecordBranchAccess(membership, existing.branchId);

      if (existing.status !== "DRAFT") {
        throw new CommercialServiceError(
          "DOCUMENT_FINALIZED",
          `Purchase order ${existing.poNumber} is ${existing.status} and cannot be edited.`,
          409
        );
      }

      const poNumber = data.poNumber ?? existing.poNumber;
      const poNumberNormalized = normalizeDocumentNumber(poNumber);
      const dup = await tx.purchaseOrder.findFirst({
        where: { companyId, poNumberNormalized, id: { not: purchaseOrderId } },
        select: { id: true },
      });
      if (dup) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Purchase order "${poNumber}" already exists in this company.`,
          409,
          { poNumber: [`PO "${poNumber}" is already in use.`] }
        );
      }

      const resolved = await resolvePurchaseDocumentLinesInTx(
        tx,
        companyId,
        data.supplierId,
        data.branchId,
        membership,
        data.items,
        { discountType: data.discountType, discountValue: data.discountValue }
      );

      const orderDate = data.orderDate ? new Date(data.orderDate) : existing.orderDate;
      const expectedDate = data.expectedDate ? new Date(data.expectedDate) : null;

      await tx.purchaseOrderItem.deleteMany({
        where: { purchaseOrderId, companyId },
      });
      await tx.purchaseOrder.update({
        where: { id_companyId: { id: purchaseOrderId, companyId } },
        data: {
          branchId: resolved.branch.id,
          supplierId: resolved.supplier.id,
          poNumber,
          poNumberNormalized,
          orderDate,
          expectedDate,
          supplierNameSnapshot: resolved.supplier.name,
          supplierAddressSnapshot: resolved.supplierAddressSnapshot,
          discountType: resolved.totals.discountType,
          discountValue: resolved.totals.discountValue,
          subtotal: resolved.totals.subtotal,
          lineDiscountTotal: resolved.totals.lineDiscountTotal,
          documentDiscountAmount: resolved.totals.documentDiscountAmount,
          discountTotal: resolved.totals.discountTotal,
          taxTotal: resolved.totals.taxTotal,
          totalAmount: resolved.totals.totalAmount,
          notes: data.notes,
          terms: data.terms,
          updatedById: actorUserId,
          items: {
            create: resolved.resolvedItems.map((line) => ({
              lineNumber: line.lineNumber,
              productId: line.productId,
              productSku: line.productSku,
              productName: line.productName,
              unitCode: line.unitCode,
              description: line.description,
              orderedQty: line.quantity,
              unitCost: line.unitCost,
              grossAmount: line.grossAmount,
              discountType: line.discountType,
              discountValue: line.discountValue,
              discountAmount: line.discountAmount,
              taxRate: line.taxRate,
              taxAmount: line.taxAmount,
              lineTotal: line.lineTotal,
            })),
          },
        },
      });

      await syncSupplierPurchaseSummaryInTx(tx, {
        companyId,
        purchaseOrderId,
        supplierId: resolved.supplier.id,
        branchId: resolved.branch.id,
        reference: poNumber,
        status: "DRAFT",
        orderDate,
        expectedDate,
        receivedDate: null,
        itemCount: resolved.resolvedItems.length,
        totalAmount: resolved.totals.totalAmount,
        currency: resolved.currency,
        notes: data.notes,
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "PURCHASE_ORDER_UPDATED",
          targetType: "PurchaseOrder",
          targetId: purchaseOrderId,
          metadata: {
            poNumber,
            totalAmount: toMoneyNumber(resolved.totals.totalAmount),
          },
        },
      });
    });

    return getPurchaseOrderById(actorUserId, companyId, purchaseOrderId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapPurchasingUniqueError(error);
    }
    throw error;
  }
}

export async function actOnPurchaseOrderStatus(
  actorUserId: string,
  companyId: string,
  purchaseOrderId: string,
  input: PurchaseOrderStatusActionInput,
  prismaClient?: PrismaClient
): Promise<PurchaseOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    purchaseOrderStatusActionSchema,
    input,
    "Invalid purchase order action."
  );
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        status: PurchaseOrderStatusValue;
        branchId: string;
        poNumber: string;
      }>
    >`
      SELECT "id", "status", "branchId", "poNumber"
      FROM "purchase_orders"
      WHERE "id" = ${purchaseOrderId} AND "companyId" = ${companyId}
      FOR UPDATE
    `;
    const po = locked[0];
    if (!po) {
      throw new CommercialServiceError("NOT_FOUND", "Purchase order was not found.", 404);
    }
    assertRecordBranchAccess(membership, po.branchId);

    const now = new Date();
    if (data.action === "ISSUE") {
      if (po.status !== "DRAFT") {
        throw new CommercialServiceError(
          "INVALID_STATUS_TRANSITION",
          `Only DRAFT purchase orders can be issued (current: ${po.status}).`,
          409
        );
      }

      await tx.purchaseOrder.update({
        where: { id_companyId: { id: purchaseOrderId, companyId } },
        data: {
          status: "ORDERED",
          orderedAt: now,
          approvedById: actorUserId,
          updatedById: actorUserId,
        },
      });
      await tx.supplierPurchase.updateMany({
        where: { companyId, purchaseOrderId },
        data: { status: "ORDERED" },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "PURCHASE_ORDER_ISSUED",
          targetType: "PurchaseOrder",
          targetId: purchaseOrderId,
          metadata: { poNumber: po.poNumber },
        },
      });
    } else {
      if (po.status !== "DRAFT" && po.status !== "ORDERED") {
        throw new CommercialServiceError(
          "DOCUMENT_FINALIZED",
          `Purchase order ${po.poNumber} in ${po.status} status cannot be cancelled.`,
          409
        );
      }
      const [receiptCount, billCount] = await Promise.all([
        tx.purchaseReceipt.count({ where: { companyId, purchaseOrderId } }),
        tx.supplierBill.count({
          where: { companyId, purchaseOrderId, status: { not: "VOID" } },
        }),
      ]);
      if (receiptCount > 0 || billCount > 0) {
        throw new CommercialServiceError(
          "DOCUMENT_FINALIZED",
          "Cannot cancel a purchase order that already has goods receipts or bills.",
          409
        );
      }

      await tx.purchaseOrder.update({
        where: { id_companyId: { id: purchaseOrderId, companyId } },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancelReason: data.cancelReason,
          updatedById: actorUserId,
        },
      });
      await tx.supplierPurchase.updateMany({
        where: { companyId, purchaseOrderId },
        data: { status: "CANCELLED" },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "PURCHASE_ORDER_CANCELLED",
          targetType: "PurchaseOrder",
          targetId: purchaseOrderId,
          metadata: { poNumber: po.poNumber, cancelReason: data.cancelReason },
        },
      });
    }
  });

  return getPurchaseOrderById(actorUserId, companyId, purchaseOrderId, prisma);
}

/**
 * Records a goods receipt against an ORDERED or PARTIALLY_RECEIVED purchase order.
 * Enforces remaining quantities, updates inventory via `applyDocumentStockMovementsInTx`
 * (`PURCHASE_RECEIPT`), recalculates moving-weighted-average warehouse cost, and updates PO status.
 */
export async function receivePurchaseOrderGoods(
  actorUserId: string,
  companyId: string,
  purchaseOrderId: string,
  input: ReceivePurchaseGoodsInput,
  prismaClient?: PrismaClient
): Promise<PurchaseOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    receivePurchaseGoodsSchema,
    input,
    "Invalid goods receipt payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const receiptNumber = data.receiptNumber ?? generateDocumentNumber("GRN");
  const receiptNumberNormalized = normalizeDocumentNumber(receiptNumber);
  const receivedAt = data.receivedAt ? new Date(data.receivedAt) : new Date();

  try {
    await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.purchaseReceipt.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_NUMBER",
            "This goods receipt has already been processed.",
            409
          );
        }
      }

      const dup = await tx.purchaseReceipt.findUnique({
        where: {
          companyId_receiptNumberNormalized: { companyId, receiptNumberNormalized },
        },
        select: { id: true },
      });
      if (dup) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Receipt number "${receiptNumber}" already exists in this company.`,
          409,
          { receiptNumber: [`Receipt "${receiptNumber}" is already in use.`] }
        );
      }

      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: PurchaseOrderStatusValue;
          branchId: string;
          supplierId: string;
          poNumber: string;
        }>
      >`
        SELECT "id", "status", "branchId", "supplierId", "poNumber"
        FROM "purchase_orders"
        WHERE "id" = ${purchaseOrderId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;
      const po = locked[0];
      if (!po) {
        throw new CommercialServiceError(
          "NOT_FOUND",
          "Purchase order was not found.",
          404
        );
      }
      assertRecordBranchAccess(membership, po.branchId);

      if (po.status !== "ORDERED" && po.status !== "PARTIALLY_RECEIVED") {
        throw new CommercialServiceError(
          "INVALID_STATUS_TRANSITION",
          `Purchase order ${po.poNumber} in ${po.status} status cannot receive goods.`,
          409
        );
      }

      const poItems = await tx.purchaseOrderItem.findMany({
        where: { companyId, purchaseOrderId: po.id },
        orderBy: { lineNumber: "asc" },
      });
      const poItemMap = new Map(poItems.map((item) => [item.id, item]));

      const receiptLines: Array<{
        poItem: (typeof poItems)[number];
        qtyReceived: Prisma.Decimal;
        effectiveUnitCost: Prisma.Decimal;
        lineReceiptCost: Prisma.Decimal;
      }> = [];

      for (let i = 0; i < data.items.length; i += 1) {
        const reqItem = data.items[i]!;
        const poItem = poItemMap.get(reqItem.purchaseOrderItemId);
        if (!poItem) {
          throw new CommercialServiceError(
            "NOT_FOUND",
            "One or more selected purchase order lines do not belong to this PO.",
            404,
            { [`items.${i}.purchaseOrderItemId`]: ["Invalid purchase order line."] }
          );
        }

        const qtyDec = roundQtyOrRate(toDec(reqItem.quantityReceived));
        const remaining = poItem.orderedQty.minus(poItem.receivedQty);
        if (qtyDec.gt(remaining)) {
          throw new CommercialServiceError(
            "OVER_RECEIPT",
            `Cannot receive ${qtyDec.toString()} of ${poItem.productSku}; only ${remaining.toString()} remaining on ${po.poNumber}.`,
            409,
            {
              [`items.${i}.quantityReceived`]: [
                `Maximum receivable quantity is ${remaining.toString()}.`,
              ],
            }
          );
        }

        const netLineCost = poItem.grossAmount.minus(poItem.discountAmount);
        const effectiveUnitCost = poItem.orderedQty.gt(0)
          ? roundQtyOrRate(netLineCost.div(poItem.orderedQty))
          : poItem.unitCost;
        const lineReceiptCost = roundMoney(qtyDec.times(effectiveUnitCost));

        receiptLines.push({
          poItem,
          qtyReceived: qtyDec,
          effectiveUnitCost,
          lineReceiptCost,
        });
      }

      const receipt = await tx.purchaseReceipt.create({
        data: {
          companyId,
          purchaseOrderId: po.id,
          warehouseId: po.branchId,
          supplierId: po.supplierId,
          receiptNumber,
          receiptNumberNormalized,
          idempotencyKey: data.idempotencyKey,
          receivedAt,
          notes: data.notes,
          receivedById: actorUserId,
        },
        select: { id: true },
      });

      const appliedMovements = await applyDocumentStockMovementsInTx(tx, {
        companyId,
        actorUserId,
        membership,
        warehouseId: po.branchId,
        direction: "INBOUND",
        movementType: "PURCHASE_RECEIPT",
        referenceNumber: receiptNumber,
        reason: `Goods receipt ${receiptNumber} for PO ${po.poNumber}`,
        occurredAt: receivedAt,
        notes: data.notes,
        goodsReceiptId: receipt.id,
        lines: receiptLines.map((line) => ({
          productId: line.poItem.productId,
          quantity: line.qtyReceived,
          unitCost: line.effectiveUnitCost,
        })),
      });

      const inventoryIncrease = roundMoney(
        appliedMovements
          .filter((m) => m.trackInventory)
          .reduce((acc, m) => acc.plus(m.inventoryValueDelta), ZERO_DEC)
      );
      const nonTrackedCost = roundMoney(
        receiptLines.reduce(
          (acc, line, idx) =>
            !appliedMovements[idx]?.trackInventory ? acc.plus(line.lineReceiptCost) : acc,
          ZERO_DEC
        )
      );
      const grniTotal = roundMoney(
        receiptLines.reduce((acc, line) => acc.plus(line.lineReceiptCost), ZERO_DEC)
      );

      if (grniTotal.gt(0) || inventoryIncrease.gt(0)) {
        const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
        const invAccount = setup.requireBySystemCode("INVENTORY_ASSET");
        const directPurchasesAccount = setup.requireBySystemCode("DIRECT_PURCHASES");
        const grniAccount = setup.requireBySystemCode("GRNI_ACCRUED");
        const varianceAccount = setup.requireBySystemCode("PURCHASE_VARIANCE");
        const variance = roundMoney(
          inventoryIncrease.plus(nonTrackedCost).minus(grniTotal)
        );

        await postSystemJournalEntryInTx(tx, {
          companyId,
          branchId: po.branchId,
          entryDate: receivedAt,
          sourceType: "PURCHASE_RECEIPT",
          sourceId: receipt.id,
          reference: receiptNumber,
          description: `Goods receipt ${receiptNumber} for PO ${po.poNumber}`,
          currency: setup.company.currency,
          postedById: actorUserId,
          createdById: actorUserId,
          lines: [
            ...(inventoryIncrease.gt(0)
              ? [
                  {
                    accountId: invAccount.id,
                    branchId: po.branchId,
                    debit: inventoryIncrease,
                    description: `Inventory received on ${receiptNumber}`,
                  },
                ]
              : []),
            ...(nonTrackedCost.gt(0)
              ? [
                  {
                    accountId: directPurchasesAccount.id,
                    branchId: po.branchId,
                    supplierId: po.supplierId,
                    debit: nonTrackedCost,
                    description: `Non-inventory PO receipt ${receiptNumber}`,
                  },
                ]
              : []),
            ...(grniTotal.gt(0)
              ? [
                  {
                    accountId: grniAccount.id,
                    branchId: po.branchId,
                    supplierId: po.supplierId,
                    credit: grniTotal,
                    description: `Accrued GRNI for PO ${po.poNumber}`,
                  },
                ]
              : []),
            ...(variance.gt(0)
              ? [
                  {
                    accountId: varianceAccount.id,
                    branchId: po.branchId,
                    credit: variance,
                    description: `Receipt rounding variance (${receiptNumber})`,
                  },
                ]
              : variance.lt(0)
                ? [
                    {
                      accountId: varianceAccount.id,
                      branchId: po.branchId,
                      debit: variance.abs(),
                      description: `Receipt rounding variance (${receiptNumber})`,
                    },
                  ]
                : []),
          ],
        });
      }

      await tx.purchaseReceiptItem.createMany({
        data: receiptLines.map((line) => ({
          companyId,
          receiptId: receipt.id,
          purchaseOrderItemId: line.poItem.id,
          productId: line.poItem.productId,
          productSku: line.poItem.productSku,
          productName: line.poItem.productName,
          unitCode: line.poItem.unitCode,
          quantityReceived: line.qtyReceived,
          unitCost: line.effectiveUnitCost,
          totalCost: line.lineReceiptCost,
        })),
      });

      const receivedDeltaMap = new Map<string, Prisma.Decimal>(
        receiptLines.map((line) => [line.poItem.id, line.qtyReceived])
      );

      for (const line of receiptLines) {
        const nextReceived = line.poItem.receivedQty.plus(line.qtyReceived);
        await tx.purchaseOrderItem.update({
          where: { id_companyId: { id: line.poItem.id, companyId } },
          data: { receivedQty: nextReceived },
        });
      }

      const allFullyReceived = poItems.every((item) => {
        const delta = receivedDeltaMap.get(item.id) ?? ZERO_DEC;
        return item.receivedQty.plus(delta).gte(item.orderedQty);
      });

      const nextStatus: PurchaseOrderStatusValue = allFullyReceived
        ? "RECEIVED"
        : "PARTIALLY_RECEIVED";

      await tx.purchaseOrder.update({
        where: { id_companyId: { id: po.id, companyId } },
        data: {
          status: nextStatus,
          receivedAt: allFullyReceived ? receivedAt : null,
          updatedById: actorUserId,
        },
      });
      await tx.supplierPurchase.updateMany({
        where: { companyId, purchaseOrderId: po.id },
        data: {
          status: nextStatus,
          ...(allFullyReceived ? { receivedDate: receivedAt } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "PURCHASE_GOODS_RECEIVED",
          targetType: "PurchaseOrder",
          targetId: po.id,
          metadata: {
            poNumber: po.poNumber,
            receiptId: receipt.id,
            receiptNumber,
            nextStatus,
            lineCount: receiptLines.length,
          },
        },
      });
    });

    return getPurchaseOrderById(actorUserId, companyId, purchaseOrderId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError ||
      error instanceof InventoryServiceError ||
      error instanceof AccountingServiceError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapPurchasingUniqueError(error);
    }
    throw error;
  }
}

export async function generateSupplierBillFromPurchaseOrder(
  actorUserId: string,
  companyId: string,
  purchaseOrderId: string,
  input: GenerateSupplierBillFromPoInput = {},
  prismaClient?: PrismaClient
): Promise<SupplierBillDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    generateSupplierBillFromPoSchema,
    input,
    "Invalid supplier bill payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const billNumber = data.billNumber ?? generateDocumentNumber("BILL");
  const billNumberNormalized = normalizeDocumentNumber(billNumber);
  const billDate = data.billDate ? new Date(data.billDate) : new Date();
  const dueDate = data.dueDate ? new Date(data.dueDate) : null;

  try {
    const billId = await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.supplierBill.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_NUMBER",
            "This supplier bill has already been generated.",
            409
          );
        }
      }

      const dup = await tx.supplierBill.findUnique({
        where: { companyId_billNumberNormalized: { companyId, billNumberNormalized } },
        select: { id: true },
      });
      if (dup) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Bill number "${billNumber}" already exists in this company.`,
          409,
          { billNumber: [`Bill number "${billNumber}" is already in use.`] }
        );
      }

      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: PurchaseOrderStatusValue;
          branchId: string;
          supplierId: string;
          poNumber: string;
        }>
      >`
        SELECT "id", "status", "branchId", "supplierId", "poNumber"
        FROM "purchase_orders"
        WHERE "id" = ${purchaseOrderId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;
      const poHead = locked[0];
      if (!poHead) {
        throw new CommercialServiceError(
          "NOT_FOUND",
          "Purchase order was not found.",
          404
        );
      }
      assertRecordBranchAccess(membership, poHead.branchId);

      if (
        poHead.status !== "PARTIALLY_RECEIVED" &&
        poHead.status !== "RECEIVED" &&
        poHead.status !== "BILLED"
      ) {
        throw new CommercialServiceError(
          "INVALID_STATUS_TRANSITION",
          `Purchase order ${poHead.poNumber} must have received goods before generating a supplier bill (current: ${poHead.status}).`,
          409
        );
      }

      const po = await tx.purchaseOrder.findFirst({
        where: { id: purchaseOrderId, companyId },
        include: {
          supplier: {
            include: {
              addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
            },
          },
          items: { orderBy: { lineNumber: "asc" } },
        },
      });
      if (!po) {
        throw new CommercialServiceError(
          "NOT_FOUND",
          "Purchase order was not found.",
          404
        );
      }

      const itemMap = new Map(po.items.map((item) => [item.id, item]));
      const targetItems =
        data.items && data.items.length > 0
          ? data.items.map((req, idx) => {
              const found = itemMap.get(req.purchaseOrderItemId);
              if (!found) {
                throw new CommercialServiceError(
                  "NOT_FOUND",
                  "One or more PO lines were not found.",
                  404,
                  { [`items.${idx}.purchaseOrderItemId`]: ["Invalid PO line."] }
                );
              }
              return { poItem: found, qty: roundQtyOrRate(toDec(req.quantity)), idx };
            })
          : po.items
              .filter((item) => item.receivedQty.gt(item.billedQty))
              .map((item, idx) => ({
                poItem: item,
                qty: roundQtyOrRate(item.receivedQty.minus(item.billedQty)),
                idx,
              }));

      if (targetItems.length === 0) {
        throw new CommercialServiceError(
          "OVER_BILLING",
          `All received quantities on ${po.poNumber} have already been billed.`,
          409
        );
      }

      for (const entry of targetItems) {
        const unbilledReceived = entry.poItem.receivedQty.minus(entry.poItem.billedQty);
        if (entry.qty.gt(unbilledReceived)) {
          throw new CommercialServiceError(
            "OVER_BILLING",
            `Cannot bill ${entry.qty.toString()} of ${entry.poItem.productSku}; only ${unbilledReceived.toString()} unbilled received units remain.`,
            409,
            {
              [`items.${entry.idx}.quantity`]: [
                `Maximum billable quantity is ${unbilledReceived.toString()}.`,
              ],
            }
          );
        }
      }

      const billLines = targetItems.map((entry) => {
        const poItem = entry.poItem;
        const unitDiscountValue =
          poItem.discountType === "FIXED" && poItem.orderedQty.gt(0)
            ? toMoneyNumber(poItem.discountAmount.times(entry.qty).div(poItem.orderedQty))
            : Number(poItem.discountValue.toString());

        return {
          poItem,
          qty: entry.qty,
          calcInput: {
            quantity: Number(entry.qty.toString()),
            unitAmount: Number(poItem.unitCost.toString()),
            discountType: poItem.discountType,
            discountValue: unitDiscountValue,
            taxRate: Number(poItem.taxRate.toString()),
          },
        };
      });

      const docDiscountVal =
        po.discountType === "PERCENTAGE"
          ? Number(po.discountValue.toString())
          : po.subtotal.minus(po.lineDiscountTotal).gt(0)
            ? toMoneyNumber(
                po.documentDiscountAmount
                  .times(
                    billLines.reduce(
                      (acc, b) =>
                        acc.plus(roundMoney(b.qty.times(toDec(b.poItem.unitCost)))),
                      ZERO_DEC
                    )
                  )
                  .div(po.subtotal)
              )
            : 0;

      const totals = computeCommercialDocumentTotals({
        lines: billLines.map((b) => b.calcInput),
        discountType: po.discountType,
        discountValue: docDiscountVal,
      });

      const primaryAddr =
        po.supplier.addresses.find((a) => a.isDefault) ?? po.supplier.addresses[0];

      const bill = await tx.supplierBill.create({
        data: {
          companyId,
          purchaseOrderId: po.id,
          supplierId: po.supplierId,
          branchId: po.branchId,
          billNumber,
          billNumberNormalized,
          vendorInvoiceNumber: data.vendorInvoiceNumber,
          idempotencyKey: data.idempotencyKey,
          status: "POSTED",
          billDate,
          dueDate,
          currency: po.currency,
          supplierNameSnapshot: po.supplier.name,
          supplierEmailSnapshot: po.supplier.email,
          supplierTaxIdSnapshot: po.supplier.taxId,
          supplierAddressSnapshot:
            po.supplierAddressSnapshot ?? formatAddressBlock(primaryAddr),
          discountType: totals.discountType,
          discountValue: totals.discountValue,
          subtotal: totals.subtotal,
          lineDiscountTotal: totals.lineDiscountTotal,
          documentDiscountAmount: totals.documentDiscountAmount,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          totalAmount: totals.totalAmount,
          paidAmount: ZERO_DEC,
          balanceDue: totals.totalAmount,
          notes: data.notes ?? po.notes,
          createdById: actorUserId,
          items: {
            create: billLines.map((entry, idx) => {
              const calc = totals.lines[idx]!;
              return {
                purchaseOrderItemId: entry.poItem.id,
                lineNumber: calc.lineNumber,
                productId: entry.poItem.productId,
                productSku: entry.poItem.productSku,
                productName: entry.poItem.productName,
                unitCode: entry.poItem.unitCode,
                description: entry.poItem.description,
                quantity: calc.quantity,
                unitCost: calc.unitAmount,
                grossAmount: calc.grossAmount,
                discountType: calc.discountType,
                discountValue: calc.discountValue,
                discountAmount: calc.discountAmount,
                taxRate: calc.taxRate,
                taxAmount: calc.taxAmount,
                lineTotal: calc.lineTotal,
              };
            }),
          },
        },
        select: { id: true },
      });

      let grniReliefTotal = ZERO_DEC;
      for (const entry of billLines) {
        const netLineCost = entry.poItem.grossAmount.minus(entry.poItem.discountAmount);
        const effectiveUnitCost = entry.poItem.orderedQty.gt(0)
          ? roundQtyOrRate(netLineCost.div(entry.poItem.orderedQty))
          : entry.poItem.unitCost;
        const newBilledQty = entry.poItem.billedQty.plus(entry.qty);

        if (newBilledQty.eq(entry.poItem.receivedQty)) {
          const [receiptAgg, priorItems] = await Promise.all([
            tx.purchaseReceiptItem.aggregate({
              where: { companyId, purchaseOrderItemId: entry.poItem.id },
              _sum: { totalCost: true },
            }),
            tx.supplierBillItem.findMany({
              where: {
                purchaseOrderItemId: entry.poItem.id,
                bill: { companyId, id: { not: bill.id }, status: { not: "VOID" } },
              },
              select: { quantity: true },
            }),
          ]);
          const receivedCost = roundMoney(toDec(receiptAgg._sum.totalCost));
          const priorCleared = roundMoney(
            priorItems.reduce(
              (acc, pi) => acc.plus(roundMoney(pi.quantity.times(effectiveUnitCost))),
              ZERO_DEC
            )
          );
          const remainder = roundMoney(receivedCost.minus(priorCleared));
          grniReliefTotal = grniReliefTotal.plus(
            remainder.gt(0) ? remainder : roundMoney(entry.qty.times(effectiveUnitCost))
          );
        } else {
          grniReliefTotal = grniReliefTotal.plus(
            roundMoney(entry.qty.times(effectiveUnitCost))
          );
        }
      }
      grniReliefTotal = roundMoney(grniReliefTotal);

      const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
      const grniAccount = setup.requireBySystemCode("GRNI_ACCRUED");
      const inputTaxAccount = setup.requireBySystemCode("INPUT_TAX_RECOVERABLE");
      const apAccount = setup.requireBySystemCode("ACCOUNTS_PAYABLE");
      const varianceAccount = setup.requireBySystemCode("PURCHASE_VARIANCE");
      const billNetBeforeTax = roundMoney(totals.totalAmount.minus(totals.taxTotal));
      const variance = roundMoney(billNetBeforeTax.minus(grniReliefTotal));

      await postSystemJournalEntryInTx(tx, {
        companyId,
        branchId: po.branchId,
        entryDate: billDate,
        sourceType: "SUPPLIER_BILL",
        sourceId: bill.id,
        reference: billNumber,
        description: `Supplier bill ${billNumber} against PO ${po.poNumber} (${po.supplier.name})`,
        currency: po.currency,
        postedById: actorUserId,
        createdById: actorUserId,
        lines: [
          ...(grniReliefTotal.gt(0)
            ? [
                {
                  accountId: grniAccount.id,
                  branchId: po.branchId,
                  supplierId: po.supplierId,
                  debit: grniReliefTotal,
                  description: `Clear GRNI accrual for ${po.poNumber}`,
                },
              ]
            : []),
          ...(totals.taxTotal.gt(0)
            ? [
                {
                  accountId: inputTaxAccount.id,
                  branchId: po.branchId,
                  debit: totals.taxTotal,
                  description: `Recoverable input tax on ${billNumber}`,
                },
              ]
            : []),
          ...(variance.gt(0)
            ? [
                {
                  accountId: varianceAccount.id,
                  branchId: po.branchId,
                  supplierId: po.supplierId,
                  debit: variance,
                  description: `Purchase price/rounding variance (${billNumber})`,
                },
              ]
            : variance.lt(0)
              ? [
                  {
                    accountId: varianceAccount.id,
                    branchId: po.branchId,
                    supplierId: po.supplierId,
                    credit: variance.abs(),
                    description: `PO discount/price variance (${billNumber})`,
                  },
                ]
              : []),
          {
            accountId: apAccount.id,
            branchId: po.branchId,
            supplierId: po.supplierId,
            credit: totals.totalAmount,
            description: `Payable to ${po.supplier.name} (${billNumber})`,
          },
        ],
      });

      const billedDeltaMap = new Map<string, Prisma.Decimal>();
      for (const entry of billLines) {
        billedDeltaMap.set(entry.poItem.id, entry.qty);
        await tx.purchaseOrderItem.update({
          where: { id_companyId: { id: entry.poItem.id, companyId } },
          data: { billedQty: entry.poItem.billedQty.plus(entry.qty) },
        });
      }

      const allFullyReceived = po.items.every((item) =>
        item.receivedQty.gte(item.orderedQty)
      );
      const allFullyBilled = po.items.every((item) => {
        const delta = billedDeltaMap.get(item.id) ?? ZERO_DEC;
        return item.billedQty.plus(delta).gte(item.orderedQty);
      });

      if (allFullyReceived && allFullyBilled) {
        await tx.purchaseOrder.update({
          where: { id_companyId: { id: po.id, companyId } },
          data: { status: "BILLED", updatedById: actorUserId },
        });
        await tx.supplierPurchase.updateMany({
          where: { companyId, purchaseOrderId: po.id },
          data: { status: "BILLED" },
        });
      }

      await Promise.all([
        tx.auditLog.create({
          data: {
            companyId,
            actorUserId,
            action: "PURCHASE_ORDER_BILLED",
            targetType: "PurchaseOrder",
            targetId: po.id,
            metadata: {
              poNumber: po.poNumber,
              billId: bill.id,
              billNumber,
              amount: toMoneyNumber(totals.totalAmount),
            },
          },
        }),
        tx.auditLog.create({
          data: {
            companyId,
            actorUserId,
            action: "SUPPLIER_BILL_CREATED",
            targetType: "SupplierBill",
            targetId: bill.id,
            metadata: {
              billNumber,
              purchaseOrderId: po.id,
              poNumber: po.poNumber,
              totalAmount: toMoneyNumber(totals.totalAmount),
            },
          },
        }),
      ]);

      return bill.id;
    });

    return getSupplierBillById(actorUserId, companyId, billId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError ||
      error instanceof AccountingServiceError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapPurchasingUniqueError(error);
    }
    throw error;
  }
}

export async function createDirectSupplierBill(
  actorUserId: string,
  companyId: string,
  input: DirectSupplierBillInput,
  prismaClient?: PrismaClient
): Promise<SupplierBillDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    directSupplierBillInputSchema,
    input,
    "Invalid supplier bill payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const billNumber = data.billNumber ?? generateDocumentNumber("BILL");
  const billNumberNormalized = normalizeDocumentNumber(billNumber);
  const billDate = data.billDate ? new Date(data.billDate) : new Date();
  const dueDate = data.dueDate ? new Date(data.dueDate) : null;

  try {
    const billId = await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.supplierBill.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_NUMBER",
            "This supplier bill has already been submitted.",
            409
          );
        }
      }

      const dup = await tx.supplierBill.findUnique({
        where: { companyId_billNumberNormalized: { companyId, billNumberNormalized } },
        select: { id: true },
      });
      if (dup) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Bill number "${billNumber}" already exists in this company.`,
          409,
          { billNumber: [`Bill number "${billNumber}" is already in use.`] }
        );
      }

      const resolved = await resolvePurchaseDocumentLinesInTx(
        tx,
        companyId,
        data.supplierId,
        data.branchId,
        membership,
        data.items,
        { discountType: data.discountType, discountValue: data.discountValue }
      );

      const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
      const defaultDirectAccount = setup.requireBySystemCode("DIRECT_PURCHASES");

      const requestedAccountIds = Array.from(
        new Set(
          [
            data.expenseAccountId,
            ...resolved.resolvedItems.map((l) => l.expenseAccountId),
          ].filter((id): id is string => Boolean(id))
        )
      );
      if (requestedAccountIds.length > 0) {
        const accounts = await tx.ledgerAccount.findMany({
          where: { companyId, id: { in: requestedAccountIds } },
          select: {
            id: true,
            code: true,
            name: true,
            type: true,
            subType: true,
            isActive: true,
            allowDirectPosting: true,
          },
        });
        const accMap = new Map(accounts.map((a) => [a.id, a]));
        for (const accId of requestedAccountIds) {
          const acc = accMap.get(accId);
          if (!acc) {
            throw new AccountingServiceError(
              "NOT_FOUND",
              `Expense ledger account "${accId}" was not found.`,
              404
            );
          }
          if (!acc.isActive) {
            throw new AccountingServiceError(
              "ACCOUNT_INACTIVE",
              `Account ${acc.code} (${acc.name}) is inactive.`,
              409
            );
          }
          if (!acc.allowDirectPosting) {
            throw new AccountingServiceError(
              "DIRECT_POSTING_DISALLOWED",
              `Account ${acc.code} (${acc.name}) does not allow direct postings.`,
              400
            );
          }
          if (
            acc.type !== "EXPENSE" &&
            acc.subType !== "OTHER_CURRENT_ASSET" &&
            acc.subType !== "FIXED_ASSET"
          ) {
            throw new AccountingServiceError(
              "INVALID_ACCOUNT_TYPE",
              `Account ${acc.code} (${acc.name}) must be an Expense, Prepaid Asset, or Fixed Asset account.`,
              400
            );
          }
        }
      }

      const headerExpenseAccountId = data.expenseAccountId ?? defaultDirectAccount.id;
      const receiveInventory = Boolean(data.receiveInventory);

      const bill = await tx.supplierBill.create({
        data: {
          companyId,
          supplierId: resolved.supplier.id,
          branchId: resolved.branch.id,
          billNumber,
          billNumberNormalized,
          vendorInvoiceNumber: data.vendorInvoiceNumber,
          idempotencyKey: data.idempotencyKey,
          status: "POSTED",
          billDate,
          dueDate,
          currency: resolved.currency,
          receiveInventory,
          expenseAccountId: headerExpenseAccountId,
          supplierNameSnapshot: resolved.supplier.name,
          supplierEmailSnapshot: resolved.supplier.email,
          supplierTaxIdSnapshot: resolved.supplier.taxId,
          supplierAddressSnapshot: resolved.supplierAddressSnapshot,
          discountType: resolved.totals.discountType,
          discountValue: resolved.totals.discountValue,
          subtotal: resolved.totals.subtotal,
          lineDiscountTotal: resolved.totals.lineDiscountTotal,
          documentDiscountAmount: resolved.totals.documentDiscountAmount,
          discountTotal: resolved.totals.discountTotal,
          taxTotal: resolved.totals.taxTotal,
          totalAmount: resolved.totals.totalAmount,
          paidAmount: ZERO_DEC,
          balanceDue: resolved.totals.totalAmount,
          notes: data.notes,
          createdById: actorUserId,
          items: {
            create: resolved.resolvedItems.map((line) => ({
              lineNumber: line.lineNumber,
              productId: line.productId,
              productSku: line.productSku,
              productName: line.productName,
              unitCode: line.unitCode,
              description: line.description,
              expenseAccountId: line.expenseAccountId ?? headerExpenseAccountId,
              quantity: line.quantity,
              unitCost: line.unitCost,
              grossAmount: line.grossAmount,
              discountType: line.discountType,
              discountValue: line.discountValue,
              discountAmount: line.discountAmount,
              taxRate: line.taxRate,
              taxAmount: line.taxAmount,
              lineTotal: line.lineTotal,
            })),
          },
        },
        select: { id: true },
      });

      const lineBaseNetAmounts = resolved.resolvedItems.map((line) =>
        roundMoney(line.grossAmount.minus(line.discountAmount))
      );
      const docDiscountShares = allocateProportionallyByWeight(
        resolved.totals.documentDiscountAmount,
        lineBaseNetAmounts
      );
      const effectiveLineNets = lineBaseNetAmounts.map((net, idx) =>
        roundMoney(net.minus(docDiscountShares[idx] ?? ZERO_DEC))
      );

      let inventoryIncrease = ZERO_DEC;
      const nonInventoryBuckets = new Map<string, Prisma.Decimal>();

      if (receiveInventory) {
        const movements = await applyDocumentStockMovementsInTx(tx, {
          companyId,
          actorUserId,
          membership,
          warehouseId: resolved.branch.id,
          direction: "INBOUND",
          movementType: "PURCHASE_RECEIPT",
          referenceNumber: billNumber,
          reason: `Direct supplier bill ${billNumber}`,
          occurredAt: billDate,
          notes: data.notes,
          lines: resolved.resolvedItems.map((line, idx) => ({
            productId: line.productId,
            quantity: line.quantity,
            unitCost: line.quantity.gt(0)
              ? roundQtyOrRate(effectiveLineNets[idx]!.div(line.quantity))
              : line.unitCost,
          })),
        });

        for (let idx = 0; idx < resolved.resolvedItems.length; idx += 1) {
          const mov = movements[idx];
          const item = resolved.resolvedItems[idx]!;
          if (mov?.trackInventory) {
            inventoryIncrease = inventoryIncrease.plus(mov.inventoryValueDelta);
          } else {
            const targetAcc = item.expenseAccountId ?? headerExpenseAccountId;
            nonInventoryBuckets.set(
              targetAcc,
              roundMoney(
                (nonInventoryBuckets.get(targetAcc) ?? ZERO_DEC).plus(
                  effectiveLineNets[idx]!
                )
              )
            );
          }
        }
        inventoryIncrease = roundMoney(inventoryIncrease);
      } else {
        for (let idx = 0; idx < resolved.resolvedItems.length; idx += 1) {
          const item = resolved.resolvedItems[idx]!;
          const targetAcc = item.expenseAccountId ?? headerExpenseAccountId;
          nonInventoryBuckets.set(
            targetAcc,
            roundMoney(
              (nonInventoryBuckets.get(targetAcc) ?? ZERO_DEC).plus(
                effectiveLineNets[idx]!
              )
            )
          );
        }
      }

      const invAccount = setup.requireBySystemCode("INVENTORY_ASSET");
      const inputTaxAccount = setup.requireBySystemCode("INPUT_TAX_RECOVERABLE");
      const apAccount = setup.requireBySystemCode("ACCOUNTS_PAYABLE");
      const varianceAccount = setup.requireBySystemCode("PURCHASE_VARIANCE");

      const nonInvSum = Array.from(nonInventoryBuckets.values()).reduce(
        (s, v) => s.plus(v),
        ZERO_DEC
      );
      const billNetBeforeTax = roundMoney(
        resolved.totals.totalAmount.minus(resolved.totals.taxTotal)
      );
      const variance = roundMoney(
        billNetBeforeTax.minus(inventoryIncrease.plus(nonInvSum))
      );

      await postSystemJournalEntryInTx(tx, {
        companyId,
        branchId: resolved.branch.id,
        entryDate: billDate,
        sourceType: "SUPPLIER_BILL",
        sourceId: bill.id,
        reference: billNumber,
        description: `Direct supplier bill ${billNumber} (${resolved.supplier.name})`,
        currency: resolved.currency,
        postedById: actorUserId,
        createdById: actorUserId,
        lines: [
          ...(inventoryIncrease.gt(0)
            ? [
                {
                  accountId: invAccount.id,
                  branchId: resolved.branch.id,
                  supplierId: resolved.supplier.id,
                  debit: inventoryIncrease,
                  description: `Direct bill stock receipt (${billNumber})`,
                },
              ]
            : []),
          ...Array.from(nonInventoryBuckets.entries())
            .filter(([, amt]) => amt.gt(0))
            .map(([accId, amt]) => ({
              accountId: accId,
              branchId: resolved.branch.id,
              supplierId: resolved.supplier.id,
              debit: amt,
              description: `Purchase/expense for ${billNumber}`,
            })),
          ...(resolved.totals.taxTotal.gt(0)
            ? [
                {
                  accountId: inputTaxAccount.id,
                  branchId: resolved.branch.id,
                  debit: resolved.totals.taxTotal,
                  description: `Recoverable input tax on ${billNumber}`,
                },
              ]
            : []),
          ...(variance.gt(0)
            ? [
                {
                  accountId: varianceAccount.id,
                  branchId: resolved.branch.id,
                  debit: variance,
                  description: `Direct bill rounding variance (${billNumber})`,
                },
              ]
            : variance.lt(0)
              ? [
                  {
                    accountId: varianceAccount.id,
                    branchId: resolved.branch.id,
                    credit: variance.abs(),
                    description: `Direct bill rounding variance (${billNumber})`,
                  },
                ]
              : []),
          {
            accountId: apAccount.id,
            branchId: resolved.branch.id,
            supplierId: resolved.supplier.id,
            credit: resolved.totals.totalAmount,
            description: `Payable to ${resolved.supplier.name} (${billNumber})`,
          },
        ],
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SUPPLIER_BILL_CREATED",
          targetType: "SupplierBill",
          targetId: bill.id,
          metadata: {
            billNumber,
            direct: true,
            receiveInventory,
            totalAmount: toMoneyNumber(resolved.totals.totalAmount),
          },
        },
      });

      return bill.id;
    });

    return getSupplierBillById(actorUserId, companyId, billId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError ||
      error instanceof InventoryServiceError ||
      error instanceof AccountingServiceError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapPurchasingUniqueError(error);
    }
    throw error;
  }
}

export async function listPurchaseReceipts(
  actorUserId: string,
  companyId: string,
  rawQuery: PurchaseReceiptQueryInput = {},
  prismaClient?: PrismaClient
): Promise<{
  items: PurchaseReceiptRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalReceipts: number;
    totalUnitsReceived: number;
    totalCostReceived: number;
  };
}> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseCommercialInput(
    purchaseReceiptQuerySchema,
    rawQuery,
    "Invalid goods receipt query filters."
  );
  const prisma = prismaClient ?? getPrismaClient();
  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );

  if (branchScope && branchScope.length === 0) {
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
      summary: { totalReceipts: 0, totalUnitsReceived: 0, totalCostReceived: 0 },
    };
  }

  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);
  const where: Prisma.PurchaseReceiptWhereInput = {
    companyId,
    ...(branchScope ? { warehouseId: { in: branchScope } } : {}),
    ...(query.supplierId ? { supplierId: query.supplierId } : {}),
    ...(query.purchaseOrderId ? { purchaseOrderId: query.purchaseOrderId } : {}),
    ...(dateFilter ? { receivedAt: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { receiptNumber: { contains: query.search, mode: "insensitive" } },
            {
              purchaseOrder: {
                poNumber: { contains: query.search, mode: "insensitive" },
              },
            },
            { supplier: { name: { contains: query.search, mode: "insensitive" } } },
            { warehouse: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, aggItems] = await Promise.all([
    prisma.purchaseReceipt.count({ where }),
    prisma.purchaseReceiptItem.aggregate({
      where: { receipt: where },
      _sum: { quantityReceived: true, totalCost: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.PurchaseReceiptOrderByWithRelationInput
  > = {
    receivedAt: (dir) => ({ receivedAt: dir }),
    receiptNumber: (dir) => ({ receiptNumber: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  const rows =
    total > 0
      ? await prisma.purchaseReceipt.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "asc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            purchaseOrder: { select: { poNumber: true } },
            supplier: { select: { name: true } },
            warehouse: { select: { code: true, name: true } },
            receivedBy: { select: { name: true, email: true } },
            items: { orderBy: { productSku: "asc" } },
          },
        })
      : [];

  return {
    items: rows.map((row) => {
      let totalQty = ZERO_DEC;
      let totalCost = ZERO_DEC;
      const items = row.items.map((item) => {
        totalQty = totalQty.plus(item.quantityReceived);
        totalCost = totalCost.plus(item.totalCost);
        return {
          id: item.id,
          purchaseOrderItemId: item.purchaseOrderItemId,
          productId: item.productId,
          productSku: item.productSku,
          productName: item.productName,
          unitCode: item.unitCode,
          quantityReceived: toQtyNumber(item.quantityReceived),
          unitCost: toQtyNumber(item.unitCost),
          totalCost: toMoneyNumber(item.totalCost),
        };
      });

      return {
        id: row.id,
        receiptNumber: row.receiptNumber,
        purchaseOrderId: row.purchaseOrderId,
        poNumber: row.purchaseOrder.poNumber,
        supplierId: row.supplierId,
        supplierName: row.supplier.name,
        warehouseId: row.warehouseId,
        warehouseCode: row.warehouse.code,
        warehouseName: row.warehouse.name,
        receivedAt: row.receivedAt.toISOString(),
        notes: row.notes,
        receivedByName: row.receivedBy?.name ?? row.receivedBy?.email ?? null,
        itemCount: items.length,
        totalQuantityReceived: toQtyNumber(totalQty),
        totalCost: toMoneyNumber(totalCost),
        items,
        createdAt: row.createdAt.toISOString(),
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
      totalReceipts: total,
      totalUnitsReceived: toQtyNumber(aggItems._sum.quantityReceived),
      totalCostReceived: toMoneyNumber(aggItems._sum.totalCost),
    },
  };
}

export async function listSupplierBills(
  actorUserId: string,
  companyId: string,
  rawQuery: SupplierBillQueryInput = {},
  prismaClient?: PrismaClient
): Promise<{
  items: SupplierBillRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    openCount: number;
    overdueCount: number;
    paidCount: number;
    totalBilled: number;
    totalPaid: number;
    totalOutstanding: number;
  };
}> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseCommercialInput(
    supplierBillQuerySchema,
    rawQuery,
    "Invalid supplier bill query filters."
  );
  const prisma = prismaClient ?? getPrismaClient();
  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );

  if (branchScope && branchScope.length === 0) {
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
        total: 0,
        openCount: 0,
        overdueCount: 0,
        paidCount: 0,
        totalBilled: 0,
        totalPaid: 0,
        totalOutstanding: 0,
      },
    };
  }

  const now = new Date();
  const baseScope: Prisma.SupplierBillWhereInput = {
    companyId,
    ...(branchScope ? { branchId: { in: branchScope } } : {}),
  };
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);

  let statusFilter: Prisma.SupplierBillWhereInput = {};
  if (query.status === "OPEN") {
    statusFilter = { status: { in: ["POSTED", "PARTIAL"] } };
  } else if (query.status === "OVERDUE") {
    statusFilter = {
      status: { in: ["POSTED", "PARTIAL"] },
      dueDate: { lt: now },
      balanceDue: { gt: 0 },
    };
  } else if (query.status !== "ALL") {
    statusFilter = { status: query.status };
  }

  const where: Prisma.SupplierBillWhereInput = {
    ...baseScope,
    ...statusFilter,
    ...(query.supplierId ? { supplierId: query.supplierId } : {}),
    ...(query.purchaseOrderId ? { purchaseOrderId: query.purchaseOrderId } : {}),
    ...(dateFilter ? { billDate: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { billNumber: { contains: query.search, mode: "insensitive" } },
            { vendorInvoiceNumber: { contains: query.search, mode: "insensitive" } },
            { supplierNameSnapshot: { contains: query.search, mode: "insensitive" } },
            {
              purchaseOrder: {
                poNumber: { contains: query.search, mode: "insensitive" },
              },
            },
          ],
        }
      : {}),
  };

  const [total, openCount, overdueCount, paidCount, activeAgg] = await Promise.all([
    prisma.supplierBill.count({ where }),
    prisma.supplierBill.count({
      where: { ...baseScope, status: { in: ["POSTED", "PARTIAL"] } },
    }),
    prisma.supplierBill.count({
      where: {
        ...baseScope,
        status: { in: ["POSTED", "PARTIAL"] },
        dueDate: { lt: now },
        balanceDue: { gt: 0 },
      },
    }),
    prisma.supplierBill.count({ where: { ...baseScope, status: "PAID" } }),
    prisma.supplierBill.aggregate({
      where: { ...baseScope, status: { not: "VOID" } },
      _count: { _all: true },
      _sum: { totalAmount: true, paidAmount: true, balanceDue: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.SupplierBillOrderByWithRelationInput
  > = {
    billDate: (dir) => ({ billDate: dir }),
    dueDate: (dir) => ({ dueDate: dir }),
    billNumber: (dir) => ({ billNumber: dir }),
    totalAmount: (dir) => ({ totalAmount: dir }),
    balanceDue: (dir) => ({ balanceDue: dir }),
    status: (dir) => ({ status: dir }),
  };

  const rows =
    total > 0
      ? await prisma.supplierBill.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "asc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            supplier: { select: { id: true, code: true } },
            branch: { select: { id: true, code: true, name: true } },
            purchaseOrder: { select: { id: true, poNumber: true } },
            _count: { select: { items: true, payments: true } },
          },
        })
      : [];

  return {
    items: rows.map((row) => ({
      id: row.id,
      billNumber: row.billNumber,
      vendorInvoiceNumber: row.vendorInvoiceNumber,
      status: row.status,
      isOverdue: isInvoiceOverdue(row.status, row.dueDate, row.balanceDue),
      billDate: row.billDate.toISOString(),
      dueDate: row.dueDate ? row.dueDate.toISOString() : null,
      supplierId: row.supplierId,
      supplierName: row.supplierNameSnapshot,
      supplierCode: row.supplier.code,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      purchaseOrderId: row.purchaseOrder?.id ?? null,
      poNumber: row.purchaseOrder?.poNumber ?? null,
      currency: row.currency,
      subtotal: toMoneyNumber(row.subtotal),
      discountTotal: toMoneyNumber(row.discountTotal),
      taxTotal: toMoneyNumber(row.taxTotal),
      totalAmount: toMoneyNumber(row.totalAmount),
      paidAmount: toMoneyNumber(row.paidAmount),
      balanceDue: toMoneyNumber(row.balanceDue),
      itemCount: row._count.items,
      paymentCount: row._count.payments,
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
      total: activeAgg._count._all,
      openCount,
      overdueCount,
      paidCount,
      totalBilled: toMoneyNumber(activeAgg._sum.totalAmount),
      totalPaid: toMoneyNumber(activeAgg._sum.paidAmount),
      totalOutstanding: toMoneyNumber(activeAgg._sum.balanceDue),
    },
  };
}

export async function getSupplierBillById(
  actorUserId: string,
  companyId: string,
  billId: string,
  prismaClient?: PrismaClient
): Promise<SupplierBillDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const record = await prisma.supplierBill.findFirst({
    where: { id: billId, companyId },
    include: {
      supplier: { select: { id: true, code: true } },
      branch: { select: { id: true, code: true, name: true } },
      purchaseOrder: { select: { id: true, poNumber: true } },
      createdBy: { select: { name: true, email: true } },
      items: { orderBy: { lineNumber: "asc" } },
      payments: {
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        include: {
          branch: { select: { name: true } },
          recordedBy: { select: { name: true, email: true } },
        },
      },
    },
  });

  if (!record) {
    throw new CommercialServiceError("NOT_FOUND", "Supplier bill was not found.", 404);
  }
  assertRecordBranchAccess(membership, record.branchId);

  const auditLogs = await prisma.auditLog.findMany({
    where: { companyId, targetType: "SupplierBill", targetId: billId },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { actor: { select: { name: true, email: true } } },
  });

  return {
    id: record.id,
    billNumber: record.billNumber,
    vendorInvoiceNumber: record.vendorInvoiceNumber,
    status: record.status,
    isOverdue: isInvoiceOverdue(record.status, record.dueDate, record.balanceDue),
    billDate: record.billDate.toISOString(),
    dueDate: record.dueDate ? record.dueDate.toISOString() : null,
    supplierId: record.supplierId,
    supplierName: record.supplierNameSnapshot,
    supplierCode: record.supplier.code,
    branchId: record.branchId,
    branchCode: record.branch.code,
    branchName: record.branch.name,
    purchaseOrderId: record.purchaseOrder?.id ?? null,
    poNumber: record.purchaseOrder?.poNumber ?? null,
    currency: record.currency,
    discountType: record.discountType,
    discountValue: toQtyNumber(record.discountValue),
    subtotal: toMoneyNumber(record.subtotal),
    lineDiscountTotal: toMoneyNumber(record.lineDiscountTotal),
    documentDiscountAmount: toMoneyNumber(record.documentDiscountAmount),
    discountTotal: toMoneyNumber(record.discountTotal),
    taxTotal: toMoneyNumber(record.taxTotal),
    totalAmount: toMoneyNumber(record.totalAmount),
    paidAmount: toMoneyNumber(record.paidAmount),
    balanceDue: toMoneyNumber(record.balanceDue),
    itemCount: record.items.length,
    paymentCount: record.payments.length,
    supplierNameSnapshot: record.supplierNameSnapshot,
    supplierEmailSnapshot: record.supplierEmailSnapshot,
    supplierTaxIdSnapshot: record.supplierTaxIdSnapshot,
    supplierAddressSnapshot: record.supplierAddressSnapshot,
    notes: record.notes,
    voidedAt: record.voidedAt ? record.voidedAt.toISOString() : null,
    voidReason: record.voidReason,
    createdByName: record.createdBy?.name ?? record.createdBy?.email ?? null,
    createdAt: record.createdAt.toISOString(),
    items: record.items.map((item) => ({
      id: item.id,
      lineNumber: item.lineNumber,
      purchaseOrderItemId: item.purchaseOrderItemId,
      productId: item.productId,
      productSku: item.productSku,
      productName: item.productName,
      unitCode: item.unitCode,
      description: item.description,
      quantity: toQtyNumber(item.quantity),
      unitCost: toQtyNumber(item.unitCost),
      grossAmount: toMoneyNumber(item.grossAmount),
      discountType: item.discountType,
      discountValue: toQtyNumber(item.discountValue),
      discountAmount: toMoneyNumber(item.discountAmount),
      taxRate: Number(item.taxRate.toString()),
      taxAmount: toMoneyNumber(item.taxAmount),
      lineTotal: toMoneyNumber(item.lineTotal),
    })),
    payments: record.payments.map((payment) => ({
      id: payment.id,
      paymentNumber: payment.paymentNumber,
      referenceNumber: payment.referenceNumber,
      paymentDate: payment.paymentDate.toISOString(),
      paymentMethod: payment.paymentMethod,
      amount: toMoneyNumber(payment.amount),
      currency: payment.currency,
      notes: payment.notes,
      supplierBillId: record.id,
      billNumber: record.billNumber,
      supplierId: record.supplierId,
      supplierName: record.supplierNameSnapshot,
      branchId: payment.branchId,
      branchName: payment.branch.name,
      recordedByName: payment.recordedBy?.name ?? payment.recordedBy?.email ?? null,
      createdAt: payment.createdAt.toISOString(),
    })),
    auditLogs: auditLogs.map((log) => ({
      id: log.id,
      action: log.action,
      actorName: log.actor?.name ?? null,
      actorEmail: log.actor?.email ?? null,
      createdAt: log.createdAt.toISOString(),
      metadata: log.metadata,
    })),
  };
}

export async function recordSupplierPayment(
  actorUserId: string,
  companyId: string,
  billId: string,
  input: SupplierPaymentInput,
  prismaClient?: PrismaClient
): Promise<SupplierBillDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    supplierPaymentInputSchema,
    input,
    "Invalid supplier payment payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const paymentNumber = data.paymentNumber ?? generateDocumentNumber("SPAY");
  const paymentNumberNormalized = normalizeDocumentNumber(paymentNumber);
  const referenceNumber = data.referenceNumber;
  const referenceNumberNormalized = referenceNumber
    ? normalizeDocumentNumber(referenceNumber)
    : null;
  const paymentDate = data.paymentDate ? new Date(data.paymentDate) : new Date();
  const amountDec = roundMoney(toDec(data.amount));

  try {
    await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.supplierPayment.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_PAYMENT",
            "This supplier payment has already been processed.",
            409
          );
        }
      }

      if (referenceNumberNormalized) {
        const existingRef = await tx.supplierPayment.findUnique({
          where: {
            companyId_referenceNumberNormalized: {
              companyId,
              referenceNumberNormalized,
            },
          },
          select: { id: true },
        });
        if (existingRef) {
          throw new CommercialServiceError(
            "DUPLICATE_PAYMENT",
            `Payment reference "${referenceNumber}" has already been recorded.`,
            409,
            { referenceNumber: [`Reference "${referenceNumber}" is already in use.`] }
          );
        }
      }

      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: SupplierBillStatusValue;
          billNumber: string;
          supplierId: string;
          branchId: string;
          purchaseOrderId: string | null;
          currency: string;
          totalAmount: Prisma.Decimal | string;
        }>
      >`
        SELECT "id", "status", "billNumber", "supplierId", "branchId", "purchaseOrderId", "currency", "totalAmount"
        FROM "supplier_bills"
        WHERE "id" = ${billId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;
      const bill = locked[0];
      if (!bill) {
        throw new CommercialServiceError(
          "NOT_FOUND",
          "Supplier bill was not found.",
          404
        );
      }
      assertRecordBranchAccess(membership, bill.branchId);

      if (bill.status === "VOID") {
        throw new CommercialServiceError(
          "BILL_VOIDED",
          `Bill ${bill.billNumber} is voided and cannot accept payments.`,
          409
        );
      }
      if (bill.status === "PAID") {
        throw new CommercialServiceError(
          "PAYMENT_EXCEEDS_BALANCE",
          `Bill ${bill.billNumber} is already paid in full.`,
          409,
          { amount: ["Bill balance due is already 0.00."] }
        );
      }

      const sumAgg = await tx.supplierPayment.aggregate({
        where: { companyId, supplierBillId: bill.id, voidedAt: null },
        _sum: { amount: true },
      });
      const currentPaid = roundMoney(toDec(sumAgg._sum.amount));
      const totalAmount = roundMoney(toDec(bill.totalAmount));
      const remaining = totalAmount.minus(currentPaid);

      if (amountDec.gt(remaining)) {
        throw new CommercialServiceError(
          "PAYMENT_EXCEEDS_BALANCE",
          `Payment of ${amountDec.toFixed(2)} exceeds remaining balance of ${remaining.toFixed(2)} on ${bill.billNumber}.`,
          409,
          {
            amount: [
              `Maximum payable amount is ${remaining.toFixed(2)} ${bill.currency}.`,
            ],
          }
        );
      }

      const nextPaid = currentPaid.plus(amountDec);
      const nextBalance = totalAmount.minus(nextPaid);
      const nextStatus: SupplierBillStatusValue = nextBalance.eq(0) ? "PAID" : "PARTIAL";

      const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
      const apAccount = setup.requireBySystemCode("ACCOUNTS_PAYABLE");
      const financialAccount = await resolveFinancialAccountInTx(tx, companyId, {
        financialAccountId: data.financialAccountId ?? null,
        paymentMethod: data.paymentMethod,
        currency: bill.currency,
        actorUserId,
      });

      const payment = await tx.supplierPayment.create({
        data: {
          companyId,
          supplierId: bill.supplierId,
          supplierBillId: bill.id,
          branchId: bill.branchId,
          financialAccountId: financialAccount.id,
          paymentNumber,
          paymentNumberNormalized,
          referenceNumber,
          referenceNumberNormalized,
          idempotencyKey: data.idempotencyKey,
          paymentDate,
          paymentMethod: data.paymentMethod,
          amount: amountDec,
          currency: bill.currency,
          notes: data.notes,
          recordedById: actorUserId,
        },
        select: { id: true },
      });

      await tx.supplierBill.update({
        where: { id_companyId: { id: bill.id, companyId } },
        data: {
          paidAmount: nextPaid,
          balanceDue: nextBalance,
          status: nextStatus,
        },
      });

      await postSystemJournalEntryInTx(tx, {
        companyId,
        branchId: bill.branchId,
        entryDate: paymentDate,
        sourceType: "SUPPLIER_PAYMENT",
        sourceId: payment.id,
        reference: paymentNumber,
        description: `Supplier payment ${paymentNumber} for bill ${bill.billNumber}`,
        currency: bill.currency,
        postedById: actorUserId,
        createdById: actorUserId,
        lines: [
          {
            accountId: apAccount.id,
            branchId: bill.branchId,
            supplierId: bill.supplierId,
            debit: amountDec,
            description: `Payable settlement for ${bill.billNumber}`,
          },
          {
            accountId: financialAccount.ledgerAccountId,
            branchId: bill.branchId,
            supplierId: bill.supplierId,
            credit: amountDec,
            description: `Disbursed from ${financialAccount.name} (${paymentNumber})`,
          },
        ],
      });

      if (bill.purchaseOrderId && nextStatus === "PAID") {
        const [po, unpaidBillsCount] = await Promise.all([
          tx.purchaseOrder.findFirst({
            where: { id: bill.purchaseOrderId, companyId },
            include: {
              items: { select: { orderedQty: true, billedQty: true, receivedQty: true } },
            },
          }),
          tx.supplierBill.count({
            where: {
              companyId,
              purchaseOrderId: bill.purchaseOrderId,
              status: { in: ["POSTED", "PARTIAL"] },
            },
          }),
        ]);

        if (
          po &&
          unpaidBillsCount === 0 &&
          po.items.every(
            (i) => i.receivedQty.gte(i.orderedQty) && i.billedQty.gte(i.orderedQty)
          )
        ) {
          await tx.purchaseOrder.update({
            where: { id_companyId: { id: po.id, companyId } },
            data: { status: "PAID", updatedById: actorUserId },
          });
          await tx.supplierPurchase.updateMany({
            where: { companyId, purchaseOrderId: po.id },
            data: { status: "PAID" },
          });
          await tx.auditLog.create({
            data: {
              companyId,
              actorUserId,
              action: "PURCHASE_ORDER_PAID",
              targetType: "PurchaseOrder",
              targetId: po.id,
              metadata: { poNumber: po.poNumber },
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SUPPLIER_PAYMENT_RECORDED",
          targetType: "SupplierBill",
          targetId: bill.id,
          metadata: {
            paymentId: payment.id,
            paymentNumber,
            paymentMethod: data.paymentMethod,
            financialAccountName: financialAccount.name,
            amount: toMoneyNumber(amountDec),
            balanceRemaining: toMoneyNumber(nextBalance),
            billStatus: nextStatus,
          },
        },
      });
    });

    return getSupplierBillById(actorUserId, companyId, billId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError ||
      error instanceof AccountingServiceError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapPurchasingUniqueError(error);
    }
    throw error;
  }
}

export async function voidSupplierBill(
  actorUserId: string,
  companyId: string,
  billId: string,
  input: VoidDocumentInput,
  prismaClient?: PrismaClient
): Promise<SupplierBillDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    voidDocumentSchema,
    input,
    "Void reason is required."
  );
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        status: SupplierBillStatusValue;
        billNumber: string;
        branchId: string;
        purchaseOrderId: string | null;
        receiveInventory: boolean;
        paidAmount: Prisma.Decimal | string;
      }>
    >`
      SELECT "id", "status", "billNumber", "branchId", "purchaseOrderId", "receiveInventory", "paidAmount"
      FROM "supplier_bills"
      WHERE "id" = ${billId} AND "companyId" = ${companyId}
      FOR UPDATE
    `;
    const bill = locked[0];
    if (!bill) {
      throw new CommercialServiceError("NOT_FOUND", "Supplier bill was not found.", 404);
    }
    assertRecordBranchAccess(membership, bill.branchId);

    if (bill.status === "VOID") {
      throw new CommercialServiceError(
        "BILL_VOIDED",
        `Supplier bill ${bill.billNumber} has already been voided.`,
        409
      );
    }
    if (toDec(bill.paidAmount).gt(0)) {
      throw new CommercialServiceError(
        "HAS_PAYMENTS",
        `Supplier bill ${bill.billNumber} has recorded payments and cannot be voided.`,
        409
      );
    }

    const billItems = await tx.supplierBillItem.findMany({
      where: { companyId, billId: bill.id },
      select: { purchaseOrderItemId: true, productId: true, quantity: true },
    });

    for (const item of billItems) {
      if (item.purchaseOrderItemId) {
        const poItem = await tx.purchaseOrderItem.findFirst({
          where: { id: item.purchaseOrderItemId, companyId },
          select: { billedQty: true },
        });
        if (poItem) {
          const nextBilled = Prisma.Decimal.max(
            ZERO_DEC,
            poItem.billedQty.minus(item.quantity)
          );
          await tx.purchaseOrderItem.update({
            where: { id_companyId: { id: item.purchaseOrderItemId, companyId } },
            data: { billedQty: nextBilled },
          });
        }
      }
    }

    const returnMovements = bill.receiveInventory
      ? await applyDocumentStockMovementsInTx(tx, {
          companyId,
          actorUserId,
          membership,
          warehouseId: bill.branchId,
          direction: "OUTBOUND",
          movementType: "ADJUSTMENT_OUT",
          referenceNumber: `VOID-${bill.billNumber}`,
          reason: `Voided direct supplier bill ${bill.billNumber}: ${data.reason}`,
          lines: billItems.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        })
      : [];

    const origJe = await tx.journalEntry.findFirst({
      where: {
        companyId,
        sourceType: "SUPPLIER_BILL",
        sourceId: bill.id,
        status: "POSTED",
      },
      include: {
        reversedBy: { select: { id: true } },
        lines: true,
      },
    });
    if (origJe && !origJe.reversedBy) {
      const reversalEntry = await postReversalJournalEntryInTx(tx, {
        companyId,
        originalEntryId: origJe.id,
        reason: data.reason,
        sourceType: "SUPPLIER_BILL_VOID",
        sourceId: bill.id,
        branchId: bill.branchId,
        actorUserId,
      });

      if (bill.receiveInventory) {
        const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
        const invAccountId = setup.requireBySystemCode("INVENTORY_ASSET").id;
        const varianceAccountId = setup.requireBySystemCode("PURCHASE_VARIANCE").id;
        const origInvDebit = roundMoney(
          origJe.lines
            .filter((l) => l.accountId === invAccountId)
            .reduce((acc, l) => acc.plus(toDec(l.debit)), ZERO_DEC)
        );
        const actualInvOut = roundMoney(
          returnMovements
            .filter((m) => m.trackInventory)
            .reduce((acc, m) => acc.plus(m.inventoryValueDelta.negated()), ZERO_DEC)
        );
        const diff = roundMoney(actualInvOut.minus(origInvDebit));
        if (!diff.eq(0)) {
          await postSystemJournalEntryInTx(tx, {
            companyId,
            branchId: bill.branchId,
            entryDate: reversalEntry.entryDate,
            sourceType: "STOCK_ADJUSTMENT",
            sourceId: `VOID-BILL-${bill.id}`,
            reference: `VOID-${bill.billNumber}`,
            description: `Inventory valuation reconciliation on voided bill ${bill.billNumber}`,
            currency: reversalEntry.currency,
            postedById: actorUserId,
            createdById: actorUserId,
            lines: diff.gt(0)
              ? [
                  {
                    accountId: varianceAccountId,
                    branchId: bill.branchId,
                    debit: diff,
                    description: `Bill void stock variance (${bill.billNumber})`,
                  },
                  {
                    accountId: invAccountId,
                    branchId: bill.branchId,
                    credit: diff,
                    description: `Bill void stock valuation adjustment (${bill.billNumber})`,
                  },
                ]
              : [
                  {
                    accountId: invAccountId,
                    branchId: bill.branchId,
                    debit: diff.abs(),
                    description: `Bill void stock valuation adjustment (${bill.billNumber})`,
                  },
                  {
                    accountId: varianceAccountId,
                    branchId: bill.branchId,
                    credit: diff.abs(),
                    description: `Bill void stock variance (${bill.billNumber})`,
                  },
                ],
          });
        }
      }
    }

    await tx.supplierBill.update({
      where: { id_companyId: { id: bill.id, companyId } },
      data: {
        status: "VOID",
        voidedAt: new Date(),
        voidReason: data.reason,
        voidedById: actorUserId,
      },
    });

    if (bill.purchaseOrderId) {
      const poItems = await tx.purchaseOrderItem.findMany({
        where: { companyId, purchaseOrderId: bill.purchaseOrderId },
        select: { orderedQty: true, receivedQty: true },
      });
      const allReceived = poItems.every((i) => i.receivedQty.gte(i.orderedQty));
      const anyReceived = poItems.some((i) => i.receivedQty.gt(0));
      const revertedStatus: PurchaseOrderStatusValue = allReceived
        ? "RECEIVED"
        : anyReceived
          ? "PARTIALLY_RECEIVED"
          : "ORDERED";
      await tx.purchaseOrder.update({
        where: { id_companyId: { id: bill.purchaseOrderId, companyId } },
        data: { status: revertedStatus, updatedById: actorUserId },
      });
      await tx.supplierPurchase.updateMany({
        where: { companyId, purchaseOrderId: bill.purchaseOrderId },
        data: { status: revertedStatus },
      });
    }

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "SUPPLIER_BILL_VOIDED",
        targetType: "SupplierBill",
        targetId: bill.id,
        metadata: { billNumber: bill.billNumber, reason: data.reason },
      },
    });
  });

  return getSupplierBillById(actorUserId, companyId, billId, prisma);
}

export async function listSupplierPayments(
  actorUserId: string,
  companyId: string,
  rawQuery: SupplierPaymentQueryInput = {},
  prismaClient?: PrismaClient
): Promise<{
  items: SupplierPaymentRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalPayments: number;
    totalDisbursed: number;
  };
}> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseCommercialInput(
    supplierPaymentQuerySchema,
    rawQuery,
    "Invalid supplier payment query filters."
  );
  const prisma = prismaClient ?? getPrismaClient();
  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );

  if (branchScope && branchScope.length === 0) {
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
      summary: { totalPayments: 0, totalDisbursed: 0 },
    };
  }

  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);
  const where: Prisma.SupplierPaymentWhereInput = {
    companyId,
    ...(branchScope ? { branchId: { in: branchScope } } : {}),
    ...(query.supplierId ? { supplierId: query.supplierId } : {}),
    ...(query.supplierBillId ? { supplierBillId: query.supplierBillId } : {}),
    ...(query.paymentMethod !== "ALL" ? { paymentMethod: query.paymentMethod } : {}),
    ...(dateFilter ? { paymentDate: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { paymentNumber: { contains: query.search, mode: "insensitive" } },
            { referenceNumber: { contains: query.search, mode: "insensitive" } },
            {
              supplierBill: {
                billNumber: { contains: query.search, mode: "insensitive" },
              },
            },
            { supplier: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, agg] = await Promise.all([
    prisma.supplierPayment.count({ where }),
    prisma.supplierPayment.aggregate({
      where: { ...where, voidedAt: null },
      _sum: { amount: true },
      _count: { _all: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.SupplierPaymentOrderByWithRelationInput
  > = {
    paymentDate: (dir) => ({ paymentDate: dir }),
    paymentNumber: (dir) => ({ paymentNumber: dir }),
    amount: (dir) => ({ amount: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  const rows =
    total > 0
      ? await prisma.supplierPayment.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "asc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            supplierBill: { select: { billNumber: true } },
            supplier: { select: { name: true } },
            branch: { select: { name: true } },
            recordedBy: { select: { name: true, email: true } },
          },
        })
      : [];

  return {
    items: rows.map((row) => ({
      id: row.id,
      paymentNumber: row.paymentNumber,
      referenceNumber: row.referenceNumber,
      paymentDate: row.paymentDate.toISOString(),
      paymentMethod: row.paymentMethod,
      amount: toMoneyNumber(row.amount),
      currency: row.currency,
      notes: row.notes,
      supplierBillId: row.supplierBillId,
      billNumber: row.supplierBill.billNumber,
      supplierId: row.supplierId,
      supplierName: row.supplier.name,
      branchId: row.branchId,
      branchName: row.branch.name,
      recordedByName: row.recordedBy?.name ?? row.recordedBy?.email ?? null,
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
      totalPayments: agg._count._all,
      totalDisbursed: toMoneyNumber(agg._sum.amount),
    },
  };
}

export async function reverseSupplierPayment(
  actorUserId: string,
  companyId: string,
  paymentId: string,
  input: VoidDocumentInput,
  prismaClient?: PrismaClient
): Promise<SupplierBillDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    voidDocumentSchema,
    input,
    "Reversal reason is required."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const billId = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        supplierBillId: string;
        supplierId: string;
        branchId: string;
        paymentNumber: string;
        voidedAt: Date | null;
      }>
    >`
      SELECT "id", "supplierBillId", "supplierId", "branchId", "paymentNumber", "voidedAt"
      FROM "supplier_payments"
      WHERE "id" = ${paymentId} AND "companyId" = ${companyId}
      FOR UPDATE
    `;
    const payment = locked[0];
    if (!payment) {
      throw new CommercialServiceError(
        "NOT_FOUND",
        "Supplier payment was not found.",
        404
      );
    }
    assertRecordBranchAccess(membership, payment.branchId);
    if (payment.voidedAt) {
      throw new AccountingServiceError(
        "DOCUMENT_VOIDED",
        `Supplier payment ${payment.paymentNumber} has already been reversed.`,
        409
      );
    }

    await tx.$queryRaw`
      SELECT "id" FROM "supplier_bills" WHERE "id" = ${payment.supplierBillId} AND "companyId" = ${companyId} FOR UPDATE
    `;

    const origJe = await tx.journalEntry.findFirst({
      where: {
        companyId,
        sourceType: "SUPPLIER_PAYMENT",
        sourceId: payment.id,
        status: "POSTED",
      },
      include: { reversedBy: { select: { id: true } } },
    });
    if (origJe && !origJe.reversedBy) {
      await postReversalJournalEntryInTx(tx, {
        companyId,
        originalEntryId: origJe.id,
        reason: data.reason,
        sourceType: "SUPPLIER_PAYMENT_REVERSAL",
        sourceId: payment.id,
        branchId: payment.branchId,
        actorUserId,
      });
    }

    await tx.supplierPayment.update({
      where: { id_companyId: { id: payment.id, companyId } },
      data: {
        voidedAt: new Date(),
        voidReason: data.reason,
        voidedById: actorUserId,
      },
    });

    const bill = await tx.supplierBill.findFirst({
      where: { id: payment.supplierBillId, companyId },
      select: {
        id: true,
        billNumber: true,
        purchaseOrderId: true,
        totalAmount: true,
        status: true,
      },
    });
    if (bill && bill.status !== "VOID") {
      const activeSum = await tx.supplierPayment.aggregate({
        where: { companyId, supplierBillId: bill.id, voidedAt: null },
        _sum: { amount: true },
      });
      const paid = roundMoney(toDec(activeSum._sum.amount));
      const total = roundMoney(toDec(bill.totalAmount));
      const balance = roundMoney(total.minus(paid));
      const nextStatus: SupplierBillStatusValue = balance.lte(0)
        ? "PAID"
        : paid.gt(0)
          ? "PARTIAL"
          : "POSTED";

      await tx.supplierBill.update({
        where: { id_companyId: { id: bill.id, companyId } },
        data: {
          paidAmount: paid,
          balanceDue: balance.lt(0) ? ZERO_DEC : balance,
          status: nextStatus,
        },
      });

      if (bill.purchaseOrderId && nextStatus !== "PAID") {
        await tx.purchaseOrder.updateMany({
          where: { id: bill.purchaseOrderId, companyId, status: "PAID" },
          data: { status: "BILLED", updatedById: actorUserId },
        });
        await tx.supplierPurchase.updateMany({
          where: { companyId, purchaseOrderId: bill.purchaseOrderId, status: "PAID" },
          data: { status: "BILLED" },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "SUPPLIER_PAYMENT_REVERSED",
        targetType: "SupplierBill",
        targetId: payment.supplierBillId,
        metadata: {
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          reason: data.reason,
        },
      },
    });

    return payment.supplierBillId;
  });

  return getSupplierBillById(actorUserId, companyId, billId, prisma);
}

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
  escapeCsvCell,
  escapeHtml,
  formatAddressBlock,
  generateDocumentNumber,
  getConstraintTargetText,
  isInvoiceOverdue,
  normalizeDocumentNumber,
  parseCommercialInput,
  roundMoney,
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
import { AccountingServiceError } from "@/services/accounting.shared";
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
  convertQuotationToOrderSchema,
  convertSalesOrderToInvoiceSchema,
  customerPaymentInputSchema,
  customerPaymentQuerySchema,
  directSalesInvoiceInputSchema,
  salesInvoiceQuerySchema,
  salesOrderActionSchema,
  salesOrderInputSchema,
  salesOrderQuerySchema,
  salesQuotationInputSchema,
  salesQuotationQuerySchema,
  salesQuotationTransitionSchema,
  voidDocumentSchema,
  type ConvertQuotationToOrderInput,
  type ConvertSalesOrderToInvoiceInput,
  type CustomerPaymentInput,
  type CustomerPaymentQueryInput,
  type DirectSalesInvoiceInput,
  type SalesInvoiceQueryInput,
  type SalesInvoiceStatusValue,
  type SalesOrderActionInput,
  type SalesOrderInput,
  type SalesOrderQueryInput,
  type SalesOrderStatusValue,
  type SalesQuotationInput,
  type SalesQuotationQueryInput,
  type SalesQuotationStatusValue,
  type SalesQuotationTransitionInput,
  type VoidDocumentInput,
} from "@/validation/sales.schema";

export interface SalesLineItemDTO {
  id: string;
  lineNumber: number;
  productId: string;
  productSku: string;
  productName: string;
  unitCode: string | null;
  description: string | null;
  quantity: number;
  unitPrice: number;
  unitCostAtSale?: number | null;
  grossAmount: number;
  discountType: DiscountTypeValue;
  discountValue: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
}

export interface SalesQuotationRowDTO {
  id: string;
  quotationNumber: string;
  status: SalesQuotationStatusValue;
  quoteDate: string;
  validUntil: string | null;
  customerId: string;
  customerName: string;
  customerCode: string | null;
  branchId: string;
  branchCode: string;
  branchName: string;
  currency: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  totalAmount: number;
  itemCount: number;
  convertedOrderId: string | null;
  convertedOrderNumber: string | null;
  createdAt: string;
}

export interface SalesQuotationDetailDTO extends SalesQuotationRowDTO {
  discountType: DiscountTypeValue;
  discountValue: number;
  lineDiscountTotal: number;
  documentDiscountAmount: number;
  notes: string | null;
  terms: string | null;
  sentAt: string | null;
  acceptedAt: string | null;
  declinedAt: string | null;
  cancelledAt: string | null;
  createdByName: string | null;
  items: SalesLineItemDTO[];
  auditLogs: EntityAuditEventDTO[];
}

export interface SalesOrderRowDTO {
  id: string;
  orderNumber: string;
  status: SalesOrderStatusValue;
  orderDate: string;
  expectedDeliveryDate: string | null;
  customerId: string;
  customerName: string;
  customerCode: string | null;
  branchId: string;
  branchCode: string;
  branchName: string;
  quotationId: string | null;
  quotationNumber: string | null;
  activeInvoiceId: string | null;
  activeInvoiceNumber: string | null;
  currency: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  totalAmount: number;
  itemCount: number;
  createdAt: string;
}

export interface SalesOrderDetailDTO extends SalesOrderRowDTO {
  discountType: DiscountTypeValue;
  discountValue: number;
  lineDiscountTotal: number;
  documentDiscountAmount: number;
  billingAddressSnapshot: string | null;
  shippingAddressSnapshot: string | null;
  notes: string | null;
  terms: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  invoicedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdByName: string | null;
  items: SalesLineItemDTO[];
  auditLogs: EntityAuditEventDTO[];
}

export interface CustomerPaymentRowDTO {
  id: string;
  paymentNumber: string;
  referenceNumber: string | null;
  paymentDate: string;
  paymentMethod: PaymentMethodValue;
  amount: number;
  currency: string;
  notes: string | null;
  salesInvoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  branchId: string;
  branchName: string;
  recordedByName: string | null;
  createdAt: string;
}

export interface SalesInvoiceRowDTO {
  id: string;
  invoiceNumber: string;
  status: SalesInvoiceStatusValue;
  isOverdue: boolean;
  issueDate: string;
  dueDate: string | null;
  customerId: string;
  customerName: string;
  customerCode: string | null;
  branchId: string;
  branchCode: string;
  branchName: string;
  salesOrderId: string | null;
  salesOrderNumber: string | null;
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

export interface SalesInvoiceDetailDTO extends SalesInvoiceRowDTO {
  discountType: DiscountTypeValue;
  discountValue: number;
  lineDiscountTotal: number;
  documentDiscountAmount: number;
  customerNameSnapshot: string;
  customerEmailSnapshot: string | null;
  customerPhoneSnapshot: string | null;
  customerTaxIdSnapshot: string | null;
  billingAddressSnapshot: string | null;
  shippingAddressSnapshot: string | null;
  companyNameSnapshot: string;
  companyLegalNameSnapshot: string | null;
  companyTaxIdSnapshot: string | null;
  companyAddressSnapshot: string | null;
  notes: string | null;
  terms: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  createdByName: string | null;
  items: SalesLineItemDTO[];
  payments: CustomerPaymentRowDTO[];
  stockMovements: Array<{
    id: string;
    sku: string;
    productName: string;
    warehouseCode: string;
    quantityDelta: number;
    unitCost: number;
    totalCost: number;
    occurredAt: string;
  }>;
  auditLogs: EntityAuditEventDTO[];
}

export interface SalesMetadataDTO {
  companyCurrency: string;
  allowNegativeStock: boolean;
  customers: Array<{
    id: string;
    code: string | null;
    name: string;
    email: string | null;
    paymentTerms: string | null;
  }>;
  warehouses: Array<{
    id: string;
    code: string;
    name: string;
    isWarehouse: boolean;
  }>;
  products: Array<{
    id: string;
    sku: string;
    name: string;
    unitCode: string | null;
    sellingPrice: number;
    taxRate: number;
    trackInventory: boolean;
    allowBackorder: boolean;
    balancesByWarehouse: Record<string, number>;
  }>;
}

function mapSalesUniqueError(error: unknown): never {
  const target = getConstraintTargetText(error);
  if (target.includes("idempotency")) {
    throw new CommercialServiceError(
      "DUPLICATE_PAYMENT",
      "This request has already been processed.",
      409
    );
  }
  if (target.includes("invoicenumber")) {
    throw new CommercialServiceError(
      "DUPLICATE_NUMBER",
      "Invoice number already exists in this company.",
      409,
      { invoiceNumber: ["Invoice number is already in use."] }
    );
  }
  if (target.includes("quotationnumber")) {
    throw new CommercialServiceError(
      "DUPLICATE_NUMBER",
      "Quotation number already exists in this company.",
      409,
      { quotationNumber: ["Quotation number is already in use."] }
    );
  }
  if (target.includes("ordernumber")) {
    throw new CommercialServiceError(
      "DUPLICATE_NUMBER",
      "Sales order number already exists in this company.",
      409,
      { orderNumber: ["Sales order number is already in use."] }
    );
  }
  if (target.includes("salesorderid") || target.includes("unique_active_order")) {
    throw new CommercialServiceError(
      "DUPLICATE_CONVERSION",
      "This sales order has already been converted to an active invoice.",
      409
    );
  }
  if (target.includes("quotationid")) {
    throw new CommercialServiceError(
      "DUPLICATE_CONVERSION",
      "This quotation has already been converted to a sales order.",
      409
    );
  }
  if (target.includes("referencenumber") || target.includes("paymentnumber")) {
    throw new CommercialServiceError(
      "DUPLICATE_PAYMENT",
      "A payment with this payment or reference number has already been recorded.",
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
      "You do not have access to this branch document.",
      403
    );
  }
}

async function resolveSalesDocumentLinesInTx(
  tx: Prisma.TransactionClient,
  companyId: string,
  customerId: string,
  branchId: string,
  membership: VerifiedMembershipRecord,
  items: Array<{
    productId: string;
    description: string | null;
    quantity: number;
    unitPrice: number;
    discountType: DiscountTypeValue;
    discountValue: number;
    taxRate: number;
  }>,
  docDiscount: { discountType: DiscountTypeValue; discountValue: number },
  options?: { requireWarehouse?: boolean }
) {
  const [branch, customer, company] = await Promise.all([
    assertAccessibleBranchInTx(tx, companyId, branchId, membership, {
      requireWarehouse: options?.requireWarehouse ?? true,
      fieldPath: "branchId",
    }),
    tx.customer.findFirst({
      where: { id: customerId, companyId },
      include: {
        addresses: {
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        },
      },
    }),
    tx.company.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        name: true,
        legalName: true,
        taxId: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        state: true,
        postalCode: true,
        country: true,
        currency: true,
      },
    }),
  ]);

  if (!customer) {
    throw new CommercialServiceError(
      "CUSTOMER_NOT_FOUND",
      "Selected customer does not exist in this company.",
      404,
      { customerId: ["Selected customer was not found."] }
    );
  }
  if (customer.status === "ARCHIVED") {
    throw new CommercialServiceError(
      "ARCHIVED_REFERENCE",
      `Customer "${customer.name}" is archived and cannot be used on new transactions.`,
      409,
      { customerId: ["Archived customers cannot be selected."] }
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
        `Product ${product.sku} is archived and cannot be added.`,
        409,
        { [`items.${i}.productId`]: ["Archived products cannot be selected."] }
      );
    }
  }

  const totals = computeCommercialDocumentTotals({
    lines: items.map((item) => ({
      quantity: item.quantity,
      unitAmount: item.unitPrice,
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
      unitCode: product.unit?.code ?? null,
      description: item.description,
      quantity: calc.quantity,
      unitPrice: calc.unitAmount,
      grossAmount: calc.grossAmount,
      discountType: calc.discountType,
      discountValue: calc.discountValue,
      discountAmount: calc.discountAmount,
      taxRate: calc.taxRate,
      taxAmount: calc.taxAmount,
      lineTotal: calc.lineTotal,
    };
  });

  const billingAddr =
    customer.addresses.find((a) => a.type === "BILLING" && a.isDefault) ??
    customer.addresses.find((a) => a.type === "BILLING") ??
    customer.addresses.find((a) => a.isDefault) ??
    customer.addresses[0] ??
    null;

  const shippingAddr =
    customer.addresses.find((a) => a.type === "SHIPPING" && a.isDefault) ??
    customer.addresses.find((a) => a.type === "SHIPPING") ??
    billingAddr;

  return {
    branch,
    customer,
    company,
    totals,
    resolvedItems,
    billingAddressSnapshot: formatAddressBlock(billingAddr),
    shippingAddressSnapshot: formatAddressBlock(shippingAddr),
    companyAddressSnapshot: formatAddressBlock(company),
  };
}

export async function getSalesFormMetadata(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
): Promise<SalesMetadataDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const [company, customers, branches, products] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: { currency: true, allowNegativeStock: true },
    }),
    prisma.customer.findMany({
      where: { companyId, status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        email: true,
        paymentTerms: true,
      },
    }),
    prisma.branch.findMany({
      where: { companyId, isActive: true, isWarehouse: true },
      orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
      select: { id: true, code: true, name: true, isWarehouse: true },
    }),
    prisma.product.findMany({
      where: { companyId, status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        sku: true,
        name: true,
        sellingPrice: true,
        taxRate: true,
        trackInventory: true,
        allowBackorder: true,
        unit: { select: { code: true } },
      },
    }),
  ]);

  const warehouses = branches.filter((b) => canMemberAccessBranch(membership, b.id));
  const whIds = warehouses.map((w) => w.id);
  const balances =
    whIds.length > 0
      ? await prisma.stockBalance.findMany({
          where: { companyId, warehouseId: { in: whIds } },
          select: { productId: true, warehouseId: true, quantityOnHand: true },
        })
      : [];

  const balMap = new Map<string, Record<string, number>>();
  for (const row of balances) {
    const entry = balMap.get(row.productId) ?? {};
    entry[row.warehouseId] = toQtyNumber(row.quantityOnHand);
    balMap.set(row.productId, entry);
  }

  return {
    companyCurrency: company?.currency ?? "USD",
    allowNegativeStock: company?.allowNegativeStock ?? false,
    customers,
    warehouses,
    products: products.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      unitCode: p.unit?.code ?? null,
      sellingPrice: toMoneyNumber(p.sellingPrice),
      taxRate: Number(p.taxRate.toString()),
      trackInventory: p.trackInventory,
      allowBackorder: p.allowBackorder,
      balancesByWarehouse: balMap.get(p.id) ?? {},
    })),
  };
}

export async function listSalesQuotations(
  actorUserId: string,
  companyId: string,
  rawQuery: SalesQuotationQueryInput = {},
  prismaClient?: PrismaClient
): Promise<{
  items: SalesQuotationRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    draft: number;
    sent: number;
    accepted: number;
    converted: number;
    totalQuotedValue: number;
  };
}> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseCommercialInput(
    salesQuotationQuerySchema,
    rawQuery,
    "Invalid quotation query filters."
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
        sent: 0,
        accepted: 0,
        converted: 0,
        totalQuotedValue: 0,
      },
    };
  }

  const baseScope: Prisma.SalesQuotationWhereInput = {
    companyId,
    ...(branchScope ? { branchId: { in: branchScope } } : {}),
  };
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);
  const where: Prisma.SalesQuotationWhereInput = {
    ...baseScope,
    ...(query.status !== "ALL" ? { status: query.status } : {}),
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(dateFilter ? { quoteDate: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { quotationNumber: { contains: query.search, mode: "insensitive" } },
            { customer: { name: { contains: query.search, mode: "insensitive" } } },
            { customer: { code: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, draft, sent, accepted, converted, valueAgg] = await Promise.all([
    prisma.salesQuotation.count({ where }),
    prisma.salesQuotation.count({ where: { ...baseScope, status: "DRAFT" } }),
    prisma.salesQuotation.count({ where: { ...baseScope, status: "SENT" } }),
    prisma.salesQuotation.count({ where: { ...baseScope, status: "ACCEPTED" } }),
    prisma.salesQuotation.count({ where: { ...baseScope, status: "CONVERTED" } }),
    prisma.salesQuotation.aggregate({
      where: { ...baseScope, status: { notIn: ["CANCELLED", "DECLINED"] } },
      _sum: { totalAmount: true },
      _count: { _all: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.SalesQuotationOrderByWithRelationInput
  > = {
    quoteDate: (dir) => ({ quoteDate: dir }),
    quotationNumber: (dir) => ({ quotationNumber: dir }),
    totalAmount: (dir) => ({ totalAmount: dir }),
    status: (dir) => ({ status: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  const rows =
    total > 0
      ? await prisma.salesQuotation.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "asc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            customer: { select: { id: true, name: true, code: true } },
            branch: { select: { id: true, code: true, name: true } },
            salesOrder: { select: { id: true, orderNumber: true } },
            _count: { select: { items: true } },
          },
        })
      : [];

  return {
    items: rows.map((row) => ({
      id: row.id,
      quotationNumber: row.quotationNumber,
      status: row.status,
      quoteDate: row.quoteDate.toISOString(),
      validUntil: row.validUntil ? row.validUntil.toISOString() : null,
      customerId: row.customerId,
      customerName: row.customer.name,
      customerCode: row.customer.code,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      currency: row.currency,
      subtotal: toMoneyNumber(row.subtotal),
      discountTotal: toMoneyNumber(row.discountTotal),
      taxTotal: toMoneyNumber(row.taxTotal),
      totalAmount: toMoneyNumber(row.totalAmount),
      itemCount: row._count.items,
      convertedOrderId: row.salesOrder?.id ?? null,
      convertedOrderNumber: row.salesOrder?.orderNumber ?? null,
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
      total: valueAgg._count._all,
      draft,
      sent,
      accepted,
      converted,
      totalQuotedValue: toMoneyNumber(valueAgg._sum.totalAmount),
    },
  };
}

export async function getSalesQuotationById(
  actorUserId: string,
  companyId: string,
  quotationId: string,
  prismaClient?: PrismaClient
): Promise<SalesQuotationDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const record = await prisma.salesQuotation.findFirst({
    where: { id: quotationId, companyId },
    include: {
      customer: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, code: true, name: true } },
      salesOrder: { select: { id: true, orderNumber: true } },
      createdBy: { select: { name: true, email: true } },
      items: { orderBy: { lineNumber: "asc" } },
    },
  });

  if (!record) {
    throw new CommercialServiceError("NOT_FOUND", "Sales quotation was not found.", 404);
  }
  assertRecordBranchAccess(membership, record.branchId);

  const auditLogs = await prisma.auditLog.findMany({
    where: { companyId, targetType: "SalesQuotation", targetId: quotationId },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { actor: { select: { name: true, email: true } } },
  });

  return {
    id: record.id,
    quotationNumber: record.quotationNumber,
    status: record.status,
    quoteDate: record.quoteDate.toISOString(),
    validUntil: record.validUntil ? record.validUntil.toISOString() : null,
    customerId: record.customerId,
    customerName: record.customer.name,
    customerCode: record.customer.code,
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
    itemCount: record.items.length,
    convertedOrderId: record.salesOrder?.id ?? null,
    convertedOrderNumber: record.salesOrder?.orderNumber ?? null,
    notes: record.notes,
    terms: record.terms,
    sentAt: record.sentAt ? record.sentAt.toISOString() : null,
    acceptedAt: record.acceptedAt ? record.acceptedAt.toISOString() : null,
    declinedAt: record.declinedAt ? record.declinedAt.toISOString() : null,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    createdByName: record.createdBy?.name ?? record.createdBy?.email ?? null,
    createdAt: record.createdAt.toISOString(),
    items: record.items.map((item) => ({
      id: item.id,
      lineNumber: item.lineNumber,
      productId: item.productId,
      productSku: item.productSku,
      productName: item.productName,
      unitCode: item.unitCode,
      description: item.description,
      quantity: toQtyNumber(item.quantity),
      unitPrice: toQtyNumber(item.unitPrice),
      grossAmount: toMoneyNumber(item.grossAmount),
      discountType: item.discountType,
      discountValue: toQtyNumber(item.discountValue),
      discountAmount: toMoneyNumber(item.discountAmount),
      taxRate: Number(item.taxRate.toString()),
      taxAmount: toMoneyNumber(item.taxAmount),
      lineTotal: toMoneyNumber(item.lineTotal),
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

export async function createSalesQuotation(
  actorUserId: string,
  companyId: string,
  input: SalesQuotationInput,
  prismaClient?: PrismaClient
): Promise<SalesQuotationDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseCommercialInput(
    salesQuotationInputSchema,
    input,
    "Invalid quotation payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const quotationNumber = data.quotationNumber ?? generateDocumentNumber("QUO");
  const quotationNumberNormalized = normalizeDocumentNumber(quotationNumber);
  const quoteDate = data.quoteDate ? new Date(data.quoteDate) : new Date();
  const validUntil = data.validUntil ? new Date(data.validUntil) : null;

  try {
    const createdId = await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.salesQuotation.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_NUMBER",
            "This quotation submission has already been processed.",
            409
          );
        }
      }

      const duplicateNum = await tx.salesQuotation.findUnique({
        where: {
          companyId_quotationNumberNormalized: {
            companyId,
            quotationNumberNormalized,
          },
        },
        select: { id: true },
      });
      if (duplicateNum) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Quotation number "${quotationNumber}" already exists in this company.`,
          409,
          { quotationNumber: [`Quotation "${quotationNumber}" is already in use.`] }
        );
      }

      const resolved = await resolveSalesDocumentLinesInTx(
        tx,
        companyId,
        data.customerId,
        data.branchId,
        membership,
        data.items,
        { discountType: data.discountType, discountValue: data.discountValue },
        { requireWarehouse: true }
      );

      const quotation = await tx.salesQuotation.create({
        data: {
          companyId,
          branchId: resolved.branch.id,
          customerId: resolved.customer.id,
          quotationNumber,
          quotationNumberNormalized,
          idempotencyKey: data.idempotencyKey,
          status: "DRAFT",
          quoteDate,
          validUntil,
          currency: resolved.company?.currency ?? "USD",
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
              ...line,
            })),
          },
        },
        select: { id: true },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SALES_QUOTATION_CREATED",
          targetType: "SalesQuotation",
          targetId: quotation.id,
          metadata: {
            quotationNumber,
            customerId: resolved.customer.id,
            totalAmount: toMoneyNumber(resolved.totals.totalAmount),
          },
        },
      });

      return quotation.id;
    });

    return getSalesQuotationById(actorUserId, companyId, createdId, prisma);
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
      mapSalesUniqueError(error);
    }
    throw error;
  }
}

export async function updateSalesQuotation(
  actorUserId: string,
  companyId: string,
  quotationId: string,
  input: SalesQuotationInput,
  prismaClient?: PrismaClient
): Promise<SalesQuotationDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseCommercialInput(
    salesQuotationInputSchema,
    input,
    "Invalid quotation payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  try {
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: SalesQuotationStatusValue;
          branchId: string;
          quotationNumber: string;
        }>
      >`
        SELECT "id", "status", "branchId", "quotationNumber"
        FROM "sales_quotations"
        WHERE "id" = ${quotationId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;
      const existing = locked[0];
      if (!existing) {
        throw new CommercialServiceError(
          "NOT_FOUND",
          "Sales quotation was not found.",
          404
        );
      }
      assertRecordBranchAccess(membership, existing.branchId);

      if (existing.status !== "DRAFT") {
        throw new CommercialServiceError(
          "DOCUMENT_FINALIZED",
          `Quotation ${existing.quotationNumber} is ${existing.status} and cannot be edited.`,
          409
        );
      }

      const quotationNumber = data.quotationNumber ?? existing.quotationNumber;
      const quotationNumberNormalized = normalizeDocumentNumber(quotationNumber);
      const dup = await tx.salesQuotation.findFirst({
        where: {
          companyId,
          quotationNumberNormalized,
          id: { not: quotationId },
        },
        select: { id: true },
      });
      if (dup) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Quotation number "${quotationNumber}" already exists in this company.`,
          409,
          { quotationNumber: [`Quotation "${quotationNumber}" is already in use.`] }
        );
      }

      const resolved = await resolveSalesDocumentLinesInTx(
        tx,
        companyId,
        data.customerId,
        data.branchId,
        membership,
        data.items,
        { discountType: data.discountType, discountValue: data.discountValue },
        { requireWarehouse: true }
      );

      await tx.salesQuotationItem.deleteMany({ where: { quotationId, companyId } });
      await tx.salesQuotation.update({
        where: { id_companyId: { id: quotationId, companyId } },
        data: {
          branchId: resolved.branch.id,
          customerId: resolved.customer.id,
          quotationNumber,
          quotationNumberNormalized,
          quoteDate: data.quoteDate ? new Date(data.quoteDate) : undefined,
          validUntil: data.validUntil ? new Date(data.validUntil) : null,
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
            create: resolved.resolvedItems.map((line) => ({ ...line })),
          },
        },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SALES_QUOTATION_UPDATED",
          targetType: "SalesQuotation",
          targetId: quotationId,
          metadata: {
            quotationNumber,
            totalAmount: toMoneyNumber(resolved.totals.totalAmount),
          },
        },
      });
    });

    return getSalesQuotationById(actorUserId, companyId, quotationId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapSalesUniqueError(error);
    }
    throw error;
  }
}

export async function transitionSalesQuotation(
  actorUserId: string,
  companyId: string,
  quotationId: string,
  input: SalesQuotationTransitionInput,
  prismaClient?: PrismaClient
): Promise<SalesQuotationDetailDTO> {
  const data = parseCommercialInput(
    salesQuotationTransitionSchema,
    input,
    "Invalid quotation transition."
  );
  const requiredPerm = data.action === "SEND" ? "operations:write" : "operations:approve";
  const membership = await requireCompanyPermission(actorUserId, companyId, requiredPerm);
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        status: SalesQuotationStatusValue;
        branchId: string;
        quotationNumber: string;
      }>
    >`
      SELECT "id", "status", "branchId", "quotationNumber"
      FROM "sales_quotations"
      WHERE "id" = ${quotationId} AND "companyId" = ${companyId}
      FOR UPDATE
    `;
    const existing = locked[0];
    if (!existing) {
      throw new CommercialServiceError(
        "NOT_FOUND",
        "Sales quotation was not found.",
        404
      );
    }
    assertRecordBranchAccess(membership, existing.branchId);

    const now = new Date();
    let nextStatus: SalesQuotationStatusValue;
    const timestampData: Prisma.SalesQuotationUpdateInput = {
      updatedBy: { connect: { id: actorUserId } },
    };

    switch (data.action) {
      case "SEND":
        if (existing.status !== "DRAFT") {
          throw new CommercialServiceError(
            "INVALID_STATUS_TRANSITION",
            "Only draft quotations can be marked as sent.",
            409
          );
        }
        nextStatus = "SENT";
        timestampData.sentAt = now;
        break;
      case "ACCEPT":
        if (existing.status !== "DRAFT" && existing.status !== "SENT") {
          throw new CommercialServiceError(
            "INVALID_STATUS_TRANSITION",
            `Cannot accept a quotation in ${existing.status} status.`,
            409
          );
        }
        nextStatus = "ACCEPTED";
        timestampData.acceptedAt = now;
        break;
      case "DECLINE":
        if (existing.status !== "DRAFT" && existing.status !== "SENT") {
          throw new CommercialServiceError(
            "INVALID_STATUS_TRANSITION",
            `Cannot decline a quotation in ${existing.status} status.`,
            409
          );
        }
        nextStatus = "DECLINED";
        timestampData.declinedAt = now;
        break;
      case "EXPIRE":
        if (existing.status !== "DRAFT" && existing.status !== "SENT") {
          throw new CommercialServiceError(
            "INVALID_STATUS_TRANSITION",
            `Cannot expire a quotation in ${existing.status} status.`,
            409
          );
        }
        nextStatus = "EXPIRED";
        break;
      case "CANCEL":
        if (existing.status === "CONVERTED" || existing.status === "CANCELLED") {
          throw new CommercialServiceError(
            "DOCUMENT_FINALIZED",
            `Quotation ${existing.quotationNumber} is ${existing.status} and cannot be cancelled.`,
            409
          );
        }
        nextStatus = "CANCELLED";
        timestampData.cancelledAt = now;
        break;
    }

    await tx.salesQuotation.update({
      where: { id_companyId: { id: quotationId, companyId } },
      data: {
        status: nextStatus,
        ...timestampData,
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: `SALES_QUOTATION_${nextStatus}`,
        targetType: "SalesQuotation",
        targetId: quotationId,
        metadata: {
          quotationNumber: existing.quotationNumber,
          previousStatus: existing.status,
        },
      },
    });
  });

  return getSalesQuotationById(actorUserId, companyId, quotationId, prisma);
}

export async function convertQuotationToSalesOrder(
  actorUserId: string,
  companyId: string,
  quotationId: string,
  input: ConvertQuotationToOrderInput = {},
  prismaClient?: PrismaClient
): Promise<SalesOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseCommercialInput(
    convertQuotationToOrderSchema,
    input,
    "Invalid quotation conversion request."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const orderNumber = data.orderNumber ?? generateDocumentNumber("SO");
  const orderNumberNormalized = normalizeDocumentNumber(orderNumber);
  const orderDate = data.orderDate ? new Date(data.orderDate) : new Date();
  const expectedDeliveryDate = data.expectedDeliveryDate
    ? new Date(data.expectedDeliveryDate)
    : null;

  try {
    const orderId = await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.salesOrder.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_CONVERSION",
            "This quotation conversion has already been processed.",
            409
          );
        }
      }

      const locked = await tx.$queryRaw<
        Array<{ id: string; status: SalesQuotationStatusValue; branchId: string }>
      >`
        SELECT "id", "status", "branchId"
        FROM "sales_quotations"
        WHERE "id" = ${quotationId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;
      const qHead = locked[0];
      if (!qHead) {
        throw new CommercialServiceError(
          "NOT_FOUND",
          "Sales quotation was not found.",
          404
        );
      }
      assertRecordBranchAccess(membership, qHead.branchId);

      if (
        qHead.status !== "DRAFT" &&
        qHead.status !== "SENT" &&
        qHead.status !== "ACCEPTED"
      ) {
        throw new CommercialServiceError(
          "DUPLICATE_CONVERSION",
          `Quotation in ${qHead.status} status cannot be converted to a sales order.`,
          409
        );
      }

      const quotation = await tx.salesQuotation.findFirst({
        where: { id: quotationId, companyId },
        include: {
          items: { orderBy: { lineNumber: "asc" } },
          customer: {
            include: {
              addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
            },
          },
        },
      });
      if (!quotation) {
        throw new CommercialServiceError(
          "NOT_FOUND",
          "Sales quotation was not found.",
          404
        );
      }

      const existingOrder = await tx.salesOrder.findFirst({
        where: { companyId, quotationId },
        select: { id: true },
      });
      if (existingOrder) {
        throw new CommercialServiceError(
          "DUPLICATE_CONVERSION",
          "This quotation has already been converted to a sales order.",
          409
        );
      }

      const billingAddr =
        quotation.customer.addresses.find((a) => a.type === "BILLING" && a.isDefault) ??
        quotation.customer.addresses.find((a) => a.type === "BILLING") ??
        quotation.customer.addresses[0] ??
        null;
      const shippingAddr =
        quotation.customer.addresses.find((a) => a.type === "SHIPPING" && a.isDefault) ??
        quotation.customer.addresses.find((a) => a.type === "SHIPPING") ??
        billingAddr;

      const order = await tx.salesOrder.create({
        data: {
          companyId,
          branchId: quotation.branchId,
          customerId: quotation.customerId,
          quotationId: quotation.id,
          orderNumber,
          orderNumberNormalized,
          idempotencyKey: data.idempotencyKey,
          status: "DRAFT",
          orderDate,
          expectedDeliveryDate,
          currency: quotation.currency,
          discountType: quotation.discountType,
          discountValue: quotation.discountValue,
          subtotal: quotation.subtotal,
          lineDiscountTotal: quotation.lineDiscountTotal,
          documentDiscountAmount: quotation.documentDiscountAmount,
          discountTotal: quotation.discountTotal,
          taxTotal: quotation.taxTotal,
          totalAmount: quotation.totalAmount,
          billingAddressSnapshot: formatAddressBlock(billingAddr),
          shippingAddressSnapshot: formatAddressBlock(shippingAddr),
          notes: quotation.notes,
          terms: quotation.terms,
          createdById: actorUserId,
          updatedById: actorUserId,
          items: {
            create: quotation.items.map((item) => ({
              lineNumber: item.lineNumber,
              productId: item.productId,
              productSku: item.productSku,
              productName: item.productName,
              unitCode: item.unitCode,
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              grossAmount: item.grossAmount,
              discountType: item.discountType,
              discountValue: item.discountValue,
              discountAmount: item.discountAmount,
              taxRate: item.taxRate,
              taxAmount: item.taxAmount,
              lineTotal: item.lineTotal,
            })),
          },
        },
        select: { id: true },
      });

      await tx.salesQuotation.update({
        where: { id_companyId: { id: quotationId, companyId } },
        data: {
          status: "CONVERTED",
          acceptedAt: quotation.acceptedAt ?? new Date(),
          updatedById: actorUserId,
        },
      });

      await Promise.all([
        tx.auditLog.create({
          data: {
            companyId,
            actorUserId,
            action: "SALES_QUOTATION_CONVERTED",
            targetType: "SalesQuotation",
            targetId: quotationId,
            metadata: { orderId: order.id, orderNumber },
          },
        }),
        tx.auditLog.create({
          data: {
            companyId,
            actorUserId,
            action: "SALES_ORDER_CREATED",
            targetType: "SalesOrder",
            targetId: order.id,
            metadata: { orderNumber, sourceQuotationId: quotationId },
          },
        }),
      ]);

      return order.id;
    });

    return getSalesOrderById(actorUserId, companyId, orderId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapSalesUniqueError(error);
    }
    throw error;
  }
}

export async function listSalesOrders(
  actorUserId: string,
  companyId: string,
  rawQuery: SalesOrderQueryInput = {},
  prismaClient?: PrismaClient
): Promise<{
  items: SalesOrderRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    draft: number;
    approved: number;
    invoiced: number;
    cancelled: number;
    approvedPipelineValue: number;
    invoicedTotalValue: number;
  };
}> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseCommercialInput(
    salesOrderQuerySchema,
    rawQuery,
    "Invalid sales order query filters."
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
        approved: 0,
        invoiced: 0,
        cancelled: 0,
        approvedPipelineValue: 0,
        invoicedTotalValue: 0,
      },
    };
  }

  const baseScope: Prisma.SalesOrderWhereInput = {
    companyId,
    ...(branchScope ? { branchId: { in: branchScope } } : {}),
  };
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);
  const where: Prisma.SalesOrderWhereInput = {
    ...baseScope,
    ...(query.status !== "ALL" ? { status: query.status } : {}),
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(dateFilter ? { orderDate: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { orderNumber: { contains: query.search, mode: "insensitive" } },
            { customer: { name: { contains: query.search, mode: "insensitive" } } },
            { customer: { code: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, draft, approvedAgg, invoicedAgg, cancelled] = await Promise.all([
    prisma.salesOrder.count({ where }),
    prisma.salesOrder.count({ where: { ...baseScope, status: "DRAFT" } }),
    prisma.salesOrder.aggregate({
      where: { ...baseScope, status: "APPROVED" },
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    prisma.salesOrder.aggregate({
      where: { ...baseScope, status: "INVOICED" },
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    prisma.salesOrder.count({ where: { ...baseScope, status: "CANCELLED" } }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.SalesOrderOrderByWithRelationInput
  > = {
    orderDate: (dir) => ({ orderDate: dir }),
    orderNumber: (dir) => ({ orderNumber: dir }),
    totalAmount: (dir) => ({ totalAmount: dir }),
    status: (dir) => ({ status: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  const rows =
    total > 0
      ? await prisma.salesOrder.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "asc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            customer: { select: { id: true, name: true, code: true } },
            branch: { select: { id: true, code: true, name: true } },
            quotation: { select: { id: true, quotationNumber: true } },
            invoices: {
              where: { status: { not: "VOID" } },
              select: { id: true, invoiceNumber: true },
              take: 1,
            },
            _count: { select: { items: true } },
          },
        })
      : [];

  return {
    items: rows.map((row) => ({
      id: row.id,
      orderNumber: row.orderNumber,
      status: row.status,
      orderDate: row.orderDate.toISOString(),
      expectedDeliveryDate: row.expectedDeliveryDate
        ? row.expectedDeliveryDate.toISOString()
        : null,
      customerId: row.customerId,
      customerName: row.customer.name,
      customerCode: row.customer.code,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      quotationId: row.quotation?.id ?? null,
      quotationNumber: row.quotation?.quotationNumber ?? null,
      activeInvoiceId: row.invoices[0]?.id ?? null,
      activeInvoiceNumber: row.invoices[0]?.invoiceNumber ?? null,
      currency: row.currency,
      subtotal: toMoneyNumber(row.subtotal),
      discountTotal: toMoneyNumber(row.discountTotal),
      taxTotal: toMoneyNumber(row.taxTotal),
      totalAmount: toMoneyNumber(row.totalAmount),
      itemCount: row._count.items,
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
      total: draft + approvedAgg._count._all + invoicedAgg._count._all + cancelled,
      draft,
      approved: approvedAgg._count._all,
      invoiced: invoicedAgg._count._all,
      cancelled,
      approvedPipelineValue: toMoneyNumber(approvedAgg._sum.totalAmount),
      invoicedTotalValue: toMoneyNumber(invoicedAgg._sum.totalAmount),
    },
  };
}

export async function getSalesOrderById(
  actorUserId: string,
  companyId: string,
  orderId: string,
  prismaClient?: PrismaClient
): Promise<SalesOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const record = await prisma.salesOrder.findFirst({
    where: { id: orderId, companyId },
    include: {
      customer: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, code: true, name: true } },
      quotation: { select: { id: true, quotationNumber: true } },
      invoices: {
        where: { status: { not: "VOID" } },
        select: { id: true, invoiceNumber: true },
        take: 1,
      },
      approvedBy: { select: { name: true, email: true } },
      createdBy: { select: { name: true, email: true } },
      items: { orderBy: { lineNumber: "asc" } },
    },
  });

  if (!record) {
    throw new CommercialServiceError("NOT_FOUND", "Sales order was not found.", 404);
  }
  assertRecordBranchAccess(membership, record.branchId);

  const auditLogs = await prisma.auditLog.findMany({
    where: { companyId, targetType: "SalesOrder", targetId: orderId },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { actor: { select: { name: true, email: true } } },
  });

  return {
    id: record.id,
    orderNumber: record.orderNumber,
    status: record.status,
    orderDate: record.orderDate.toISOString(),
    expectedDeliveryDate: record.expectedDeliveryDate
      ? record.expectedDeliveryDate.toISOString()
      : null,
    customerId: record.customerId,
    customerName: record.customer.name,
    customerCode: record.customer.code,
    branchId: record.branchId,
    branchCode: record.branch.code,
    branchName: record.branch.name,
    quotationId: record.quotation?.id ?? null,
    quotationNumber: record.quotation?.quotationNumber ?? null,
    activeInvoiceId: record.invoices[0]?.id ?? null,
    activeInvoiceNumber: record.invoices[0]?.invoiceNumber ?? null,
    currency: record.currency,
    discountType: record.discountType,
    discountValue: toQtyNumber(record.discountValue),
    subtotal: toMoneyNumber(record.subtotal),
    lineDiscountTotal: toMoneyNumber(record.lineDiscountTotal),
    documentDiscountAmount: toMoneyNumber(record.documentDiscountAmount),
    discountTotal: toMoneyNumber(record.discountTotal),
    taxTotal: toMoneyNumber(record.taxTotal),
    totalAmount: toMoneyNumber(record.totalAmount),
    itemCount: record.items.length,
    billingAddressSnapshot: record.billingAddressSnapshot,
    shippingAddressSnapshot: record.shippingAddressSnapshot,
    notes: record.notes,
    terms: record.terms,
    approvedAt: record.approvedAt ? record.approvedAt.toISOString() : null,
    approvedByName: record.approvedBy?.name ?? record.approvedBy?.email ?? null,
    invoicedAt: record.invoicedAt ? record.invoicedAt.toISOString() : null,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    cancelReason: record.cancelReason,
    createdByName: record.createdBy?.name ?? record.createdBy?.email ?? null,
    createdAt: record.createdAt.toISOString(),
    items: record.items.map((item) => ({
      id: item.id,
      lineNumber: item.lineNumber,
      productId: item.productId,
      productSku: item.productSku,
      productName: item.productName,
      unitCode: item.unitCode,
      description: item.description,
      quantity: toQtyNumber(item.quantity),
      unitPrice: toQtyNumber(item.unitPrice),
      grossAmount: toMoneyNumber(item.grossAmount),
      discountType: item.discountType,
      discountValue: toQtyNumber(item.discountValue),
      discountAmount: toMoneyNumber(item.discountAmount),
      taxRate: Number(item.taxRate.toString()),
      taxAmount: toMoneyNumber(item.taxAmount),
      lineTotal: toMoneyNumber(item.lineTotal),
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

export async function createSalesOrder(
  actorUserId: string,
  companyId: string,
  input: SalesOrderInput,
  prismaClient?: PrismaClient
): Promise<SalesOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseCommercialInput(
    salesOrderInputSchema,
    input,
    "Invalid sales order payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const orderNumber = data.orderNumber ?? generateDocumentNumber("SO");
  const orderNumberNormalized = normalizeDocumentNumber(orderNumber);
  const orderDate = data.orderDate ? new Date(data.orderDate) : new Date();
  const expectedDeliveryDate = data.expectedDeliveryDate
    ? new Date(data.expectedDeliveryDate)
    : null;

  try {
    const createdId = await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.salesOrder.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_NUMBER",
            "This sales order has already been submitted.",
            409
          );
        }
      }

      const dup = await tx.salesOrder.findUnique({
        where: { companyId_orderNumberNormalized: { companyId, orderNumberNormalized } },
        select: { id: true },
      });
      if (dup) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Sales order "${orderNumber}" already exists in this company.`,
          409,
          { orderNumber: [`Sales order "${orderNumber}" is already in use.`] }
        );
      }

      const resolved = await resolveSalesDocumentLinesInTx(
        tx,
        companyId,
        data.customerId,
        data.branchId,
        membership,
        data.items,
        { discountType: data.discountType, discountValue: data.discountValue },
        { requireWarehouse: true }
      );

      const order = await tx.salesOrder.create({
        data: {
          companyId,
          branchId: resolved.branch.id,
          customerId: resolved.customer.id,
          orderNumber,
          orderNumberNormalized,
          idempotencyKey: data.idempotencyKey,
          status: "DRAFT",
          orderDate,
          expectedDeliveryDate,
          currency: resolved.company?.currency ?? "USD",
          discountType: resolved.totals.discountType,
          discountValue: resolved.totals.discountValue,
          subtotal: resolved.totals.subtotal,
          lineDiscountTotal: resolved.totals.lineDiscountTotal,
          documentDiscountAmount: resolved.totals.documentDiscountAmount,
          discountTotal: resolved.totals.discountTotal,
          taxTotal: resolved.totals.taxTotal,
          totalAmount: resolved.totals.totalAmount,
          billingAddressSnapshot: resolved.billingAddressSnapshot,
          shippingAddressSnapshot: resolved.shippingAddressSnapshot,
          notes: data.notes,
          terms: data.terms,
          createdById: actorUserId,
          updatedById: actorUserId,
          items: {
            create: resolved.resolvedItems.map((line) => ({ ...line })),
          },
        },
        select: { id: true },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SALES_ORDER_CREATED",
          targetType: "SalesOrder",
          targetId: order.id,
          metadata: {
            orderNumber,
            customerId: resolved.customer.id,
            totalAmount: toMoneyNumber(resolved.totals.totalAmount),
          },
        },
      });

      return order.id;
    });

    return getSalesOrderById(actorUserId, companyId, createdId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapSalesUniqueError(error);
    }
    throw error;
  }
}

export async function updateSalesOrder(
  actorUserId: string,
  companyId: string,
  orderId: string,
  input: SalesOrderInput,
  prismaClient?: PrismaClient
): Promise<SalesOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseCommercialInput(
    salesOrderInputSchema,
    input,
    "Invalid sales order payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  try {
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: SalesOrderStatusValue;
          branchId: string;
          orderNumber: string;
        }>
      >`
        SELECT "id", "status", "branchId", "orderNumber"
        FROM "sales_orders"
        WHERE "id" = ${orderId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;
      const existing = locked[0];
      if (!existing) {
        throw new CommercialServiceError("NOT_FOUND", "Sales order was not found.", 404);
      }
      assertRecordBranchAccess(membership, existing.branchId);

      if (existing.status !== "DRAFT") {
        throw new CommercialServiceError(
          "DOCUMENT_FINALIZED",
          `Sales order ${existing.orderNumber} is ${existing.status} and cannot be modified.`,
          409
        );
      }

      const orderNumber = data.orderNumber ?? existing.orderNumber;
      const orderNumberNormalized = normalizeDocumentNumber(orderNumber);
      const dup = await tx.salesOrder.findFirst({
        where: { companyId, orderNumberNormalized, id: { not: orderId } },
        select: { id: true },
      });
      if (dup) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Sales order "${orderNumber}" already exists in this company.`,
          409,
          { orderNumber: [`Sales order "${orderNumber}" is already in use.`] }
        );
      }

      const resolved = await resolveSalesDocumentLinesInTx(
        tx,
        companyId,
        data.customerId,
        data.branchId,
        membership,
        data.items,
        { discountType: data.discountType, discountValue: data.discountValue },
        { requireWarehouse: true }
      );

      await tx.salesOrderItem.deleteMany({ where: { salesOrderId: orderId, companyId } });
      await tx.salesOrder.update({
        where: { id_companyId: { id: orderId, companyId } },
        data: {
          branchId: resolved.branch.id,
          customerId: resolved.customer.id,
          orderNumber,
          orderNumberNormalized,
          orderDate: data.orderDate ? new Date(data.orderDate) : undefined,
          expectedDeliveryDate: data.expectedDeliveryDate
            ? new Date(data.expectedDeliveryDate)
            : null,
          discountType: resolved.totals.discountType,
          discountValue: resolved.totals.discountValue,
          subtotal: resolved.totals.subtotal,
          lineDiscountTotal: resolved.totals.lineDiscountTotal,
          documentDiscountAmount: resolved.totals.documentDiscountAmount,
          discountTotal: resolved.totals.discountTotal,
          taxTotal: resolved.totals.taxTotal,
          totalAmount: resolved.totals.totalAmount,
          billingAddressSnapshot: resolved.billingAddressSnapshot,
          shippingAddressSnapshot: resolved.shippingAddressSnapshot,
          notes: data.notes,
          terms: data.terms,
          updatedById: actorUserId,
          items: {
            create: resolved.resolvedItems.map((line) => ({ ...line })),
          },
        },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SALES_ORDER_UPDATED",
          targetType: "SalesOrder",
          targetId: orderId,
          metadata: {
            orderNumber,
            totalAmount: toMoneyNumber(resolved.totals.totalAmount),
          },
        },
      });
    });

    return getSalesOrderById(actorUserId, companyId, orderId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapSalesUniqueError(error);
    }
    throw error;
  }
}

export async function actOnSalesOrder(
  actorUserId: string,
  companyId: string,
  orderId: string,
  input: SalesOrderActionInput,
  prismaClient?: PrismaClient
): Promise<SalesOrderDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    salesOrderActionSchema,
    input,
    "Invalid sales order action."
  );
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        status: SalesOrderStatusValue;
        branchId: string;
        orderNumber: string;
      }>
    >`
      SELECT "id", "status", "branchId", "orderNumber"
      FROM "sales_orders"
      WHERE "id" = ${orderId} AND "companyId" = ${companyId}
      FOR UPDATE
    `;
    const existing = locked[0];
    if (!existing) {
      throw new CommercialServiceError("NOT_FOUND", "Sales order was not found.", 404);
    }
    assertRecordBranchAccess(membership, existing.branchId);

    const now = new Date();
    if (data.action === "APPROVE") {
      if (existing.status !== "DRAFT") {
        throw new CommercialServiceError(
          "INVALID_STATUS_TRANSITION",
          `Only draft orders can be approved (current status: ${existing.status}).`,
          409
        );
      }

      await tx.salesOrder.update({
        where: { id_companyId: { id: orderId, companyId } },
        data: {
          status: "APPROVED",
          approvedAt: now,
          approvedById: actorUserId,
          updatedById: actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SALES_ORDER_APPROVED",
          targetType: "SalesOrder",
          targetId: orderId,
          metadata: { orderNumber: existing.orderNumber },
        },
      });
    } else {
      if (existing.status === "INVOICED" || existing.status === "CANCELLED") {
        throw new CommercialServiceError(
          "DOCUMENT_FINALIZED",
          `Order ${existing.orderNumber} is ${existing.status} and cannot be cancelled.`,
          409
        );
      }

      await tx.salesOrder.update({
        where: { id_companyId: { id: orderId, companyId } },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancelReason: data.cancelReason,
          updatedById: actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SALES_ORDER_CANCELLED",
          targetType: "SalesOrder",
          targetId: orderId,
          metadata: {
            orderNumber: existing.orderNumber,
            cancelReason: data.cancelReason,
          },
        },
      });
    }
  });

  return getSalesOrderById(actorUserId, companyId, orderId, prisma);
}

/**
 * Atomically converts an APPROVED sales order into a finalized SalesInvoice:
 * - Locks the sales order row (`FOR UPDATE`) to prevent duplicate conversion
 * - Enforces unique invoice numbers per company
 * - Deducts stock via the inventory movement service (`SALE_OUT`)
 * - Preserves historical line prices, discounts, taxes, and customer/company snapshots
 * - Records a CustomerTransaction (`INVOICE`) and AuditLogs
 */
export async function convertSalesOrderToInvoice(
  actorUserId: string,
  companyId: string,
  orderId: string,
  input: ConvertSalesOrderToInvoiceInput = {},
  prismaClient?: PrismaClient
): Promise<SalesInvoiceDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    convertSalesOrderToInvoiceSchema,
    input,
    "Invalid invoice conversion payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const invoiceNumber = data.invoiceNumber ?? generateDocumentNumber("INV");
  const invoiceNumberNormalized = normalizeDocumentNumber(invoiceNumber);
  const issueDate = data.issueDate ? new Date(data.issueDate) : new Date();
  const dueDate = data.dueDate ? new Date(data.dueDate) : null;

  try {
    const invoiceId = await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.salesInvoice.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_CONVERSION",
            "This invoice conversion request has already been processed.",
            409
          );
        }
      }

      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: SalesOrderStatusValue;
          branchId: string;
          orderNumber: string;
        }>
      >`
        SELECT "id", "status", "branchId", "orderNumber"
        FROM "sales_orders"
        WHERE "id" = ${orderId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;
      const lockedOrder = locked[0];
      if (!lockedOrder) {
        throw new CommercialServiceError("NOT_FOUND", "Sales order was not found.", 404);
      }
      assertRecordBranchAccess(membership, lockedOrder.branchId);

      if (lockedOrder.status === "INVOICED") {
        throw new CommercialServiceError(
          "DUPLICATE_CONVERSION",
          `Sales order ${lockedOrder.orderNumber} has already been converted to an invoice.`,
          409
        );
      }
      if (lockedOrder.status !== "APPROVED") {
        throw new CommercialServiceError(
          "INVALID_STATUS_TRANSITION",
          `Sales order ${lockedOrder.orderNumber} must be APPROVED before invoicing (current: ${lockedOrder.status}).`,
          409
        );
      }

      const existingActiveInvoice = await tx.salesInvoice.findFirst({
        where: { companyId, salesOrderId: orderId, status: { not: "VOID" } },
        select: { id: true, invoiceNumber: true },
      });
      if (existingActiveInvoice) {
        throw new CommercialServiceError(
          "DUPLICATE_CONVERSION",
          `Order ${lockedOrder.orderNumber} is already linked to active invoice ${existingActiveInvoice.invoiceNumber}.`,
          409
        );
      }

      const duplicateInvoiceNumber = await tx.salesInvoice.findUnique({
        where: {
          companyId_invoiceNumberNormalized: { companyId, invoiceNumberNormalized },
        },
        select: { id: true },
      });
      if (duplicateInvoiceNumber) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Invoice number "${invoiceNumber}" already exists in this company.`,
          409,
          { invoiceNumber: [`Invoice "${invoiceNumber}" is already in use.`] }
        );
      }

      const [order, company] = await Promise.all([
        tx.salesOrder.findFirst({
          where: { id: orderId, companyId },
          include: {
            items: { orderBy: { lineNumber: "asc" } },
            customer: {
              include: {
                addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
              },
            },
          },
        }),
        tx.company.findUnique({
          where: { id: companyId },
          select: {
            name: true,
            legalName: true,
            taxId: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            state: true,
            postalCode: true,
            country: true,
          },
        }),
      ]);

      if (!order || !company) {
        throw new CommercialServiceError("NOT_FOUND", "Sales order was not found.", 404);
      }

      const billingAddr =
        order.customer.addresses.find((a) => a.type === "BILLING" && a.isDefault) ??
        order.customer.addresses.find((a) => a.type === "BILLING") ??
        order.customer.addresses[0] ??
        null;
      const shippingAddr =
        order.customer.addresses.find((a) => a.type === "SHIPPING" && a.isDefault) ??
        order.customer.addresses.find((a) => a.type === "SHIPPING") ??
        billingAddr;

      const invoice = await tx.salesInvoice.create({
        data: {
          companyId,
          branchId: order.branchId,
          customerId: order.customerId,
          salesOrderId: order.id,
          invoiceNumber,
          invoiceNumberNormalized,
          idempotencyKey: data.idempotencyKey,
          status: "ISSUED",
          issueDate,
          dueDate,
          currency: order.currency,
          customerNameSnapshot: order.customer.name,
          customerEmailSnapshot: order.customer.email,
          customerPhoneSnapshot: order.customer.phone,
          customerTaxIdSnapshot: order.customer.taxId,
          billingAddressSnapshot:
            order.billingAddressSnapshot ?? formatAddressBlock(billingAddr),
          shippingAddressSnapshot:
            order.shippingAddressSnapshot ?? formatAddressBlock(shippingAddr),
          companyNameSnapshot: company.name,
          companyLegalNameSnapshot: company.legalName,
          companyTaxIdSnapshot: company.taxId,
          companyAddressSnapshot: formatAddressBlock(company),
          discountType: order.discountType,
          discountValue: order.discountValue,
          subtotal: order.subtotal,
          lineDiscountTotal: order.lineDiscountTotal,
          documentDiscountAmount: order.documentDiscountAmount,
          discountTotal: order.discountTotal,
          taxTotal: order.taxTotal,
          totalAmount: order.totalAmount,
          paidAmount: ZERO_DEC,
          balanceDue: order.totalAmount,
          notes: data.notes ?? order.notes,
          terms: data.terms ?? order.terms,
          createdById: actorUserId,
        },
        select: { id: true },
      });

      const movements = await applyDocumentStockMovementsInTx(tx, {
        companyId,
        actorUserId,
        membership,
        warehouseId: order.branchId,
        direction: "OUTBOUND",
        movementType: "SALE_OUT",
        referenceNumber: invoiceNumber,
        reason: `Sales invoice ${invoiceNumber} from order ${order.orderNumber}`,
        occurredAt: issueDate,
        notes: data.notes ?? order.notes,
        salesInvoiceId: invoice.id,
        lines: order.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
      });

      await tx.salesInvoiceItem.createMany({
        data: order.items.map((item, idx) => ({
          companyId,
          invoiceId: invoice.id,
          lineNumber: item.lineNumber,
          productId: item.productId,
          productSku: item.productSku,
          productName: item.productName,
          unitCode: item.unitCode,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          unitCostAtSale: movements[idx]?.unitCost ?? null,
          grossAmount: item.grossAmount,
          discountType: item.discountType,
          discountValue: item.discountValue,
          discountAmount: item.discountAmount,
          taxRate: item.taxRate,
          taxAmount: item.taxAmount,
          lineTotal: item.lineTotal,
        })),
      });

      await tx.salesOrder.update({
        where: { id_companyId: { id: order.id, companyId } },
        data: {
          status: "INVOICED",
          invoicedAt: issueDate,
          updatedById: actorUserId,
        },
      });

      await tx.customerTransaction.create({
        data: {
          companyId,
          customerId: order.customerId,
          branchId: order.branchId,
          salesInvoiceId: invoice.id,
          reference: invoiceNumber,
          type: "INVOICE",
          status: dueDate && dueDate.getTime() < Date.now() ? "OVERDUE" : "PENDING",
          transactionDate: issueDate,
          dueDate,
          amount: order.totalAmount,
          currency: order.currency,
          notes: `Invoice ${invoiceNumber} (Order ${order.orderNumber})`,
        },
      });

      const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
      const arAccount = setup.requireBySystemCode("ACCOUNTS_RECEIVABLE");
      const salesRevenueAccount = setup.requireBySystemCode("SALES_REVENUE");
      const netRevenue = roundMoney(order.totalAmount.minus(order.taxTotal));
      const cogsTotal = roundMoney(
        movements
          .filter((m) => m.trackInventory)
          .reduce((acc, m) => acc.plus(m.inventoryValueDelta.negated()), ZERO_DEC)
      );

      await postSystemJournalEntryInTx(tx, {
        companyId,
        branchId: order.branchId,
        entryDate: issueDate,
        sourceType: "SALES_INVOICE",
        sourceId: invoice.id,
        reference: invoiceNumber,
        description: `Sales invoice ${invoiceNumber} (${order.customer.name})`,
        currency: order.currency,
        postedById: actorUserId,
        createdById: actorUserId,
        lines: [
          {
            accountId: arAccount.id,
            branchId: order.branchId,
            customerId: order.customerId,
            debit: order.totalAmount,
            description: `Receivable for invoice ${invoiceNumber}`,
          },
          ...(netRevenue.gt(0)
            ? [
                {
                  accountId: salesRevenueAccount.id,
                  branchId: order.branchId,
                  customerId: order.customerId,
                  credit: netRevenue,
                  description: `Sales revenue for invoice ${invoiceNumber}`,
                },
              ]
            : []),
          ...(order.taxTotal.gt(0)
            ? [
                {
                  accountId: setup.requireBySystemCode("SALES_TAX_PAYABLE").id,
                  branchId: order.branchId,
                  credit: order.taxTotal,
                  description: `Output tax collected on ${invoiceNumber}`,
                },
              ]
            : []),
          ...(cogsTotal.gt(0)
            ? [
                {
                  accountId: setup.requireBySystemCode("COGS").id,
                  branchId: order.branchId,
                  customerId: order.customerId,
                  debit: cogsTotal,
                  description: `Cost of goods sold for ${invoiceNumber}`,
                },
                {
                  accountId: setup.requireBySystemCode("INVENTORY_ASSET").id,
                  branchId: order.branchId,
                  credit: cogsTotal,
                  description: `Inventory reduction for ${invoiceNumber}`,
                },
              ]
            : []),
        ],
      });

      await Promise.all([
        tx.auditLog.create({
          data: {
            companyId,
            actorUserId,
            action: "SALES_ORDER_INVOICED",
            targetType: "SalesOrder",
            targetId: order.id,
            metadata: {
              orderNumber: order.orderNumber,
              invoiceId: invoice.id,
              invoiceNumber,
            },
          },
        }),
        tx.auditLog.create({
          data: {
            companyId,
            actorUserId,
            action: "SALES_INVOICE_ISSUED",
            targetType: "SalesInvoice",
            targetId: invoice.id,
            metadata: {
              invoiceNumber,
              salesOrderId: order.id,
              orderNumber: order.orderNumber,
              totalAmount: toMoneyNumber(order.totalAmount),
            },
          },
        }),
      ]);

      return invoice.id;
    });

    return getSalesInvoiceById(actorUserId, companyId, invoiceId, prisma);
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
      mapSalesUniqueError(error);
    }
    throw error;
  }
}

export async function createDirectSalesInvoice(
  actorUserId: string,
  companyId: string,
  input: DirectSalesInvoiceInput,
  prismaClient?: PrismaClient
): Promise<SalesInvoiceDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    directSalesInvoiceInputSchema,
    input,
    "Invalid direct sales invoice payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const invoiceNumber = data.invoiceNumber ?? generateDocumentNumber("INV");
  const invoiceNumberNormalized = normalizeDocumentNumber(invoiceNumber);
  const issueDate = data.issueDate ? new Date(data.issueDate) : new Date();
  const dueDate = data.dueDate ? new Date(data.dueDate) : null;

  try {
    const invoiceId = await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existingIdem = await tx.salesInvoice.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_NUMBER",
            "This invoice submission has already been processed.",
            409
          );
        }
      }

      const duplicateNum = await tx.salesInvoice.findUnique({
        where: {
          companyId_invoiceNumberNormalized: { companyId, invoiceNumberNormalized },
        },
        select: { id: true },
      });
      if (duplicateNum) {
        throw new CommercialServiceError(
          "DUPLICATE_NUMBER",
          `Invoice number "${invoiceNumber}" already exists in this company.`,
          409,
          { invoiceNumber: [`Invoice "${invoiceNumber}" is already in use.`] }
        );
      }

      const resolved = await resolveSalesDocumentLinesInTx(
        tx,
        companyId,
        data.customerId,
        data.branchId,
        membership,
        data.items,
        { discountType: data.discountType, discountValue: data.discountValue },
        { requireWarehouse: true }
      );

      const invoice = await tx.salesInvoice.create({
        data: {
          companyId,
          branchId: resolved.branch.id,
          customerId: resolved.customer.id,
          invoiceNumber,
          invoiceNumberNormalized,
          idempotencyKey: data.idempotencyKey,
          status: "ISSUED",
          issueDate,
          dueDate,
          currency: resolved.company?.currency ?? "USD",
          customerNameSnapshot: resolved.customer.name,
          customerEmailSnapshot: resolved.customer.email,
          customerPhoneSnapshot: resolved.customer.phone,
          customerTaxIdSnapshot: resolved.customer.taxId,
          billingAddressSnapshot: resolved.billingAddressSnapshot,
          shippingAddressSnapshot: resolved.shippingAddressSnapshot,
          companyNameSnapshot: resolved.company?.name ?? "",
          companyLegalNameSnapshot: resolved.company?.legalName ?? null,
          companyTaxIdSnapshot: resolved.company?.taxId ?? null,
          companyAddressSnapshot: resolved.companyAddressSnapshot,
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
          terms: data.terms,
          createdById: actorUserId,
        },
        select: { id: true },
      });

      const movements = await applyDocumentStockMovementsInTx(tx, {
        companyId,
        actorUserId,
        membership,
        warehouseId: resolved.branch.id,
        direction: "OUTBOUND",
        movementType: "SALE_OUT",
        referenceNumber: invoiceNumber,
        reason: `Direct sales invoice ${invoiceNumber}`,
        occurredAt: issueDate,
        notes: data.notes,
        salesInvoiceId: invoice.id,
        lines: resolved.resolvedItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
      });

      await tx.salesInvoiceItem.createMany({
        data: resolved.resolvedItems.map((item, idx) => ({
          companyId,
          invoiceId: invoice.id,
          ...item,
          unitCostAtSale: movements[idx]?.unitCost ?? null,
        })),
      });

      await tx.customerTransaction.create({
        data: {
          companyId,
          customerId: resolved.customer.id,
          branchId: resolved.branch.id,
          salesInvoiceId: invoice.id,
          reference: invoiceNumber,
          type: "INVOICE",
          status: dueDate && dueDate.getTime() < Date.now() ? "OVERDUE" : "PENDING",
          transactionDate: issueDate,
          dueDate,
          amount: resolved.totals.totalAmount,
          currency: resolved.company?.currency ?? "USD",
          notes: `Direct invoice ${invoiceNumber}`,
        },
      });

      const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
      const arAccount = setup.requireBySystemCode("ACCOUNTS_RECEIVABLE");
      const salesRevenueAccount = setup.requireBySystemCode("SALES_REVENUE");
      const netRevenue = roundMoney(
        resolved.totals.totalAmount.minus(resolved.totals.taxTotal)
      );
      const cogsTotal = roundMoney(
        movements
          .filter((m) => m.trackInventory)
          .reduce((acc, m) => acc.plus(m.inventoryValueDelta.negated()), ZERO_DEC)
      );

      await postSystemJournalEntryInTx(tx, {
        companyId,
        branchId: resolved.branch.id,
        entryDate: issueDate,
        sourceType: "SALES_INVOICE",
        sourceId: invoice.id,
        reference: invoiceNumber,
        description: `Direct sales invoice ${invoiceNumber} (${resolved.customer.name})`,
        currency: resolved.company?.currency ?? "USD",
        postedById: actorUserId,
        createdById: actorUserId,
        lines: [
          {
            accountId: arAccount.id,
            branchId: resolved.branch.id,
            customerId: resolved.customer.id,
            debit: resolved.totals.totalAmount,
            description: `Receivable for invoice ${invoiceNumber}`,
          },
          ...(netRevenue.gt(0)
            ? [
                {
                  accountId: salesRevenueAccount.id,
                  branchId: resolved.branch.id,
                  customerId: resolved.customer.id,
                  credit: netRevenue,
                  description: `Sales revenue for invoice ${invoiceNumber}`,
                },
              ]
            : []),
          ...(resolved.totals.taxTotal.gt(0)
            ? [
                {
                  accountId: setup.requireBySystemCode("SALES_TAX_PAYABLE").id,
                  branchId: resolved.branch.id,
                  credit: resolved.totals.taxTotal,
                  description: `Output tax collected on ${invoiceNumber}`,
                },
              ]
            : []),
          ...(cogsTotal.gt(0)
            ? [
                {
                  accountId: setup.requireBySystemCode("COGS").id,
                  branchId: resolved.branch.id,
                  customerId: resolved.customer.id,
                  debit: cogsTotal,
                  description: `Cost of goods sold for ${invoiceNumber}`,
                },
                {
                  accountId: setup.requireBySystemCode("INVENTORY_ASSET").id,
                  branchId: resolved.branch.id,
                  credit: cogsTotal,
                  description: `Inventory reduction for ${invoiceNumber}`,
                },
              ]
            : []),
        ],
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SALES_INVOICE_ISSUED",
          targetType: "SalesInvoice",
          targetId: invoice.id,
          metadata: {
            invoiceNumber,
            direct: true,
            totalAmount: toMoneyNumber(resolved.totals.totalAmount),
          },
        },
      });

      return invoice.id;
    });

    return getSalesInvoiceById(actorUserId, companyId, invoiceId, prisma);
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
      mapSalesUniqueError(error);
    }
    throw error;
  }
}

export async function listSalesInvoices(
  actorUserId: string,
  companyId: string,
  rawQuery: SalesInvoiceQueryInput = {},
  prismaClient?: PrismaClient
): Promise<{
  items: SalesInvoiceRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    openCount: number;
    overdueCount: number;
    paidCount: number;
    totalInvoiced: number;
    totalCollected: number;
    totalOutstanding: number;
  };
}> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseCommercialInput(
    salesInvoiceQuerySchema,
    rawQuery,
    "Invalid invoice query filters."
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
        totalInvoiced: 0,
        totalCollected: 0,
        totalOutstanding: 0,
      },
    };
  }

  const now = new Date();
  const baseScope: Prisma.SalesInvoiceWhereInput = {
    companyId,
    ...(branchScope ? { branchId: { in: branchScope } } : {}),
  };
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);

  let statusFilter: Prisma.SalesInvoiceWhereInput = {};
  if (query.status === "OPEN") {
    statusFilter = { status: { in: ["ISSUED", "PARTIAL"] } };
  } else if (query.status === "OVERDUE") {
    statusFilter = {
      status: { in: ["ISSUED", "PARTIAL"] },
      dueDate: { lt: now },
      balanceDue: { gt: 0 },
    };
  } else if (query.status !== "ALL") {
    statusFilter = { status: query.status };
  }

  const where: Prisma.SalesInvoiceWhereInput = {
    ...baseScope,
    ...statusFilter,
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(dateFilter ? { issueDate: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { invoiceNumber: { contains: query.search, mode: "insensitive" } },
            { customerNameSnapshot: { contains: query.search, mode: "insensitive" } },
            { customer: { code: { contains: query.search, mode: "insensitive" } } },
            {
              salesOrder: {
                orderNumber: { contains: query.search, mode: "insensitive" },
              },
            },
          ],
        }
      : {}),
  };

  const [total, openCount, overdueCount, paidCount, activeAgg] = await Promise.all([
    prisma.salesInvoice.count({ where }),
    prisma.salesInvoice.count({
      where: { ...baseScope, status: { in: ["ISSUED", "PARTIAL"] } },
    }),
    prisma.salesInvoice.count({
      where: {
        ...baseScope,
        status: { in: ["ISSUED", "PARTIAL"] },
        dueDate: { lt: now },
        balanceDue: { gt: 0 },
      },
    }),
    prisma.salesInvoice.count({ where: { ...baseScope, status: "PAID" } }),
    prisma.salesInvoice.aggregate({
      where: { ...baseScope, status: { not: "VOID" } },
      _count: { _all: true },
      _sum: { totalAmount: true, paidAmount: true, balanceDue: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.SalesInvoiceOrderByWithRelationInput
  > = {
    issueDate: (dir) => ({ issueDate: dir }),
    dueDate: (dir) => ({ dueDate: dir }),
    invoiceNumber: (dir) => ({ invoiceNumber: dir }),
    totalAmount: (dir) => ({ totalAmount: dir }),
    balanceDue: (dir) => ({ balanceDue: dir }),
    status: (dir) => ({ status: dir }),
  };

  const rows =
    total > 0
      ? await prisma.salesInvoice.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "asc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            customer: { select: { id: true, name: true, code: true } },
            branch: { select: { id: true, code: true, name: true } },
            salesOrder: { select: { id: true, orderNumber: true } },
            _count: { select: { items: true, payments: true } },
          },
        })
      : [];

  return {
    items: rows.map((row) => ({
      id: row.id,
      invoiceNumber: row.invoiceNumber,
      status: row.status,
      isOverdue: isInvoiceOverdue(row.status, row.dueDate, row.balanceDue),
      issueDate: row.issueDate.toISOString(),
      dueDate: row.dueDate ? row.dueDate.toISOString() : null,
      customerId: row.customerId,
      customerName: row.customerNameSnapshot,
      customerCode: row.customer.code,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      salesOrderId: row.salesOrder?.id ?? null,
      salesOrderNumber: row.salesOrder?.orderNumber ?? null,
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
      totalInvoiced: toMoneyNumber(activeAgg._sum.totalAmount),
      totalCollected: toMoneyNumber(activeAgg._sum.paidAmount),
      totalOutstanding: toMoneyNumber(activeAgg._sum.balanceDue),
    },
  };
}

export async function getSalesInvoiceById(
  actorUserId: string,
  companyId: string,
  invoiceId: string,
  prismaClient?: PrismaClient
): Promise<SalesInvoiceDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const record = await prisma.salesInvoice.findFirst({
    where: { id: invoiceId, companyId },
    include: {
      customer: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, code: true, name: true } },
      salesOrder: { select: { id: true, orderNumber: true } },
      createdBy: { select: { name: true, email: true } },
      items: { orderBy: { lineNumber: "asc" } },
      payments: {
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        include: {
          branch: { select: { name: true } },
          recordedBy: { select: { name: true, email: true } },
        },
      },
      stockMovements: {
        orderBy: { occurredAt: "desc" },
        include: {
          product: { select: { sku: true, name: true } },
          warehouse: { select: { code: true } },
        },
      },
    },
  });

  if (!record) {
    throw new CommercialServiceError("NOT_FOUND", "Sales invoice was not found.", 404);
  }
  assertRecordBranchAccess(membership, record.branchId);

  const auditLogs = await prisma.auditLog.findMany({
    where: { companyId, targetType: "SalesInvoice", targetId: invoiceId },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { actor: { select: { name: true, email: true } } },
  });

  return {
    id: record.id,
    invoiceNumber: record.invoiceNumber,
    status: record.status,
    isOverdue: isInvoiceOverdue(record.status, record.dueDate, record.balanceDue),
    issueDate: record.issueDate.toISOString(),
    dueDate: record.dueDate ? record.dueDate.toISOString() : null,
    customerId: record.customerId,
    customerName: record.customerNameSnapshot,
    customerCode: record.customer.code,
    branchId: record.branchId,
    branchCode: record.branch.code,
    branchName: record.branch.name,
    salesOrderId: record.salesOrder?.id ?? null,
    salesOrderNumber: record.salesOrder?.orderNumber ?? null,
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
    customerNameSnapshot: record.customerNameSnapshot,
    customerEmailSnapshot: record.customerEmailSnapshot,
    customerPhoneSnapshot: record.customerPhoneSnapshot,
    customerTaxIdSnapshot: record.customerTaxIdSnapshot,
    billingAddressSnapshot: record.billingAddressSnapshot,
    shippingAddressSnapshot: record.shippingAddressSnapshot,
    companyNameSnapshot: record.companyNameSnapshot,
    companyLegalNameSnapshot: record.companyLegalNameSnapshot,
    companyTaxIdSnapshot: record.companyTaxIdSnapshot,
    companyAddressSnapshot: record.companyAddressSnapshot,
    notes: record.notes,
    terms: record.terms,
    voidedAt: record.voidedAt ? record.voidedAt.toISOString() : null,
    voidReason: record.voidReason,
    createdByName: record.createdBy?.name ?? record.createdBy?.email ?? null,
    createdAt: record.createdAt.toISOString(),
    items: record.items.map((item) => ({
      id: item.id,
      lineNumber: item.lineNumber,
      productId: item.productId,
      productSku: item.productSku,
      productName: item.productName,
      unitCode: item.unitCode,
      description: item.description,
      quantity: toQtyNumber(item.quantity),
      unitPrice: toQtyNumber(item.unitPrice),
      unitCostAtSale: item.unitCostAtSale ? toQtyNumber(item.unitCostAtSale) : null,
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
      salesInvoiceId: record.id,
      invoiceNumber: record.invoiceNumber,
      customerId: record.customerId,
      customerName: record.customerNameSnapshot,
      branchId: payment.branchId,
      branchName: payment.branch.name,
      recordedByName: payment.recordedBy?.name ?? payment.recordedBy?.email ?? null,
      createdAt: payment.createdAt.toISOString(),
    })),
    stockMovements: record.stockMovements.map((mov) => ({
      id: mov.id,
      sku: mov.product.sku,
      productName: mov.product.name,
      warehouseCode: mov.warehouse.code,
      quantityDelta: toQtyNumber(mov.quantityDelta),
      unitCost: toQtyNumber(mov.unitCost),
      totalCost: toMoneyNumber(mov.totalCost),
      occurredAt: mov.occurredAt.toISOString(),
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

/**
 * Records a customer payment against an invoice inside an atomic PostgreSQL transaction.
 * Uses `SELECT ... FOR UPDATE` on the invoice row so concurrent payment requests cannot
 * exceed the outstanding balance or produce duplicate payments.
 */
export async function recordCustomerPayment(
  actorUserId: string,
  companyId: string,
  invoiceId: string,
  input: CustomerPaymentInput,
  prismaClient?: PrismaClient
): Promise<SalesInvoiceDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:approve"
  );
  const data = parseCommercialInput(
    customerPaymentInputSchema,
    input,
    "Invalid customer payment payload."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const paymentNumber = data.paymentNumber ?? generateDocumentNumber("PAY");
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
        const existingIdem = await tx.customerPayment.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: data.idempotencyKey },
          },
          select: { id: true },
        });
        if (existingIdem) {
          throw new CommercialServiceError(
            "DUPLICATE_PAYMENT",
            "This payment has already been processed.",
            409
          );
        }
      }

      if (referenceNumberNormalized) {
        const existingRef = await tx.customerPayment.findUnique({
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
          status: SalesInvoiceStatusValue;
          invoiceNumber: string;
          customerId: string;
          branchId: string;
          currency: string;
          totalAmount: Prisma.Decimal | string;
          paidAmount: Prisma.Decimal | string;
          balanceDue: Prisma.Decimal | string;
        }>
      >`
        SELECT "id", "status", "invoiceNumber", "customerId", "branchId", "currency", "totalAmount", "paidAmount", "balanceDue"
        FROM "sales_invoices"
        WHERE "id" = ${invoiceId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;

      const invoice = locked[0];
      if (!invoice) {
        throw new CommercialServiceError(
          "NOT_FOUND",
          "Sales invoice was not found.",
          404
        );
      }
      assertRecordBranchAccess(membership, invoice.branchId);

      if (invoice.status === "VOID") {
        throw new CommercialServiceError(
          "INVOICE_VOIDED",
          `Invoice ${invoice.invoiceNumber} is voided and cannot accept payments.`,
          409
        );
      }
      if (invoice.status === "PAID") {
        throw new CommercialServiceError(
          "PAYMENT_EXCEEDS_BALANCE",
          `Invoice ${invoice.invoiceNumber} is already paid in full.`,
          409,
          { amount: ["Invoice balance due is already 0.00."] }
        );
      }

      const existingSumAgg = await tx.customerPayment.aggregate({
        where: { companyId, salesInvoiceId: invoice.id, voidedAt: null },
        _sum: { amount: true },
      });
      const currentPaid = roundMoney(toDec(existingSumAgg._sum.amount));
      const totalAmount = roundMoney(toDec(invoice.totalAmount));
      const remainingBalance = totalAmount.minus(currentPaid);

      if (amountDec.gt(remainingBalance)) {
        throw new CommercialServiceError(
          "PAYMENT_EXCEEDS_BALANCE",
          `Payment of ${amountDec.toFixed(2)} exceeds remaining balance of ${remainingBalance.toFixed(2)} on ${invoice.invoiceNumber}.`,
          409,
          {
            amount: [
              `Maximum payable amount is ${remainingBalance.toFixed(2)} ${invoice.currency}.`,
            ],
          }
        );
      }

      const nextPaid = currentPaid.plus(amountDec);
      const nextBalance = totalAmount.minus(nextPaid);
      const nextStatus: SalesInvoiceStatusValue = nextBalance.eq(0) ? "PAID" : "PARTIAL";

      const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
      const arAccount = setup.requireBySystemCode("ACCOUNTS_RECEIVABLE");
      const financialAccount = await resolveFinancialAccountInTx(tx, companyId, {
        financialAccountId: data.financialAccountId ?? null,
        paymentMethod: data.paymentMethod,
        currency: invoice.currency,
        actorUserId,
      });

      const payment = await tx.customerPayment.create({
        data: {
          companyId,
          customerId: invoice.customerId,
          salesInvoiceId: invoice.id,
          branchId: invoice.branchId,
          financialAccountId: financialAccount.id,
          paymentNumber,
          paymentNumberNormalized,
          referenceNumber,
          referenceNumberNormalized,
          idempotencyKey: data.idempotencyKey,
          paymentDate,
          paymentMethod: data.paymentMethod,
          amount: amountDec,
          currency: invoice.currency,
          notes: data.notes,
          recordedById: actorUserId,
        },
        select: { id: true },
      });

      await tx.salesInvoice.update({
        where: { id_companyId: { id: invoice.id, companyId } },
        data: {
          paidAmount: nextPaid,
          balanceDue: nextBalance,
          status: nextStatus,
        },
      });

      await tx.customerTransaction.updateMany({
        where: {
          companyId,
          salesInvoiceId: invoice.id,
          type: "INVOICE",
        },
        data: {
          status: nextStatus === "PAID" ? "PAID" : "PARTIAL",
        },
      });

      await tx.customerTransaction.create({
        data: {
          companyId,
          customerId: invoice.customerId,
          branchId: invoice.branchId,
          salesInvoiceId: invoice.id,
          customerPaymentId: payment.id,
          reference: paymentNumber,
          type: "PAYMENT",
          status: "PAID",
          transactionDate: paymentDate,
          amount: amountDec,
          currency: invoice.currency,
          notes: `Payment (${data.paymentMethod}) for ${invoice.invoiceNumber}`,
        },
      });

      await postSystemJournalEntryInTx(tx, {
        companyId,
        branchId: invoice.branchId,
        entryDate: paymentDate,
        sourceType: "CUSTOMER_PAYMENT",
        sourceId: payment.id,
        reference: paymentNumber,
        description: `Customer payment ${paymentNumber} for invoice ${invoice.invoiceNumber}`,
        currency: invoice.currency,
        postedById: actorUserId,
        createdById: actorUserId,
        lines: [
          {
            accountId: financialAccount.ledgerAccountId,
            branchId: invoice.branchId,
            customerId: invoice.customerId,
            debit: amountDec,
            description: `Receipt into ${financialAccount.name} (${paymentNumber})`,
          },
          {
            accountId: arAccount.id,
            branchId: invoice.branchId,
            customerId: invoice.customerId,
            credit: amountDec,
            description: `Receivable settlement for ${invoice.invoiceNumber}`,
          },
        ],
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "CUSTOMER_PAYMENT_RECORDED",
          targetType: "SalesInvoice",
          targetId: invoice.id,
          metadata: {
            paymentId: payment.id,
            paymentNumber,
            paymentMethod: data.paymentMethod,
            financialAccountName: financialAccount.name,
            amount: toMoneyNumber(amountDec),
            balanceRemaining: toMoneyNumber(nextBalance),
            invoiceStatus: nextStatus,
          },
        },
      });
    });

    return getSalesInvoiceById(actorUserId, companyId, invoiceId, prisma);
  } catch (error) {
    if (
      error instanceof CommercialServiceError ||
      error instanceof TenantAuthorizationError ||
      error instanceof AccountingServiceError
    ) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      mapSalesUniqueError(error);
    }
    throw error;
  }
}

export async function voidSalesInvoice(
  actorUserId: string,
  companyId: string,
  invoiceId: string,
  input: VoidDocumentInput,
  prismaClient?: PrismaClient
): Promise<SalesInvoiceDetailDTO> {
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
        status: SalesInvoiceStatusValue;
        invoiceNumber: string;
        branchId: string;
        salesOrderId: string | null;
        paidAmount: Prisma.Decimal | string;
      }>
    >`
      SELECT "id", "status", "invoiceNumber", "branchId", "salesOrderId", "paidAmount"
      FROM "sales_invoices"
      WHERE "id" = ${invoiceId} AND "companyId" = ${companyId}
      FOR UPDATE
    `;
    const invoice = locked[0];
    if (!invoice) {
      throw new CommercialServiceError("NOT_FOUND", "Sales invoice was not found.", 404);
    }
    assertRecordBranchAccess(membership, invoice.branchId);

    if (invoice.status === "VOID") {
      throw new CommercialServiceError(
        "INVOICE_VOIDED",
        `Invoice ${invoice.invoiceNumber} has already been voided.`,
        409
      );
    }
    if (toDec(invoice.paidAmount).gt(0)) {
      throw new CommercialServiceError(
        "HAS_PAYMENTS",
        `Invoice ${invoice.invoiceNumber} has recorded payments and cannot be voided.`,
        409
      );
    }

    const items = await tx.salesInvoiceItem.findMany({
      where: { companyId, invoiceId: invoice.id },
      orderBy: { lineNumber: "asc" },
    });

    const returnMovements = await applyDocumentStockMovementsInTx(tx, {
      companyId,
      actorUserId,
      membership,
      warehouseId: invoice.branchId,
      direction: "INBOUND",
      movementType: "RETURN_IN",
      referenceNumber: `VOID-${invoice.invoiceNumber}`,
      reason: `Voided invoice ${invoice.invoiceNumber}: ${data.reason}`,
      salesInvoiceId: invoice.id,
      lines: items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        unitCost: item.unitCostAtSale,
      })),
    });

    const origJe = await tx.journalEntry.findFirst({
      where: {
        companyId,
        sourceType: "SALES_INVOICE",
        sourceId: invoice.id,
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
        sourceType: "SALES_INVOICE_VOID",
        sourceId: invoice.id,
        branchId: invoice.branchId,
        actorUserId,
      });

      const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
      const invAccountId = setup.requireBySystemCode("INVENTORY_ASSET").id;
      const varianceAccountId = setup.requireBySystemCode("PURCHASE_VARIANCE").id;
      const origCogsCreditOnInv = roundMoney(
        origJe.lines
          .filter((l) => l.accountId === invAccountId)
          .reduce((acc, l) => acc.plus(toDec(l.credit)), ZERO_DEC)
      );
      const returnStockIncrease = roundMoney(
        returnMovements
          .filter((m) => m.trackInventory)
          .reduce((acc, m) => acc.plus(m.inventoryValueDelta), ZERO_DEC)
      );
      const stockDiff = roundMoney(returnStockIncrease.minus(origCogsCreditOnInv));
      if (!stockDiff.eq(0)) {
        await postSystemJournalEntryInTx(tx, {
          companyId,
          branchId: invoice.branchId,
          entryDate: reversalEntry.entryDate,
          sourceType: "STOCK_ADJUSTMENT",
          sourceId: `VOID-INV-${invoice.id}`,
          reference: `VOID-${invoice.invoiceNumber}`,
          description: `Inventory valuation reconciliation on voided invoice ${invoice.invoiceNumber}`,
          currency: reversalEntry.currency,
          postedById: actorUserId,
          createdById: actorUserId,
          lines: stockDiff.gt(0)
            ? [
                {
                  accountId: invAccountId,
                  branchId: invoice.branchId,
                  debit: stockDiff,
                  description: `Inventory return rounding adjustment (${invoice.invoiceNumber})`,
                },
                {
                  accountId: varianceAccountId,
                  branchId: invoice.branchId,
                  credit: stockDiff,
                  description: `Return valuation variance (${invoice.invoiceNumber})`,
                },
              ]
            : [
                {
                  accountId: varianceAccountId,
                  branchId: invoice.branchId,
                  debit: stockDiff.abs(),
                  description: `Return valuation variance (${invoice.invoiceNumber})`,
                },
                {
                  accountId: invAccountId,
                  branchId: invoice.branchId,
                  credit: stockDiff.abs(),
                  description: `Inventory return rounding adjustment (${invoice.invoiceNumber})`,
                },
              ],
        });
      }
    }

    await tx.salesInvoice.update({
      where: { id_companyId: { id: invoice.id, companyId } },
      data: {
        status: "VOID",
        voidedAt: new Date(),
        voidReason: data.reason,
        voidedById: actorUserId,
      },
    });

    if (invoice.salesOrderId) {
      await tx.salesOrder.update({
        where: { id_companyId: { id: invoice.salesOrderId, companyId } },
        data: {
          status: "APPROVED",
          invoicedAt: null,
          updatedById: actorUserId,
        },
      });
    }

    await tx.customerTransaction.updateMany({
      where: { companyId, salesInvoiceId: invoice.id, type: "INVOICE" },
      data: { status: "VOID" },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "SALES_INVOICE_VOIDED",
        targetType: "SalesInvoice",
        targetId: invoice.id,
        metadata: {
          invoiceNumber: invoice.invoiceNumber,
          reason: data.reason,
        },
      },
    });
  });

  return getSalesInvoiceById(actorUserId, companyId, invoiceId, prisma);
}

export async function listCustomerPayments(
  actorUserId: string,
  companyId: string,
  rawQuery: CustomerPaymentQueryInput = {},
  prismaClient?: PrismaClient
): Promise<{
  items: CustomerPaymentRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalPayments: number;
    totalCollected: number;
  };
}> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:read"
  );
  const query = parseCommercialInput(
    customerPaymentQuerySchema,
    rawQuery,
    "Invalid customer payment query filters."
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
      summary: { totalPayments: 0, totalCollected: 0 },
    };
  }

  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);
  const where: Prisma.CustomerPaymentWhereInput = {
    companyId,
    ...(branchScope ? { branchId: { in: branchScope } } : {}),
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.salesInvoiceId ? { salesInvoiceId: query.salesInvoiceId } : {}),
    ...(query.paymentMethod !== "ALL" ? { paymentMethod: query.paymentMethod } : {}),
    ...(dateFilter ? { paymentDate: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { paymentNumber: { contains: query.search, mode: "insensitive" } },
            { referenceNumber: { contains: query.search, mode: "insensitive" } },
            {
              salesInvoice: {
                invoiceNumber: { contains: query.search, mode: "insensitive" },
              },
            },
            { customer: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, agg] = await Promise.all([
    prisma.customerPayment.count({ where }),
    prisma.customerPayment.aggregate({
      where: { ...where, voidedAt: null },
      _sum: { amount: true },
      _count: { _all: true },
    }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const sortMap: Record<
    typeof query.sortBy,
    (dir: "asc" | "desc") => Prisma.CustomerPaymentOrderByWithRelationInput
  > = {
    paymentDate: (dir) => ({ paymentDate: dir }),
    paymentNumber: (dir) => ({ paymentNumber: dir }),
    amount: (dir) => ({ amount: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  const rows =
    total > 0
      ? await prisma.customerPayment.findMany({
          where,
          orderBy: [sortMap[query.sortBy](query.sortDir), { id: "asc" }],
          skip: pagination.skip,
          take: pagination.take,
          include: {
            salesInvoice: { select: { invoiceNumber: true } },
            customer: { select: { name: true } },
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
      salesInvoiceId: row.salesInvoiceId,
      invoiceNumber: row.salesInvoice.invoiceNumber,
      customerId: row.customerId,
      customerName: row.customer.name,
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
      totalCollected: toMoneyNumber(agg._sum.amount),
    },
  };
}

export async function reverseCustomerPayment(
  actorUserId: string,
  companyId: string,
  paymentId: string,
  input: VoidDocumentInput,
  prismaClient?: PrismaClient
): Promise<SalesInvoiceDetailDTO> {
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

  const invoiceId = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        salesInvoiceId: string;
        customerId: string;
        branchId: string;
        paymentNumber: string;
        voidedAt: Date | null;
      }>
    >`
      SELECT "id", "salesInvoiceId", "customerId", "branchId", "paymentNumber", "voidedAt"
      FROM "customer_payments"
      WHERE "id" = ${paymentId} AND "companyId" = ${companyId}
      FOR UPDATE
    `;
    const payment = locked[0];
    if (!payment) {
      throw new CommercialServiceError(
        "NOT_FOUND",
        "Customer payment was not found.",
        404
      );
    }
    assertRecordBranchAccess(membership, payment.branchId);
    if (payment.voidedAt) {
      throw new AccountingServiceError(
        "DOCUMENT_VOIDED",
        `Customer payment ${payment.paymentNumber} has already been reversed.`,
        409
      );
    }

    await tx.$queryRaw`
      SELECT "id" FROM "sales_invoices" WHERE "id" = ${payment.salesInvoiceId} AND "companyId" = ${companyId} FOR UPDATE
    `;

    const origJe = await tx.journalEntry.findFirst({
      where: {
        companyId,
        sourceType: "CUSTOMER_PAYMENT",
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
        sourceType: "CUSTOMER_PAYMENT_REVERSAL",
        sourceId: payment.id,
        branchId: payment.branchId,
        actorUserId,
      });
    }

    const now = new Date();
    await tx.customerPayment.update({
      where: { id_companyId: { id: payment.id, companyId } },
      data: {
        voidedAt: now,
        voidReason: data.reason,
        voidedById: actorUserId,
      },
    });

    const invoice = await tx.salesInvoice.findFirst({
      where: { id: payment.salesInvoiceId, companyId },
      select: {
        id: true,
        invoiceNumber: true,
        totalAmount: true,
        status: true,
        dueDate: true,
      },
    });
    if (invoice && invoice.status !== "VOID") {
      const activeSum = await tx.customerPayment.aggregate({
        where: { companyId, salesInvoiceId: invoice.id, voidedAt: null },
        _sum: { amount: true },
      });
      const paid = roundMoney(toDec(activeSum._sum.amount));
      const total = roundMoney(toDec(invoice.totalAmount));
      const balance = roundMoney(total.minus(paid));
      const nextStatus: SalesInvoiceStatusValue = balance.lte(0)
        ? "PAID"
        : paid.gt(0)
          ? "PARTIAL"
          : "ISSUED";

      await tx.salesInvoice.update({
        where: { id_companyId: { id: invoice.id, companyId } },
        data: {
          paidAmount: paid,
          balanceDue: balance.lt(0) ? ZERO_DEC : balance,
          status: nextStatus,
        },
      });

      await tx.customerTransaction.updateMany({
        where: { companyId, customerPaymentId: payment.id },
        data: { status: "VOID" },
      });
      await tx.customerTransaction.updateMany({
        where: { companyId, salesInvoiceId: invoice.id, type: "INVOICE" },
        data: {
          status:
            nextStatus === "PAID"
              ? "PAID"
              : nextStatus === "PARTIAL"
                ? "PARTIAL"
                : invoice.dueDate && invoice.dueDate.getTime() < Date.now()
                  ? "OVERDUE"
                  : "PENDING",
        },
      });
    }

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "CUSTOMER_PAYMENT_REVERSED",
        targetType: "SalesInvoice",
        targetId: payment.salesInvoiceId,
        metadata: {
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          reason: data.reason,
        },
      },
    });

    return payment.salesInvoiceId;
  });

  return getSalesInvoiceById(actorUserId, companyId, invoiceId, prisma);
}

export async function exportSalesInvoiceDocument(
  actorUserId: string,
  companyId: string,
  invoiceId: string,
  format: "csv" | "html",
  prismaClient?: PrismaClient
): Promise<{
  content: string;
  contentType: string;
  filename: string;
}> {
  const invoice = await getSalesInvoiceById(
    actorUserId,
    companyId,
    invoiceId,
    prismaClient
  );
  const safeName = invoice.invoiceNumber.replace(/[^A-Za-z0-9._-]/g, "_");

  if (format === "csv") {
    const header = [
      "Invoice Number",
      "Status",
      "Issue Date",
      "Due Date",
      "Customer",
      "Line #",
      "SKU",
      "Product",
      "Unit",
      "Quantity",
      "Unit Price",
      "Discount Type",
      "Discount Value",
      "Discount Amount",
      "Tax Rate (%)",
      "Tax Amount",
      "Line Total",
      "Currency",
    ].join(",");

    const rows = invoice.items.map((item) =>
      [
        invoice.invoiceNumber,
        invoice.status,
        invoice.issueDate.slice(0, 10),
        invoice.dueDate ? invoice.dueDate.slice(0, 10) : "",
        invoice.customerNameSnapshot,
        item.lineNumber,
        item.productSku,
        item.productName,
        item.unitCode ?? "",
        item.quantity,
        item.unitPrice,
        item.discountType,
        item.discountValue,
        item.discountAmount,
        item.taxRate,
        item.taxAmount,
        item.lineTotal,
        invoice.currency,
      ]
        .map(escapeCsvCell)
        .join(",")
    );

    return {
      content: [header, ...rows].join("\r\n"),
      contentType: "text/csv; charset=utf-8",
      filename: `${safeName}.csv`,
    };
  }

  const fmtMoney = (amt: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: invoice.currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amt);

  const linesHtml = invoice.items
    .map(
      (item) => `
      <tr>
        <td>${item.lineNumber}</td>
        <td><strong>${escapeHtml(item.productName)}</strong><br/><span class="muted">${escapeHtml(item.productSku)}</span></td>
        <td class="num">${item.quantity} ${escapeHtml(item.unitCode ?? "")}</td>
        <td class="num">${fmtMoney(item.unitPrice)}</td>
        <td class="num">${item.discountAmount > 0 ? fmtMoney(item.discountAmount) : "—"}</td>
        <td class="num">${item.taxRate}% (${fmtMoney(item.taxAmount)})</td>
        <td class="num"><strong>${fmtMoney(item.lineTotal)}</strong></td>
      </tr>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Invoice ${escapeHtml(invoice.invoiceNumber)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 40px; line-height: 1.45; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 24px; }
    .brand h1 { margin: 0 0 4px; font-size: 22px; }
    .inv-meta { text-align: right; }
    .inv-meta h2 { margin: 0 0 6px; font-size: 20px; letter-spacing: 0.04em; text-transform: uppercase; }
    .muted { color: #64748b; font-size: 12px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 24px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 10px 8px; text-align: left; }
    th { background: #f8fafc; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .totals { margin-left: auto; width: 320px; font-size: 13px; }
    .totals-row { display: flex; justify-content: space-between; padding: 6px 0; }
    .totals-grand { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 8px; font-weight: 700; font-size: 15px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600; border: 1px solid #cbd5e1; }
    @media print { body { margin: 20px; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <h1>${escapeHtml(invoice.companyNameSnapshot)}</h1>
      ${invoice.companyLegalNameSnapshot ? `<div class="muted">${escapeHtml(invoice.companyLegalNameSnapshot)}</div>` : ""}
      ${invoice.companyTaxIdSnapshot ? `<div class="muted">Tax ID: ${escapeHtml(invoice.companyTaxIdSnapshot)}</div>` : ""}
      ${invoice.companyAddressSnapshot ? `<pre class="muted" style="font-family:inherit;margin:4px 0 0">${escapeHtml(invoice.companyAddressSnapshot)}</pre>` : ""}
    </div>
    <div class="inv-meta">
      <h2>Invoice</h2>
      <div><strong>${escapeHtml(invoice.invoiceNumber)}</strong></div>
      <div class="muted">Issue Date: ${escapeHtml(invoice.issueDate.slice(0, 10))}</div>
      ${invoice.dueDate ? `<div class="muted">Due Date: ${escapeHtml(invoice.dueDate.slice(0, 10))}</div>` : ""}
      <div style="margin-top:6px"><span class="badge">${escapeHtml(invoice.status)}</span></div>
    </div>
  </div>
  <div class="grid">
    <div>
      <div class="muted" style="text-transform:uppercase;font-weight:600;margin-bottom:4px">Bill To</div>
      <strong>${escapeHtml(invoice.customerNameSnapshot)}</strong>
      ${invoice.customerEmailSnapshot ? `<div class="muted">${escapeHtml(invoice.customerEmailSnapshot)}</div>` : ""}
      ${invoice.customerPhoneSnapshot ? `<div class="muted">${escapeHtml(invoice.customerPhoneSnapshot)}</div>` : ""}
      ${invoice.customerTaxIdSnapshot ? `<div class="muted">Tax ID: ${escapeHtml(invoice.customerTaxIdSnapshot)}</div>` : ""}
      ${invoice.billingAddressSnapshot ? `<pre class="muted" style="font-family:inherit;margin:4px 0 0">${escapeHtml(invoice.billingAddressSnapshot)}</pre>` : ""}
    </div>
    <div>
      <div class="muted" style="text-transform:uppercase;font-weight:600;margin-bottom:4px">Ship To / Fulfillment</div>
      <div>${escapeHtml(invoice.branchName)} (${escapeHtml(invoice.branchCode)})</div>
      ${invoice.shippingAddressSnapshot ? `<pre class="muted" style="font-family:inherit;margin:4px 0 0">${escapeHtml(invoice.shippingAddressSnapshot)}</pre>` : ""}
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Item</th>
        <th class="num">Qty</th>
        <th class="num">Unit Price</th>
        <th class="num">Discount</th>
        <th class="num">Tax</th>
        <th class="num">Line Total</th>
      </tr>
    </thead>
    <tbody>${linesHtml}</tbody>
  </table>
  <div class="totals">
    <div class="totals-row"><span>Subtotal</span><span>${fmtMoney(invoice.subtotal)}</span></div>
    <div class="totals-row"><span>Discounts</span><span>-${fmtMoney(invoice.discountTotal)}</span></div>
    <div class="totals-row"><span>Tax</span><span>${fmtMoney(invoice.taxTotal)}</span></div>
    <div class="totals-row totals-grand"><span>Total</span><span>${fmtMoney(invoice.totalAmount)}</span></div>
    <div class="totals-row"><span>Amount Paid</span><span>${fmtMoney(invoice.paidAmount)}</span></div>
    <div class="totals-row"><strong>Balance Due</strong><strong>${fmtMoney(invoice.balanceDue)}</strong></div>
  </div>
  ${invoice.notes ? `<div style="margin-top:24px;font-size:12px"><strong>Notes:</strong><br/>${escapeHtml(invoice.notes)}</div>` : ""}
  ${invoice.terms ? `<div style="margin-top:12px;font-size:12px"><strong>Terms:</strong><br/>${escapeHtml(invoice.terms)}</div>` : ""}
</body>
</html>`;

  return {
    content: html,
    contentType: "text/html; charset=utf-8",
    filename: `${safeName}.html`,
  };
}

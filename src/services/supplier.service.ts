import "server-only";

import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { requireBranchInCompany, requireCompanyPermission } from "@/lib/auth/tenant";
import {
  buildDeterministicSort,
  buildRecordStatusFilter,
  CatalogServiceError,
  computePaginationWindow,
  decimalToNumber,
  isPrismaUniqueViolation,
  mapAddressToDTO,
  parseOrThrow,
  requiredDecimalToNumber,
  type AddressDTO,
  type EntityAuditEventDTO,
  type PaginatedResultDTO,
} from "@/services/master-data.shared";
import { archiveToggleSchema, type ArchiveToggleInput } from "@/validation/common.schema";
import {
  supplierListQuerySchema,
  supplierMutationSchema,
  type SupplierListQueryInput,
  type SupplierMutationInput,
} from "@/validation/supplier.schema";

export interface SupplierListItemDTO {
  id: string;
  companyId: string;
  branchId: string | null;
  branchName: string | null;
  code: string | null;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  paymentTerms: string | null;
  leadTimeDays: number | null;
  currency: string | null;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  primaryCity: string | null;
  primaryCountry: string | null;
  addressCount: number;
  purchaseCount: number;
  productCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierPurchaseDTO {
  id: string;
  reference: string;
  status:
    | "DRAFT"
    | "ORDERED"
    | "PARTIALLY_RECEIVED"
    | "RECEIVED"
    | "BILLED"
    | "PAID"
    | "CANCELLED";
  orderDate: string;
  expectedDate: string | null;
  receivedDate: string | null;
  itemCount: number;
  totalAmount: number;
  currency: string;
  branchName: string | null;
  notes: string | null;
  purchaseOrderId?: string | null;
}

export interface SupplierProductRefDTO {
  id: string;
  sku: string;
  name: string;
  purchasePrice: number;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
}

export interface SupplierDetailDTO extends SupplierListItemDTO {
  mobile: string | null;
  website: string | null;
  taxId: string | null;
  notes: string | null;
  addresses: AddressDTO[];
  purchases: SupplierPurchaseDTO[];
  suppliedProducts: SupplierProductRefDTO[];
  purchaseSummary: {
    totalCount: number;
    totalSpend: number;
    openOrdersCount: number;
    lastOrderDate: string | null;
  };
  auditLogs: EntityAuditEventDTO[];
}

export type SupplierSummaryCounts = {
  total: number;
  active: number;
  inactive: number;
  archived: number;
};

const SUPPLIER_SORT_COLUMNS: Record<
  "name" | "code" | "leadTimeDays" | "status" | "createdAt" | "updatedAt",
  (dir: "asc" | "desc") => Prisma.SupplierOrderByWithRelationInput
> = {
  name: (dir) => ({ name: dir }),
  code: (dir) => ({ code: dir }),
  leadTimeDays: (dir) => ({ leadTimeDays: dir }),
  status: (dir) => ({ status: dir }),
  createdAt: (dir) => ({ createdAt: dir }),
  updatedAt: (dir) => ({ updatedAt: dir }),
};

function mapSupplierListItem(record: {
  id: string;
  companyId: string;
  branchId: string | null;
  branch: { name: string } | null;
  code: string | null;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  paymentTerms: string | null;
  leadTimeDays: number | null;
  currency: string | null;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  addresses: Array<{ city: string; country: string; isDefault: boolean }>;
  _count: { addresses: number; purchases: number; suppliedProducts: number };
}): SupplierListItemDTO {
  const defaultAddress =
    record.addresses.find((address) => address.isDefault) ?? record.addresses[0] ?? null;

  return {
    id: record.id,
    companyId: record.companyId,
    branchId: record.branchId,
    branchName: record.branch?.name ?? null,
    code: record.code,
    name: record.name,
    contactName: record.contactName,
    email: record.email,
    phone: record.phone,
    paymentTerms: record.paymentTerms,
    leadTimeDays: record.leadTimeDays,
    currency: record.currency,
    status: record.status,
    primaryCity: defaultAddress?.city ?? null,
    primaryCountry: defaultAddress?.country ?? null,
    addressCount: record._count.addresses,
    purchaseCount: record._count.purchases,
    productCount: record._count.suppliedProducts,
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function listSuppliers(
  actorUserId: string,
  companyId: string,
  rawQuery: SupplierListQueryInput = {},
  prismaClient?: PrismaClient
): Promise<PaginatedResultDTO<SupplierListItemDTO, SupplierSummaryCounts>> {
  await requireCompanyPermission(actorUserId, companyId, "operations:read");
  const query = parseOrThrow(
    supplierListQuerySchema,
    rawQuery,
    "Invalid supplier filters."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const statusFilter = buildRecordStatusFilter(query.status);
  const where: Prisma.SupplierWhereInput = {
    companyId,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(query.branchId ? { branchId: query.branchId } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { contactName: { contains: query.search, mode: "insensitive" } },
            { code: { contains: query.search, mode: "insensitive" } },
            { email: { contains: query.search, mode: "insensitive" } },
            { phone: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, activeCount, inactiveCount, archivedCount] = await Promise.all([
    prisma.supplier.count({ where }),
    prisma.supplier.count({ where: { companyId, status: "ACTIVE" } }),
    prisma.supplier.count({ where: { companyId, status: "INACTIVE" } }),
    prisma.supplier.count({ where: { companyId, status: "ARCHIVED" } }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const orderBy = buildDeterministicSort(
    query.sortBy,
    query.sortDir,
    SUPPLIER_SORT_COLUMNS,
    { id: "asc" }
  );

  const rows = await prisma.supplier.findMany({
    where,
    orderBy,
    skip: pagination.skip,
    take: pagination.take,
    include: {
      branch: { select: { name: true } },
      addresses: {
        select: { city: true, country: true, isDefault: true },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        take: 1,
      },
      _count: {
        select: { addresses: true, purchases: true, suppliedProducts: true },
      },
    },
  });

  return {
    items: rows.map(mapSupplierListItem),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: pagination.total,
      totalPages: pagination.totalPages,
      hasNextPage: pagination.hasNextPage,
      hasPreviousPage: pagination.hasPreviousPage,
    },
    summary: {
      total: activeCount + inactiveCount + archivedCount,
      active: activeCount,
      inactive: inactiveCount,
      archived: archivedCount,
    },
  };
}

export async function getSupplierById(
  actorUserId: string,
  companyId: string,
  supplierId: string,
  prismaClient?: PrismaClient
): Promise<SupplierDetailDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:read");
  const prisma = prismaClient ?? getPrismaClient();

  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, companyId },
    include: {
      branch: { select: { name: true } },
      addresses: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      },
      purchases: {
        orderBy: [{ orderDate: "desc" }, { createdAt: "desc" }],
        take: 50,
        include: {
          branch: { select: { name: true } },
        },
      },
      suppliedProducts: {
        where: { companyId },
        orderBy: { name: "asc" },
        take: 15,
        select: {
          id: true,
          sku: true,
          name: true,
          purchasePrice: true,
          status: true,
        },
      },
      _count: {
        select: { addresses: true, purchases: true, suppliedProducts: true },
      },
    },
  });

  if (!supplier) {
    throw new CatalogServiceError("NOT_FOUND", "Supplier record was not found.", 404);
  }

  const [spendAggregate, openOrdersCount, auditLogs] = await Promise.all([
    prisma.supplierPurchase.aggregate({
      where: { companyId, supplierId, status: { not: "CANCELLED" } },
      _sum: { totalAmount: true },
      _count: { _all: true },
    }),
    prisma.supplierPurchase.count({
      where: {
        companyId,
        supplierId,
        status: { in: ["DRAFT", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "BILLED"] },
      },
    }),
    prisma.auditLog.findMany({
      where: { companyId, targetType: "Supplier", targetId: supplierId },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        actor: { select: { name: true, email: true } },
      },
    }),
  ]);

  const base = mapSupplierListItem(supplier);
  return {
    ...base,
    mobile: supplier.mobile,
    website: supplier.website,
    taxId: supplier.taxId,
    notes: supplier.notes,
    addresses: supplier.addresses.map(mapAddressToDTO),
    purchases: supplier.purchases.map((purchase) => ({
      id: purchase.id,
      reference: purchase.reference,
      status: purchase.status,
      orderDate: purchase.orderDate.toISOString(),
      expectedDate: purchase.expectedDate ? purchase.expectedDate.toISOString() : null,
      receivedDate: purchase.receivedDate ? purchase.receivedDate.toISOString() : null,
      itemCount: purchase.itemCount,
      totalAmount: requiredDecimalToNumber(purchase.totalAmount),
      currency: purchase.currency,
      branchName: purchase.branch?.name ?? null,
      notes: purchase.notes,
      purchaseOrderId: purchase.purchaseOrderId,
    })),
    suppliedProducts: supplier.suppliedProducts.map((product) => ({
      id: product.id,
      sku: product.sku,
      name: product.name,
      purchasePrice: requiredDecimalToNumber(product.purchasePrice),
      status: product.status,
    })),
    purchaseSummary: {
      totalCount: spendAggregate._count._all,
      totalSpend: decimalToNumber(spendAggregate._sum.totalAmount) ?? 0,
      openOrdersCount,
      lastOrderDate: supplier.purchases[0]?.orderDate.toISOString() ?? null,
    },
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

export async function createSupplier(
  actorUserId: string,
  companyId: string,
  input: SupplierMutationInput,
  prismaClient?: PrismaClient
): Promise<SupplierDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseOrThrow(supplierMutationSchema, input, "Invalid supplier payload.");

  if (data.branchId) {
    await requireBranchInCompany(companyId, data.branchId, membership);
  }

  const prisma = prismaClient ?? getPrismaClient();

  try {
    const createdId = await prisma.$transaction(async (tx) => {
      if (data.code) {
        const duplicateCode = await tx.supplier.findFirst({
          where: { companyId, code: data.code },
          select: { id: true },
        });
        if (duplicateCode) {
          throw new CatalogServiceError(
            "SUPPLIER_CODE_EXISTS",
            `Supplier code "${data.code}" already exists in this company.`,
            409,
            { code: [`Supplier code "${data.code}" is already in use.`] }
          );
        }
      }

      const supplier = await tx.supplier.create({
        data: {
          companyId,
          branchId: data.branchId,
          code: data.code,
          name: data.name,
          contactName: data.contactName,
          email: data.email,
          phone: data.phone,
          mobile: data.mobile,
          website: data.website,
          taxId: data.taxId,
          paymentTerms: data.paymentTerms,
          leadTimeDays: data.leadTimeDays,
          currency: data.currency,
          notes: data.notes,
          status: data.status,
          createdById: actorUserId,
          updatedById: actorUserId,
          addresses:
            data.addresses.length > 0
              ? {
                  create: data.addresses.map((address) => ({
                    type: address.type,
                    label: address.label,
                    attention: address.attention,
                    phone: address.phone,
                    addressLine1: address.addressLine1,
                    addressLine2: address.addressLine2,
                    city: address.city,
                    state: address.state,
                    postalCode: address.postalCode,
                    country: address.country,
                    isDefault: address.isDefault,
                  })),
                }
              : undefined,
        },
        select: { id: true, name: true, code: true, status: true },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SUPPLIER_CREATED",
          targetType: "Supplier",
          targetId: supplier.id,
          metadata: {
            name: supplier.name,
            code: supplier.code,
            status: supplier.status,
          },
        },
      });

      return supplier.id;
    });

    return getSupplierById(actorUserId, companyId, createdId, prisma);
  } catch (error) {
    if (error instanceof CatalogServiceError) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      throw new CatalogServiceError(
        "SUPPLIER_CODE_EXISTS",
        `Supplier code "${data.code}" already exists in this company.`,
        409,
        { code: ["Supplier code already exists in this company."] }
      );
    }
    throw error;
  }
}

export async function updateSupplier(
  actorUserId: string,
  companyId: string,
  supplierId: string,
  input: SupplierMutationInput,
  prismaClient?: PrismaClient
): Promise<SupplierDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseOrThrow(supplierMutationSchema, input, "Invalid supplier payload.");

  if (data.branchId) {
    await requireBranchInCompany(companyId, data.branchId, membership);
  }

  const prisma = prismaClient ?? getPrismaClient();

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.supplier.findFirst({
        where: { id: supplierId, companyId },
        select: { id: true, status: true },
      });

      if (!existing) {
        throw new CatalogServiceError("NOT_FOUND", "Supplier record was not found.", 404);
      }

      if (existing.status === "ARCHIVED") {
        throw new CatalogServiceError(
          "ARCHIVED_READ_ONLY",
          "Restore this archived supplier before editing its details.",
          409
        );
      }

      if (data.code) {
        const duplicateCode = await tx.supplier.findFirst({
          where: { companyId, code: data.code, id: { not: supplierId } },
          select: { id: true },
        });
        if (duplicateCode) {
          throw new CatalogServiceError(
            "SUPPLIER_CODE_EXISTS",
            `Supplier code "${data.code}" already exists in this company.`,
            409,
            { code: [`Supplier code "${data.code}" is already in use.`] }
          );
        }
      }

      await tx.supplier.update({
        where: { id_companyId: { id: supplierId, companyId } },
        data: {
          branchId: data.branchId,
          code: data.code,
          name: data.name,
          contactName: data.contactName,
          email: data.email,
          phone: data.phone,
          mobile: data.mobile,
          website: data.website,
          taxId: data.taxId,
          paymentTerms: data.paymentTerms,
          leadTimeDays: data.leadTimeDays,
          currency: data.currency,
          notes: data.notes,
          status: data.status,
          updatedById: actorUserId,
        },
      });

      await tx.supplierAddress.deleteMany({
        where: { supplierId, companyId },
      });

      if (data.addresses.length > 0) {
        await tx.supplierAddress.createMany({
          data: data.addresses.map((address) => ({
            companyId,
            supplierId,
            type: address.type,
            label: address.label,
            attention: address.attention,
            phone: address.phone,
            addressLine1: address.addressLine1,
            addressLine2: address.addressLine2,
            city: address.city,
            state: address.state,
            postalCode: address.postalCode,
            country: address.country,
            isDefault: address.isDefault,
          })),
        });
      }

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "SUPPLIER_UPDATED",
          targetType: "Supplier",
          targetId: supplierId,
          metadata: {
            name: data.name,
            code: data.code,
            status: data.status,
          },
        },
      });
    });

    return getSupplierById(actorUserId, companyId, supplierId, prisma);
  } catch (error) {
    if (error instanceof CatalogServiceError) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      throw new CatalogServiceError(
        "SUPPLIER_CODE_EXISTS",
        `Supplier code "${data.code}" already exists in this company.`,
        409,
        { code: ["Supplier code already exists in this company."] }
      );
    }
    throw error;
  }
}

export async function setSupplierArchiveState(
  actorUserId: string,
  companyId: string,
  supplierId: string,
  input: ArchiveToggleInput = { archived: true },
  prismaClient?: PrismaClient
): Promise<SupplierDetailDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:archive");
  const { archived } = parseOrThrow(archiveToggleSchema, input);
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const existing = await tx.supplier.findFirst({
      where: { id: supplierId, companyId },
      select: { id: true, name: true },
    });

    if (!existing) {
      throw new CatalogServiceError("NOT_FOUND", "Supplier record was not found.", 404);
    }

    await tx.supplier.update({
      where: { id_companyId: { id: supplierId, companyId } },
      data: archived
        ? {
            status: "ARCHIVED",
            archivedAt: new Date(),
            archivedById: actorUserId,
            updatedById: actorUserId,
          }
        : {
            status: "ACTIVE",
            archivedAt: null,
            archivedById: null,
            updatedById: actorUserId,
          },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: archived ? "SUPPLIER_ARCHIVED" : "SUPPLIER_RESTORED",
        targetType: "Supplier",
        targetId: supplierId,
        metadata: { name: existing.name },
      },
    });
  });

  return getSupplierById(actorUserId, companyId, supplierId, prisma);
}

import "server-only";

import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { requireCompanyPermission } from "@/lib/auth/tenant";
import {
  buildDeterministicSort,
  buildRecordStatusFilter,
  CatalogServiceError,
  computePaginationWindow,
  isPrismaUniqueViolation,
  parseOrThrow,
  requiredDecimalToNumber,
  type EntityAuditEventDTO,
  type PaginatedResultDTO,
} from "@/services/master-data.shared";
import { archiveToggleSchema, type ArchiveToggleInput } from "@/validation/common.schema";
import {
  productCategoryInputSchema,
  productListQuerySchema,
  productMutationSchema,
  productUnitInputSchema,
  type ProductListQueryInput,
  type ProductMutationInput,
} from "@/validation/product.schema";

export const DEFAULT_PRODUCT_UNITS = [
  { code: "PCS", name: "Pieces" },
  { code: "BOX", name: "Box" },
  { code: "KG", name: "Kilogram" },
  { code: "L", name: "Liter" },
  { code: "SET", name: "Set" },
  { code: "HR", name: "Hour" },
] as const;

export interface ProductCategoryDTO {
  id: string;
  name: string;
  description: string | null;
}

export interface ProductUnitDTO {
  id: string;
  code: string;
  name: string;
}

export interface ProductSupplierOptionDTO {
  id: string;
  name: string;
  code: string | null;
}

export interface ProductMetadataDTO {
  categories: ProductCategoryDTO[];
  units: ProductUnitDTO[];
  suppliers: ProductSupplierOptionDTO[];
}

export interface ProductListItemDTO {
  id: string;
  companyId: string;
  sku: string;
  barcode: string | null;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  unitId: string | null;
  unitCode: string | null;
  unitName: string | null;
  preferredSupplierId: string | null;
  preferredSupplierName: string | null;
  purchasePrice: number;
  sellingPrice: number;
  taxRate: number;
  trackInventory: boolean;
  allowBackorder: boolean;
  reorderPoint: number;
  reorderQuantity: number;
  minStockLevel: number;
  maxStockLevel: number | null;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDetailDTO extends ProductListItemDTO {
  description: string | null;
  auditLogs: EntityAuditEventDTO[];
}

export type ProductSummaryCounts = {
  total: number;
  active: number;
  inactive: number;
  archived: number;
  trackedCount: number;
};

const PRODUCT_SORT_COLUMNS: Record<
  | "sku"
  | "name"
  | "purchasePrice"
  | "sellingPrice"
  | "taxRate"
  | "status"
  | "createdAt"
  | "updatedAt",
  (dir: "asc" | "desc") => Prisma.ProductOrderByWithRelationInput
> = {
  sku: (dir) => ({ sku: dir }),
  name: (dir) => ({ name: dir }),
  purchasePrice: (dir) => ({ purchasePrice: dir }),
  sellingPrice: (dir) => ({ sellingPrice: dir }),
  taxRate: (dir) => ({ taxRate: dir }),
  status: (dir) => ({ status: dir }),
  createdAt: (dir) => ({ createdAt: dir }),
  updatedAt: (dir) => ({ updatedAt: dir }),
};

function mapProductItem(record: {
  id: string;
  companyId: string;
  sku: string;
  barcode: string | null;
  name: string;
  categoryId: string | null;
  category: { name: string } | null;
  unitId: string | null;
  unit: { code: string; name: string } | null;
  preferredSupplierId: string | null;
  preferredSupplier: { name: string } | null;
  purchasePrice: Prisma.Decimal;
  sellingPrice: Prisma.Decimal;
  taxRate: Prisma.Decimal;
  trackInventory: boolean;
  allowBackorder: boolean;
  reorderPoint: number;
  reorderQuantity: number;
  minStockLevel: number;
  maxStockLevel: number | null;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): ProductListItemDTO {
  return {
    id: record.id,
    companyId: record.companyId,
    sku: record.sku,
    barcode: record.barcode,
    name: record.name,
    categoryId: record.categoryId,
    categoryName: record.category?.name ?? null,
    unitId: record.unitId,
    unitCode: record.unit?.code ?? null,
    unitName: record.unit?.name ?? null,
    preferredSupplierId: record.preferredSupplierId,
    preferredSupplierName: record.preferredSupplier?.name ?? null,
    purchasePrice: requiredDecimalToNumber(record.purchasePrice),
    sellingPrice: requiredDecimalToNumber(record.sellingPrice),
    taxRate: requiredDecimalToNumber(record.taxRate),
    trackInventory: record.trackInventory,
    allowBackorder: record.allowBackorder,
    reorderPoint: record.reorderPoint,
    reorderQuantity: record.reorderQuantity,
    minStockLevel: record.minStockLevel,
    maxStockLevel: record.maxStockLevel,
    status: record.status,
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function ensureDefaultProductUnits(
  companyId: string,
  prismaClient?: PrismaClient
): Promise<void> {
  const prisma = prismaClient ?? getPrismaClient();
  const existingCount = await prisma.productUnit.count({
    where: { companyId },
  });
  if (existingCount > 0) {
    return;
  }

  await prisma.productUnit.createMany({
    data: DEFAULT_PRODUCT_UNITS.map((unit) => ({
      companyId,
      code: unit.code,
      codeNormalized: unit.code.toUpperCase(),
      name: unit.name,
      isActive: true,
    })),
    skipDuplicates: true,
  });
}

export async function getProductMetadata(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
): Promise<ProductMetadataDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:read");
  const prisma = prismaClient ?? getPrismaClient();

  await ensureDefaultProductUnits(companyId, prisma);

  const [categories, units, suppliers] = await Promise.all([
    prisma.productCategory.findMany({
      where: { companyId, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, description: true },
    }),
    prisma.productUnit.findMany({
      where: { companyId, isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.supplier.findMany({
      where: { companyId, status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);

  return { categories, units, suppliers };
}

export async function createProductCategory(
  actorUserId: string,
  companyId: string,
  input: unknown,
  prismaClient?: PrismaClient
): Promise<ProductCategoryDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:write");
  const data = parseOrThrow(productCategoryInputSchema, input, "Invalid category input.");
  const prisma = prismaClient ?? getPrismaClient();

  try {
    const category = await prisma.productCategory.create({
      data: {
        companyId,
        name: data.name,
        nameNormalized: data.name.trim().toLowerCase(),
        description: data.description,
      },
      select: { id: true, name: true, description: true },
    });
    return category;
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new CatalogServiceError(
        "CATEGORY_EXISTS",
        `Category "${data.name}" already exists in this company.`,
        409,
        { name: ["Category already exists in this company."] }
      );
    }
    throw error;
  }
}

export async function createProductUnit(
  actorUserId: string,
  companyId: string,
  input: unknown,
  prismaClient?: PrismaClient
): Promise<ProductUnitDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:write");
  const data = parseOrThrow(productUnitInputSchema, input, "Invalid unit input.");
  const prisma = prismaClient ?? getPrismaClient();

  try {
    const unit = await prisma.productUnit.create({
      data: {
        companyId,
        code: data.code,
        codeNormalized: data.code.toUpperCase(),
        name: data.name,
      },
      select: { id: true, code: true, name: true },
    });
    return unit;
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new CatalogServiceError(
        "UNIT_EXISTS",
        `Unit code "${data.code}" already exists in this company.`,
        409,
        { code: ["Unit code already exists in this company."] }
      );
    }
    throw error;
  }
}

export async function listProducts(
  actorUserId: string,
  companyId: string,
  rawQuery: ProductListQueryInput = {},
  prismaClient?: PrismaClient
): Promise<PaginatedResultDTO<ProductListItemDTO, ProductSummaryCounts>> {
  await requireCompanyPermission(actorUserId, companyId, "operations:read");
  const query = parseOrThrow(
    productListQuerySchema,
    rawQuery,
    "Invalid product filters."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const statusFilter = buildRecordStatusFilter(query.status);
  const where: Prisma.ProductWhereInput = {
    companyId,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.unitId ? { unitId: query.unitId } : {}),
    ...(query.trackInventory !== "ALL"
      ? { trackInventory: query.trackInventory === "true" }
      : {}),
    ...(query.search
      ? {
          OR: [
            { sku: { contains: query.search, mode: "insensitive" } },
            { barcode: { contains: query.search, mode: "insensitive" } },
            { name: { contains: query.search, mode: "insensitive" } },
            { category: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, activeCount, inactiveCount, archivedCount, trackedCount] =
    await Promise.all([
      prisma.product.count({ where }),
      prisma.product.count({ where: { companyId, status: "ACTIVE" } }),
      prisma.product.count({ where: { companyId, status: "INACTIVE" } }),
      prisma.product.count({ where: { companyId, status: "ARCHIVED" } }),
      prisma.product.count({
        where: { companyId, status: { not: "ARCHIVED" }, trackInventory: true },
      }),
    ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const orderBy = buildDeterministicSort(
    query.sortBy,
    query.sortDir,
    PRODUCT_SORT_COLUMNS,
    { id: "asc" }
  );

  const rows = await prisma.product.findMany({
    where,
    orderBy,
    skip: pagination.skip,
    take: pagination.take,
    include: {
      category: { select: { name: true } },
      unit: { select: { code: true, name: true } },
      preferredSupplier: { select: { name: true } },
    },
  });

  return {
    items: rows.map(mapProductItem),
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
      trackedCount,
    },
  };
}

export async function getProductById(
  actorUserId: string,
  companyId: string,
  productId: string,
  prismaClient?: PrismaClient
): Promise<ProductDetailDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:read");
  const prisma = prismaClient ?? getPrismaClient();

  const product = await prisma.product.findFirst({
    where: { id: productId, companyId },
    include: {
      category: { select: { name: true } },
      unit: { select: { code: true, name: true } },
      preferredSupplier: { select: { name: true } },
    },
  });

  if (!product) {
    throw new CatalogServiceError("NOT_FOUND", "Product record was not found.", 404);
  }

  const auditLogs = await prisma.auditLog.findMany({
    where: { companyId, targetType: "Product", targetId: productId },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      actor: { select: { name: true, email: true } },
    },
  });

  return {
    ...mapProductItem(product),
    description: product.description,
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

async function resolveProductRelationsInTx(
  tx: Prisma.TransactionClient,
  companyId: string,
  data: {
    categoryId: string | null;
    newCategoryName: string | null;
    unitId: string | null;
    newUnitCode: string | null;
    newUnitName: string | null;
    preferredSupplierId: string | null;
  }
) {
  let resolvedCategoryId: string | null = null;
  if (data.categoryId) {
    const category = await tx.productCategory.findFirst({
      where: { id: data.categoryId, companyId },
      select: { id: true },
    });
    if (!category) {
      throw new CatalogServiceError(
        "CATEGORY_NOT_FOUND",
        "Selected category does not belong to this company.",
        404,
        { categoryId: ["Selected category was not found in this company."] }
      );
    }
    resolvedCategoryId = category.id;
  } else if (data.newCategoryName) {
    const nameNormalized = data.newCategoryName.trim().toLowerCase();
    const existingCategory = await tx.productCategory.findUnique({
      where: { companyId_nameNormalized: { companyId, nameNormalized } },
      select: { id: true },
    });
    if (existingCategory) {
      resolvedCategoryId = existingCategory.id;
    } else {
      const createdCategory = await tx.productCategory.create({
        data: {
          companyId,
          name: data.newCategoryName.trim(),
          nameNormalized,
        },
        select: { id: true },
      });
      resolvedCategoryId = createdCategory.id;
    }
  }

  let resolvedUnitId: string | null = null;
  if (data.unitId) {
    const unit = await tx.productUnit.findFirst({
      where: { id: data.unitId, companyId },
      select: { id: true },
    });
    if (!unit) {
      throw new CatalogServiceError(
        "UNIT_NOT_FOUND",
        "Selected unit does not belong to this company.",
        404,
        { unitId: ["Selected unit was not found in this company."] }
      );
    }
    resolvedUnitId = unit.id;
  } else if (data.newUnitCode && data.newUnitName) {
    const codeNormalized = data.newUnitCode.trim().toUpperCase();
    const existingUnit = await tx.productUnit.findUnique({
      where: { companyId_codeNormalized: { companyId, codeNormalized } },
      select: { id: true },
    });
    if (existingUnit) {
      resolvedUnitId = existingUnit.id;
    } else {
      const createdUnit = await tx.productUnit.create({
        data: {
          companyId,
          code: codeNormalized,
          codeNormalized,
          name: data.newUnitName.trim(),
        },
        select: { id: true },
      });
      resolvedUnitId = createdUnit.id;
    }
  }

  let resolvedSupplierId: string | null = null;
  if (data.preferredSupplierId) {
    const supplier = await tx.supplier.findFirst({
      where: { id: data.preferredSupplierId, companyId },
      select: { id: true },
    });
    if (!supplier) {
      throw new CatalogServiceError(
        "SUPPLIER_NOT_FOUND",
        "Selected preferred supplier does not belong to this company.",
        404,
        { preferredSupplierId: ["Selected supplier was not found in this company."] }
      );
    }
    resolvedSupplierId = supplier.id;
  }

  return { resolvedCategoryId, resolvedUnitId, resolvedSupplierId };
}

export async function createProduct(
  actorUserId: string,
  companyId: string,
  input: ProductMutationInput,
  prismaClient?: PrismaClient
): Promise<ProductDetailDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:write");
  const data = parseOrThrow(productMutationSchema, input, "Invalid product payload.");
  const skuTrimmed = data.sku.trim();
  const skuNormalized = skuTrimmed.toUpperCase();
  const prisma = prismaClient ?? getPrismaClient();

  try {
    const createdId = await prisma.$transaction(async (tx) => {
      const duplicateSku = await tx.product.findUnique({
        where: { companyId_skuNormalized: { companyId, skuNormalized } },
        select: { id: true, sku: true },
      });

      if (duplicateSku) {
        throw new CatalogServiceError(
          "SKU_ALREADY_EXISTS",
          `SKU "${skuTrimmed}" already exists in this company.`,
          409,
          { sku: [`SKU "${skuTrimmed}" is already assigned to another product.`] }
        );
      }

      const { resolvedCategoryId, resolvedUnitId, resolvedSupplierId } =
        await resolveProductRelationsInTx(tx, companyId, data);

      const product = await tx.product.create({
        data: {
          companyId,
          categoryId: resolvedCategoryId,
          unitId: resolvedUnitId,
          preferredSupplierId: resolvedSupplierId,
          sku: skuTrimmed,
          skuNormalized,
          barcode: data.barcode,
          name: data.name,
          description: data.description,
          purchasePrice: data.purchasePrice,
          sellingPrice: data.sellingPrice,
          taxRate: data.taxRate,
          trackInventory: data.trackInventory,
          allowBackorder: data.trackInventory ? data.allowBackorder : false,
          reorderPoint: data.trackInventory ? data.reorderPoint : 0,
          reorderQuantity: data.trackInventory ? data.reorderQuantity : 0,
          minStockLevel: data.trackInventory ? data.minStockLevel : 0,
          maxStockLevel: data.trackInventory ? data.maxStockLevel : null,
          status: data.status,
          createdById: actorUserId,
          updatedById: actorUserId,
        },
        select: { id: true, sku: true, name: true, status: true },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "PRODUCT_CREATED",
          targetType: "Product",
          targetId: product.id,
          metadata: {
            sku: product.sku,
            name: product.name,
            status: product.status,
          },
        },
      });

      return product.id;
    });

    return getProductById(actorUserId, companyId, createdId, prisma);
  } catch (error) {
    if (error instanceof CatalogServiceError) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      throw new CatalogServiceError(
        "SKU_ALREADY_EXISTS",
        `SKU "${skuTrimmed}" already exists in this company.`,
        409,
        { sku: [`SKU "${skuTrimmed}" already exists in this company.`] }
      );
    }
    throw error;
  }
}

export async function updateProduct(
  actorUserId: string,
  companyId: string,
  productId: string,
  input: ProductMutationInput,
  prismaClient?: PrismaClient
): Promise<ProductDetailDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:write");
  const data = parseOrThrow(productMutationSchema, input, "Invalid product payload.");
  const skuTrimmed = data.sku.trim();
  const skuNormalized = skuTrimmed.toUpperCase();
  const prisma = prismaClient ?? getPrismaClient();

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.product.findFirst({
        where: { id: productId, companyId },
        select: { id: true, status: true },
      });

      if (!existing) {
        throw new CatalogServiceError("NOT_FOUND", "Product record was not found.", 404);
      }

      if (existing.status === "ARCHIVED") {
        throw new CatalogServiceError(
          "ARCHIVED_READ_ONLY",
          "Restore this archived product before editing its details.",
          409
        );
      }

      const duplicateSku = await tx.product.findFirst({
        where: { companyId, skuNormalized, id: { not: productId } },
        select: { id: true },
      });

      if (duplicateSku) {
        throw new CatalogServiceError(
          "SKU_ALREADY_EXISTS",
          `SKU "${skuTrimmed}" already exists in this company.`,
          409,
          { sku: [`SKU "${skuTrimmed}" is already assigned to another product.`] }
        );
      }

      const { resolvedCategoryId, resolvedUnitId, resolvedSupplierId } =
        await resolveProductRelationsInTx(tx, companyId, data);

      await tx.product.update({
        where: { id_companyId: { id: productId, companyId } },
        data: {
          categoryId: resolvedCategoryId,
          unitId: resolvedUnitId,
          preferredSupplierId: resolvedSupplierId,
          sku: skuTrimmed,
          skuNormalized,
          barcode: data.barcode,
          name: data.name,
          description: data.description,
          purchasePrice: data.purchasePrice,
          sellingPrice: data.sellingPrice,
          taxRate: data.taxRate,
          trackInventory: data.trackInventory,
          allowBackorder: data.trackInventory ? data.allowBackorder : false,
          reorderPoint: data.trackInventory ? data.reorderPoint : 0,
          reorderQuantity: data.trackInventory ? data.reorderQuantity : 0,
          minStockLevel: data.trackInventory ? data.minStockLevel : 0,
          maxStockLevel: data.trackInventory ? data.maxStockLevel : null,
          status: data.status,
          updatedById: actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "PRODUCT_UPDATED",
          targetType: "Product",
          targetId: productId,
          metadata: {
            sku: skuTrimmed,
            name: data.name,
            status: data.status,
          },
        },
      });
    });

    return getProductById(actorUserId, companyId, productId, prisma);
  } catch (error) {
    if (error instanceof CatalogServiceError) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      throw new CatalogServiceError(
        "SKU_ALREADY_EXISTS",
        `SKU "${skuTrimmed}" already exists in this company.`,
        409,
        { sku: [`SKU "${skuTrimmed}" already exists in this company.`] }
      );
    }
    throw error;
  }
}

export async function setProductArchiveState(
  actorUserId: string,
  companyId: string,
  productId: string,
  input: ArchiveToggleInput = { archived: true },
  prismaClient?: PrismaClient
): Promise<ProductDetailDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:archive");
  const { archived } = parseOrThrow(archiveToggleSchema, input);
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const existing = await tx.product.findFirst({
      where: { id: productId, companyId },
      select: { id: true, sku: true, name: true },
    });

    if (!existing) {
      throw new CatalogServiceError("NOT_FOUND", "Product record was not found.", 404);
    }

    await tx.product.update({
      where: { id_companyId: { id: productId, companyId } },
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
        action: archived ? "PRODUCT_ARCHIVED" : "PRODUCT_RESTORED",
        targetType: "Product",
        targetId: productId,
        metadata: { sku: existing.sku, name: existing.name },
      },
    });
  });

  return getProductById(actorUserId, companyId, productId, prisma);
}

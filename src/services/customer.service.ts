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
  createCustomerNoteSchema,
  customerListQuerySchema,
  customerMutationSchema,
  type CreateCustomerNoteInput,
  type CustomerListQueryInput,
  type CustomerMutationInput,
} from "@/validation/customer.schema";

export interface CustomerListItemDTO {
  id: string;
  companyId: string;
  branchId: string | null;
  branchName: string | null;
  code: string | null;
  type: "BUSINESS" | "INDIVIDUAL";
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  paymentTerms: string | null;
  creditLimit: number | null;
  currency: string | null;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  primaryCity: string | null;
  primaryCountry: string | null;
  addressCount: number;
  noteCount: number;
  transactionCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerNoteDTO {
  id: string;
  content: string;
  authorName: string | null;
  authorEmail: string | null;
  createdAt: string;
}

export interface CustomerTransactionDTO {
  id: string;
  reference: string;
  type: "INVOICE" | "PAYMENT" | "CREDIT_NOTE" | "REFUND";
  status: "PAID" | "PENDING" | "PARTIAL" | "OVERDUE" | "VOID";
  transactionDate: string;
  dueDate: string | null;
  amount: number;
  currency: string;
  branchName: string | null;
  notes: string | null;
  salesInvoiceId?: string | null;
}

export interface CustomerDetailDTO extends CustomerListItemDTO {
  mobile: string | null;
  website: string | null;
  taxId: string | null;
  notes: string | null;
  addresses: AddressDTO[];
  customerNotes: CustomerNoteDTO[];
  transactions: CustomerTransactionDTO[];
  transactionSummary: {
    totalCount: number;
    totalVolume: number;
    outstandingAmount: number;
    lastTransactionDate: string | null;
  };
  auditLogs: EntityAuditEventDTO[];
}

export type CustomerSummaryCounts = {
  total: number;
  active: number;
  inactive: number;
  archived: number;
};

const CUSTOMER_SORT_COLUMNS: Record<
  "name" | "code" | "type" | "status" | "createdAt" | "updatedAt",
  (dir: "asc" | "desc") => Prisma.CustomerOrderByWithRelationInput
> = {
  name: (dir) => ({ name: dir }),
  code: (dir) => ({ code: dir }),
  type: (dir) => ({ type: dir }),
  status: (dir) => ({ status: dir }),
  createdAt: (dir) => ({ createdAt: dir }),
  updatedAt: (dir) => ({ updatedAt: dir }),
};

function mapCustomerListItem(record: {
  id: string;
  companyId: string;
  branchId: string | null;
  branch: { name: string } | null;
  code: string | null;
  type: "BUSINESS" | "INDIVIDUAL";
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  paymentTerms: string | null;
  creditLimit: Prisma.Decimal | null;
  currency: string | null;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  addresses: Array<{ city: string; country: string; isDefault: boolean }>;
  _count: { addresses: number; customerNotes: number; transactions: number };
}): CustomerListItemDTO {
  const defaultAddress =
    record.addresses.find((address) => address.isDefault) ?? record.addresses[0] ?? null;

  return {
    id: record.id,
    companyId: record.companyId,
    branchId: record.branchId,
    branchName: record.branch?.name ?? null,
    code: record.code,
    type: record.type,
    name: record.name,
    contactName: record.contactName,
    email: record.email,
    phone: record.phone,
    paymentTerms: record.paymentTerms,
    creditLimit: decimalToNumber(record.creditLimit),
    currency: record.currency,
    status: record.status,
    primaryCity: defaultAddress?.city ?? null,
    primaryCountry: defaultAddress?.country ?? null,
    addressCount: record._count.addresses,
    noteCount: record._count.customerNotes,
    transactionCount: record._count.transactions,
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function listCustomers(
  actorUserId: string,
  companyId: string,
  rawQuery: CustomerListQueryInput = {},
  prismaClient?: PrismaClient
): Promise<PaginatedResultDTO<CustomerListItemDTO, CustomerSummaryCounts>> {
  await requireCompanyPermission(actorUserId, companyId, "operations:read");
  const query = parseOrThrow(
    customerListQuerySchema,
    rawQuery,
    "Invalid customer filters."
  );
  const prisma = prismaClient ?? getPrismaClient();

  const statusFilter = buildRecordStatusFilter(query.status);
  const where: Prisma.CustomerWhereInput = {
    companyId,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(query.type !== "ALL" ? { type: query.type } : {}),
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
    prisma.customer.count({ where }),
    prisma.customer.count({ where: { companyId, status: "ACTIVE" } }),
    prisma.customer.count({ where: { companyId, status: "INACTIVE" } }),
    prisma.customer.count({ where: { companyId, status: "ARCHIVED" } }),
  ]);

  const pagination = computePaginationWindow(query.page, query.pageSize, total);
  const orderBy = buildDeterministicSort(
    query.sortBy,
    query.sortDir,
    CUSTOMER_SORT_COLUMNS,
    { id: "asc" }
  );

  const rows = await prisma.customer.findMany({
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
        select: { addresses: true, customerNotes: true, transactions: true },
      },
    },
  });

  return {
    items: rows.map(mapCustomerListItem),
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

export async function getCustomerById(
  actorUserId: string,
  companyId: string,
  customerId: string,
  prismaClient?: PrismaClient
): Promise<CustomerDetailDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:read");
  const prisma = prismaClient ?? getPrismaClient();

  const customer = await prisma.customer.findFirst({
    where: { id: customerId, companyId },
    include: {
      branch: { select: { name: true } },
      addresses: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      },
      customerNotes: {
        orderBy: { createdAt: "desc" },
        take: 50,
        include: {
          author: { select: { name: true, email: true } },
        },
      },
      transactions: {
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
        take: 50,
        include: {
          branch: { select: { name: true } },
        },
      },
      _count: {
        select: { addresses: true, customerNotes: true, transactions: true },
      },
    },
  });

  if (!customer) {
    throw new CatalogServiceError("NOT_FOUND", "Customer record was not found.", 404);
  }

  const [
    volumeAggregate,
    invoiceBalanceAggregate,
    legacyOutstandingAggregate,
    auditLogs,
  ] = await Promise.all([
    prisma.customerTransaction.aggregate({
      where: { companyId, customerId },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.salesInvoice.aggregate({
      where: {
        companyId,
        customerId,
        status: { in: ["ISSUED", "PARTIAL"] },
      },
      _sum: { balanceDue: true },
    }),
    prisma.customerTransaction.aggregate({
      where: {
        companyId,
        customerId,
        salesInvoiceId: null,
        status: { in: ["PENDING", "PARTIAL", "OVERDUE"] },
      },
      _sum: { amount: true },
    }),
    prisma.auditLog.findMany({
      where: { companyId, targetType: "Customer", targetId: customerId },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        actor: { select: { name: true, email: true } },
      },
    }),
  ]);

  const base = mapCustomerListItem(customer);
  const outstandingAmount = Number(
    (
      (decimalToNumber(invoiceBalanceAggregate._sum.balanceDue) ?? 0) +
      (decimalToNumber(legacyOutstandingAggregate._sum.amount) ?? 0)
    ).toFixed(2)
  );
  return {
    ...base,
    mobile: customer.mobile,
    website: customer.website,
    taxId: customer.taxId,
    notes: customer.notes,
    addresses: customer.addresses.map(mapAddressToDTO),
    customerNotes: customer.customerNotes.map((note) => ({
      id: note.id,
      content: note.content,
      authorName: note.author?.name ?? null,
      authorEmail: note.author?.email ?? null,
      createdAt: note.createdAt.toISOString(),
    })),
    transactions: customer.transactions.map((txn) => ({
      id: txn.id,
      reference: txn.reference,
      type: txn.type,
      status: txn.status,
      transactionDate: txn.transactionDate.toISOString(),
      dueDate: txn.dueDate ? txn.dueDate.toISOString() : null,
      amount: requiredDecimalToNumber(txn.amount),
      currency: txn.currency,
      branchName: txn.branch?.name ?? null,
      notes: txn.notes,
      salesInvoiceId: txn.salesInvoiceId,
    })),
    transactionSummary: {
      totalCount: volumeAggregate._count._all,
      totalVolume: decimalToNumber(volumeAggregate._sum.amount) ?? 0,
      outstandingAmount,
      lastTransactionDate:
        customer.transactions[0]?.transactionDate.toISOString() ?? null,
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

export async function createCustomer(
  actorUserId: string,
  companyId: string,
  input: CustomerMutationInput,
  prismaClient?: PrismaClient
): Promise<CustomerDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseOrThrow(customerMutationSchema, input, "Invalid customer payload.");

  if (data.branchId) {
    await requireBranchInCompany(companyId, data.branchId, membership);
  }

  const prisma = prismaClient ?? getPrismaClient();

  try {
    const createdId = await prisma.$transaction(async (tx) => {
      if (data.code) {
        const duplicateCode = await tx.customer.findFirst({
          where: { companyId, code: data.code },
          select: { id: true },
        });
        if (duplicateCode) {
          throw new CatalogServiceError(
            "CUSTOMER_CODE_EXISTS",
            `Customer code "${data.code}" already exists in this company.`,
            409,
            { code: [`Customer code "${data.code}" is already in use.`] }
          );
        }
      }

      const customer = await tx.customer.create({
        data: {
          companyId,
          branchId: data.branchId,
          code: data.code,
          type: data.type,
          name: data.name,
          contactName: data.contactName,
          email: data.email,
          phone: data.phone,
          mobile: data.mobile,
          website: data.website,
          taxId: data.taxId,
          paymentTerms: data.paymentTerms,
          creditLimit: data.creditLimit,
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
          action: "CUSTOMER_CREATED",
          targetType: "Customer",
          targetId: customer.id,
          metadata: {
            name: customer.name,
            code: customer.code,
            status: customer.status,
          },
        },
      });

      return customer.id;
    });

    return getCustomerById(actorUserId, companyId, createdId, prisma);
  } catch (error) {
    if (error instanceof CatalogServiceError) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      throw new CatalogServiceError(
        "CUSTOMER_CODE_EXISTS",
        `Customer code "${data.code}" already exists in this company.`,
        409,
        { code: ["Customer code already exists in this company."] }
      );
    }
    throw error;
  }
}

export async function updateCustomer(
  actorUserId: string,
  companyId: string,
  customerId: string,
  input: CustomerMutationInput,
  prismaClient?: PrismaClient
): Promise<CustomerDetailDTO> {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "operations:write"
  );
  const data = parseOrThrow(customerMutationSchema, input, "Invalid customer payload.");

  if (data.branchId) {
    await requireBranchInCompany(companyId, data.branchId, membership);
  }

  const prisma = prismaClient ?? getPrismaClient();

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.customer.findFirst({
        where: { id: customerId, companyId },
        select: { id: true, status: true },
      });

      if (!existing) {
        throw new CatalogServiceError("NOT_FOUND", "Customer record was not found.", 404);
      }

      if (existing.status === "ARCHIVED") {
        throw new CatalogServiceError(
          "ARCHIVED_READ_ONLY",
          "Restore this archived customer before editing its details.",
          409
        );
      }

      if (data.code) {
        const duplicateCode = await tx.customer.findFirst({
          where: { companyId, code: data.code, id: { not: customerId } },
          select: { id: true },
        });
        if (duplicateCode) {
          throw new CatalogServiceError(
            "CUSTOMER_CODE_EXISTS",
            `Customer code "${data.code}" already exists in this company.`,
            409,
            { code: [`Customer code "${data.code}" is already in use.`] }
          );
        }
      }

      await tx.customer.update({
        where: { id_companyId: { id: customerId, companyId } },
        data: {
          branchId: data.branchId,
          code: data.code,
          type: data.type,
          name: data.name,
          contactName: data.contactName,
          email: data.email,
          phone: data.phone,
          mobile: data.mobile,
          website: data.website,
          taxId: data.taxId,
          paymentTerms: data.paymentTerms,
          creditLimit: data.creditLimit,
          currency: data.currency,
          notes: data.notes,
          status: data.status,
          updatedById: actorUserId,
        },
      });

      await tx.customerAddress.deleteMany({
        where: { customerId, companyId },
      });

      if (data.addresses.length > 0) {
        await tx.customerAddress.createMany({
          data: data.addresses.map((address) => ({
            companyId,
            customerId,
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
          action: "CUSTOMER_UPDATED",
          targetType: "Customer",
          targetId: customerId,
          metadata: {
            name: data.name,
            code: data.code,
            status: data.status,
          },
        },
      });
    });

    return getCustomerById(actorUserId, companyId, customerId, prisma);
  } catch (error) {
    if (error instanceof CatalogServiceError) {
      throw error;
    }
    if (isPrismaUniqueViolation(error)) {
      throw new CatalogServiceError(
        "CUSTOMER_CODE_EXISTS",
        `Customer code "${data.code}" already exists in this company.`,
        409,
        { code: ["Customer code already exists in this company."] }
      );
    }
    throw error;
  }
}

export async function setCustomerArchiveState(
  actorUserId: string,
  companyId: string,
  customerId: string,
  input: ArchiveToggleInput = { archived: true },
  prismaClient?: PrismaClient
): Promise<CustomerDetailDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:archive");
  const { archived } = parseOrThrow(archiveToggleSchema, input);
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const existing = await tx.customer.findFirst({
      where: { id: customerId, companyId },
      select: { id: true, name: true, status: true },
    });

    if (!existing) {
      throw new CatalogServiceError("NOT_FOUND", "Customer record was not found.", 404);
    }

    await tx.customer.update({
      where: { id_companyId: { id: customerId, companyId } },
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
        action: archived ? "CUSTOMER_ARCHIVED" : "CUSTOMER_RESTORED",
        targetType: "Customer",
        targetId: customerId,
        metadata: { name: existing.name },
      },
    });
  });

  return getCustomerById(actorUserId, companyId, customerId, prisma);
}

export async function addCustomerNote(
  actorUserId: string,
  companyId: string,
  customerId: string,
  input: CreateCustomerNoteInput,
  prismaClient?: PrismaClient
): Promise<CustomerNoteDTO> {
  await requireCompanyPermission(actorUserId, companyId, "operations:write");
  const data = parseOrThrow(createCustomerNoteSchema, input, "Invalid customer note.");
  const prisma = prismaClient ?? getPrismaClient();

  const note = await prisma.$transaction(async (tx) => {
    const existing = await tx.customer.findFirst({
      where: { id: customerId, companyId },
      select: { id: true, status: true },
    });

    if (!existing) {
      throw new CatalogServiceError("NOT_FOUND", "Customer record was not found.", 404);
    }

    if (existing.status === "ARCHIVED") {
      throw new CatalogServiceError(
        "ARCHIVED_READ_ONLY",
        "Restore this archived customer before adding notes.",
        409
      );
    }

    const created = await tx.customerNote.create({
      data: {
        companyId,
        customerId,
        authorId: actorUserId,
        content: data.content,
      },
      include: {
        author: { select: { name: true, email: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "CUSTOMER_NOTE_ADDED",
        targetType: "Customer",
        targetId: customerId,
        metadata: { noteId: created.id },
      },
    });

    return created;
  });

  return {
    id: note.id,
    content: note.content,
    authorName: note.author?.name ?? null,
    authorEmail: note.author?.email ?? null,
    createdAt: note.createdAt.toISOString(),
  };
}

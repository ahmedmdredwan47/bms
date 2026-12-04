import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { TenantAuthorizationError } from "@/lib/auth/tenant";

const tenantMocks = vi.hoisted(() => ({
  requireCompanyPermission: vi.fn(),
  requireBranchInCompany: vi.fn(),
}));

vi.mock("@/lib/auth/tenant", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/tenant")>();
  return {
    ...actual,
    requireCompanyPermission: tenantMocks.requireCompanyPermission,
    requireBranchInCompany: tenantMocks.requireBranchInCompany,
  };
});

import {
  addCustomerNote,
  listCustomers,
  setCustomerArchiveState,
  updateCustomer,
} from "@/services/customer.service";
import { CatalogServiceError } from "@/services/master-data.shared";
import { createProduct, updateProduct } from "@/services/product.service";
import { listSuppliers, setSupplierArchiveState } from "@/services/supplier.service";

describe("Master data services (Customers, Suppliers, Products)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tenantMocks.requireCompanyPermission.mockResolvedValue({
      id: "mem_1",
      userId: "usr_1",
      companyId: "comp_a",
      role: "MANAGER",
      status: "ACTIVE",
      allBranches: true,
      branchAssignments: [],
    });
  });

  it("enforces company-scoped filtering and pagination on listCustomers", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(25);
    const prisma = {
      customer: { count, findMany },
    } as unknown as PrismaClient;

    const result = await listCustomers(
      "usr_1",
      "comp_a",
      {
        page: 2,
        pageSize: 10,
        search: "Midwest",
        status: "ACTIVE",
        sortBy: "name",
        sortDir: "asc",
      },
      prisma
    );

    expect(tenantMocks.requireCompanyPermission).toHaveBeenCalledWith(
      "usr_1",
      "comp_a",
      "operations:read"
    );
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: "comp_a",
          status: "ACTIVE",
        }),
        skip: 10,
        take: 10,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      })
    );
    expect(result.pagination.page).toBe(2);
    expect(result.pagination.totalPages).toBe(3);
  });

  it("prevents editing archived customers or adding notes to archived customers", async () => {
    const tx = {
      customer: {
        findFirst: vi.fn().mockResolvedValue({ id: "cust_1", status: "ARCHIVED" }),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaClient;

    await expect(
      updateCustomer("usr_1", "comp_a", "cust_1", { name: "Updated Name" }, prisma)
    ).rejects.toMatchObject({
      code: "ARCHIVED_READ_ONLY",
      status: 409,
    });

    await expect(
      addCustomerNote("usr_1", "comp_a", "cust_1", { content: "Follow up" }, prisma)
    ).rejects.toMatchObject({
      code: "ARCHIVED_READ_ONLY",
      status: 409,
    });
  });

  it("rejects archiving for STAFF who lacks operations:archive permission", async () => {
    tenantMocks.requireCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError("FORBIDDEN_PERMISSION", "Forbidden", 403)
    );

    await expect(
      setCustomerArchiveState("usr_staff", "comp_a", "cust_1", { archived: true })
    ).rejects.toMatchObject({
      code: "FORBIDDEN_PERMISSION",
      status: 403,
    });

    tenantMocks.requireCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError("FORBIDDEN_PERMISSION", "Forbidden", 403)
    );
    await expect(
      setSupplierArchiveState("usr_staff", "comp_a", "sup_1", { archived: true })
    ).rejects.toMatchObject({
      code: "FORBIDDEN_PERMISSION",
      status: 403,
    });
  });

  it("rejects duplicate SKUs within the same company (case-insensitive and P2002)", async () => {
    const txExisting = {
      product: {
        findUnique: vi.fn().mockResolvedValue({ id: "prod_existing", sku: "NS-100" }),
      },
    };
    const prismaExisting = {
      $transaction: vi.fn(async (fn: (client: typeof txExisting) => Promise<unknown>) =>
        fn(txExisting)
      ),
    } as unknown as PrismaClient;

    await expect(
      createProduct(
        "usr_1",
        "comp_a",
        {
          sku: "ns-100",
          name: "Duplicate Product",
          unitId: "unit_1",
          purchasePrice: 10,
          sellingPrice: 20,
        },
        prismaExisting
      )
    ).rejects.toMatchObject({
      code: "SKU_ALREADY_EXISTS",
      status: 409,
      issues: { sku: [expect.stringContaining("ns-100")] },
    });

    // Also verifies concurrent race condition P2002 maps cleanly to 409 SKU_ALREADY_EXISTS
    const prismaP2002 = {
      $transaction: vi
        .fn()
        .mockRejectedValue(
          Object.assign(new Error("Unique constraint"), { code: "P2002" })
        ),
    } as unknown as PrismaClient;

    await expect(
      updateProduct(
        "usr_1",
        "comp_a",
        "prod_2",
        {
          sku: "NS-100",
          name: "Race Product",
          unitId: "unit_1",
          purchasePrice: 10,
          sellingPrice: 20,
        },
        prismaP2002
      )
    ).rejects.toMatchObject({
      code: "SKU_ALREADY_EXISTS",
      status: 409,
    });
  });

  it("blocks cross-tenant categoryId, unitId, or preferredSupplierId references on product creation", async () => {
    const tx = {
      product: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      productCategory: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaClient;

    await expect(
      createProduct(
        "usr_1",
        "comp_a",
        {
          sku: "NS-NEW-1",
          name: "Cross Tenant Category Attempt",
          categoryId: "cat_from_comp_b",
          unitId: "unit_1",
          purchasePrice: 10,
          sellingPrice: 20,
        },
        prisma
      )
    ).rejects.toBeInstanceOf(CatalogServiceError);

    expect(tx.productCategory.findFirst).toHaveBeenCalledWith({
      where: { id: "cat_from_comp_b", companyId: "comp_a" },
      select: { id: true },
    });
  });

  it("queries suppliers scoped strictly to the authorized companyId", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(0);
    const prisma = {
      supplier: { count, findMany },
    } as unknown as PrismaClient;

    await listSuppliers("usr_1", "comp_a", { search: "Vanguard" }, prisma);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: "comp_a",
          status: { not: "ARCHIVED" },
        }),
      })
    );
  });
});

import { loadEnvConfig } from "@next/env";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectPrisma, getPrismaClient } from "@/db/prisma";
import { TenantAuthorizationError } from "@/lib/auth/tenant";
import { createCompanyWithOwner } from "@/services/company.service";
import {
  addCustomerNote,
  createCustomer,
  getCustomerById,
  listCustomers,
  setCustomerArchiveState,
  updateCustomer,
} from "@/services/customer.service";
import { CatalogServiceError } from "@/services/master-data.shared";
import {
  createProduct,
  getProductMetadata,
  listProducts,
  setProductArchiveState,
  updateProduct,
} from "@/services/product.service";
import {
  createSupplier,
  getSupplierById,
  listSuppliers,
  setSupplierArchiveState,
} from "@/services/supplier.service";

loadEnvConfig(process.cwd());
const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "PostgreSQL integration: Customers, Suppliers, Products, and Tenant Isolation",
  () => {
    const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let userAId = "";
    let userBId = "";
    let staffAId = "";
    let companyAId = "";
    let companyBId = "";

    beforeAll(async () => {
      const prisma = getPrismaClient();

      const [userA, userB, staffA] = await Promise.all([
        prisma.user.create({
          data: {
            name: "Integration Owner A",
            email: `int-owner-a-${suffix}@test.local`,
            emailVerified: true,
          },
          select: { id: true },
        }),
        prisma.user.create({
          data: {
            name: "Integration Owner B",
            email: `int-owner-b-${suffix}@test.local`,
            emailVerified: true,
          },
          select: { id: true },
        }),
        prisma.user.create({
          data: {
            name: "Integration Staff A",
            email: `int-staff-a-${suffix}@test.local`,
            emailVerified: true,
          },
          select: { id: true },
        }),
      ]);

      userAId = userA.id;
      userBId = userB.id;
      staffAId = staffA.id;

      const compA = await createCompanyWithOwner(userAId, {
        name: `Integration Alpha ${suffix}`,
        currency: "USD",
        timezone: "UTC",
        branchName: "Alpha HQ",
        branchCode: "HQ",
      });
      companyAId = compA.company.id;

      const compB = await createCompanyWithOwner(userBId, {
        name: `Integration Beta ${suffix}`,
        currency: "EUR",
        timezone: "UTC",
        branchName: "Beta HQ",
        branchCode: "HQ",
      });
      companyBId = compB.company.id;

      await prisma.companyMembership.create({
        data: {
          userId: staffAId,
          companyId: companyAId,
          role: "STAFF",
          status: "ACTIVE",
          allBranches: true,
        },
      });
    });

    afterAll(async () => {
      const prisma = getPrismaClient();
      const companyIds = [companyAId, companyBId].filter(Boolean);
      const userIds = [userAId, userBId, staffAId].filter(Boolean);

      if (companyIds.length > 0) {
        await prisma.company.deleteMany({ where: { id: { in: companyIds } } });
      }
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await disconnectPrisma();
    });

    it("persists customers with addresses and notes, enforces tenant isolation, and archives/restores", async () => {
      const created = await createCustomer(userAId, companyAId, {
        code: "INT-C1",
        type: "BUSINESS",
        name: "Northwind Integration Buyer",
        contactName: "Samira Khan",
        email: "samira@northwind.test",
        paymentTerms: "Net 30",
        creditLimit: 15000,
        notes: "Primary warehouse account",
        addresses: [
          {
            type: "BILLING",
            label: "HQ",
            addressLine1: "100 Harbor Way",
            city: "Chicago",
            state: "IL",
            postalCode: "60601",
            country: "United States",
            isDefault: true,
          },
        ],
      });

      expect(created.code).toBe("INT-C1");
      expect(created.addresses).toHaveLength(1);

      const note = await addCustomerNote(userAId, companyAId, created.id, {
        content: "Confirmed Net 30 onboarding",
      });
      expect(note.content).toBe("Confirmed Net 30 onboarding");

      const updated = await updateCustomer(userAId, companyAId, created.id, {
        code: "INT-C1",
        type: "BUSINESS",
        name: "Northwind Integration Buyer Updated",
        addresses: [
          {
            type: "BILLING",
            label: "HQ",
            addressLine1: "100 Harbor Way",
            city: "Chicago",
            country: "United States",
            isDefault: true,
          },
          {
            type: "SHIPPING",
            label: "Dock B",
            addressLine1: "250 Freight Ave",
            city: "Chicago",
            country: "United States",
            isDefault: false,
          },
        ],
      });
      expect(updated.name).toBe("Northwind Integration Buyer Updated");
      expect(updated.addresses).toHaveLength(2);

      // Cross-company isolation check
      await expect(
        getCustomerById(userBId, companyAId, created.id)
      ).rejects.toBeInstanceOf(TenantAuthorizationError);
      await expect(
        getCustomerById(userBId, companyBId, created.id)
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

      // STAFF cannot archive
      await expect(
        setCustomerArchiveState(staffAId, companyAId, created.id, { archived: true })
      ).rejects.toMatchObject({ code: "FORBIDDEN_PERMISSION", status: 403 });

      // OWNER archives and verifies default list excludes archived unless filtered
      const archived = await setCustomerArchiveState(userAId, companyAId, created.id, {
        archived: true,
      });
      expect(archived.status).toBe("ARCHIVED");

      const defaultList = await listCustomers(userAId, companyAId, {});
      expect(defaultList.items.some((c) => c.id === created.id)).toBe(false);

      const archivedList = await listCustomers(userAId, companyAId, {
        status: "ARCHIVED",
      });
      expect(archivedList.items.some((c) => c.id === created.id)).toBe(true);
    });

    it("persists suppliers and prevents duplicate SKUs within a company while allowing same SKU across companies", async () => {
      const supplier = await createSupplier(userAId, companyAId, {
        code: "INT-S1",
        name: "Pioneer Hardware Vendor",
        contactName: "Lee Chen",
        email: "lee@pioneer.test",
        paymentTerms: "Net 45",
        leadTimeDays: 9,
        addresses: [
          {
            type: "HEADQUARTERS",
            label: "Plant",
            addressLine1: "400 Alloy Rd",
            city: "Cleveland",
            country: "United States",
            isDefault: true,
          },
        ],
      });
      expect(supplier.leadTimeDays).toBe(9);

      const fetchedSupplier = await getSupplierById(userAId, companyAId, supplier.id);
      expect(fetchedSupplier.addresses).toHaveLength(1);

      const metadataA = await getProductMetadata(userAId, companyAId);
      const metadataB = await getProductMetadata(userBId, companyBId);
      const unitA = metadataA.units[0]!;
      const unitB = metadataB.units[0]!;

      const prodA = await createProduct(userAId, companyAId, {
        sku: "SHARED-SKU-001",
        barcode: "990011223344",
        name: "Company A Steel Bolt",
        newCategoryName: "Fasteners",
        unitId: unitA.id,
        preferredSupplierId: supplier.id,
        purchasePrice: 12.25,
        sellingPrice: 24.5,
        taxRate: 7.5,
        trackInventory: true,
        allowBackorder: false,
        reorderPoint: 20,
        reorderQuantity: 50,
        minStockLevel: 10,
        maxStockLevel: 200,
      });

      expect(prodA.categoryName).toBe("Fasteners");
      expect(prodA.preferredSupplierName).toBe("Pioneer Hardware Vendor");

      // Duplicate SKU in same company (case-insensitive) must fail with 409
      await expect(
        createProduct(userAId, companyAId, {
          sku: "shared-sku-001",
          name: "Duplicate SKU Attempt",
          unitId: unitA.id,
          purchasePrice: 5,
          sellingPrice: 10,
        })
      ).rejects.toMatchObject({
        code: "SKU_ALREADY_EXISTS",
        status: 409,
      });

      // Same SKU in Company B must succeed!
      const prodB = await createProduct(userBId, companyBId, {
        sku: "SHARED-SKU-001",
        name: "Company B Steel Bolt",
        unitId: unitB.id,
        purchasePrice: 11,
        sellingPrice: 22,
      });
      expect(prodB.sku).toBe("SHARED-SKU-001");

      // Update & search/pagination/sort check
      const updatedProdA = await updateProduct(userAId, companyAId, prodA.id, {
        sku: "SHARED-SKU-001",
        name: "Company A Titanium Bolt",
        unitId: unitA.id,
        purchasePrice: 14,
        sellingPrice: 29,
        taxRate: 7.5,
      });
      expect(updatedProdA.name).toBe("Company A Titanium Bolt");

      const prodSearch = await listProducts(userAId, companyAId, {
        search: "Titanium",
        sortBy: "sellingPrice",
        sortDir: "desc",
      });
      expect(prodSearch.items).toHaveLength(1);
      expect(prodSearch.items[0]?.id).toBe(prodA.id);

      // Archive supplier & product
      const archivedSupplier = await setSupplierArchiveState(
        userAId,
        companyAId,
        supplier.id,
        { archived: true }
      );
      expect(archivedSupplier.status).toBe("ARCHIVED");

      const archivedProd = await setProductArchiveState(userAId, companyAId, prodA.id, {
        archived: true,
      });
      expect(archivedProd.status).toBe("ARCHIVED");

      // Restoring works cleanly
      const restoredProd = await setProductArchiveState(userAId, companyAId, prodA.id, {
        archived: false,
      });
      expect(restoredProd.status).toBe("ACTIVE");

      // Cross-tenant list isolation check
      const companyBSuppliers = await listSuppliers(userBId, companyBId, {});
      expect(companyBSuppliers.items.some((s) => s.id === supplier.id)).toBe(false);

      // Confirm CatalogServiceError class identity
      expect(new CatalogServiceError("SKU_ALREADY_EXISTS", "dup", 409)).toBeInstanceOf(
        CatalogServiceError
      );
    });
  }
);

import { beforeEach, describe, expect, it, vi } from "vitest";
import { TenantAuthorizationError } from "@/lib/auth/tenant";
import { CatalogServiceError } from "@/services/master-data.shared";

const tenantMocks = vi.hoisted(() => ({
  requireApiCompanyPermission: vi.fn(),
}));

const customerMocks = vi.hoisted(() => ({
  listCustomers: vi.fn(),
  createCustomer: vi.fn(),
  getCustomerById: vi.fn(),
  updateCustomer: vi.fn(),
  setCustomerArchiveState: vi.fn(),
  addCustomerNote: vi.fn(),
}));

const supplierMocks = vi.hoisted(() => ({
  listSuppliers: vi.fn(),
  createSupplier: vi.fn(),
  setSupplierArchiveState: vi.fn(),
}));

const productMocks = vi.hoisted(() => ({
  listProducts: vi.fn(),
  createProduct: vi.fn(),
  setProductArchiveState: vi.fn(),
}));

vi.mock("@/lib/auth/tenant", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/tenant")>();
  return {
    ...actual,
    requireApiCompanyPermission: tenantMocks.requireApiCompanyPermission,
  };
});

vi.mock("@/services/customer.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/customer.service")>();
  return { ...actual, ...customerMocks };
});

vi.mock("@/services/supplier.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/supplier.service")>();
  return { ...actual, ...supplierMocks };
});

vi.mock("@/services/product.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/product.service")>();
  return { ...actual, ...productMocks };
});

import { POST as archiveCustomerPost } from "@/app/api/customers/[customerId]/archive/route";
import { POST as customerNotePost } from "@/app/api/customers/[customerId]/notes/route";
import { GET as customersGet, POST as customersPost } from "@/app/api/customers/route";
import { POST as archiveProductPost } from "@/app/api/products/[productId]/archive/route";
import { POST as productsPost } from "@/app/api/products/route";
import { POST as archiveSupplierPost } from "@/app/api/suppliers/[supplierId]/archive/route";
import { GET as suppliersGet } from "@/app/api/suppliers/route";

describe("Customers, Suppliers, and Products API route handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated caller accesses /api/customers", async () => {
    tenantMocks.requireApiCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError("UNAUTHORIZED", "Authentication required.", 401)
    );

    const res = await customersGet(new Request("http://localhost:3000/api/customers"));
    expect(res.status).toBe(401);
  });

  it("passes requested companyId to permission guard and enforces cross-tenant isolation", async () => {
    tenantMocks.requireApiCompanyPermission.mockRejectedValueOnce(
      new TenantAuthorizationError(
        "FORBIDDEN_COMPANY_ACCESS",
        "You do not have active access to this company.",
        403
      )
    );

    const res = await suppliersGet(
      new Request("http://localhost:3000/api/suppliers?companyId=comp_other")
    );
    expect(res.status).toBe(403);
    expect(tenantMocks.requireApiCompanyPermission).toHaveBeenCalledWith(
      "operations:read",
      "comp_other"
    );
    expect(supplierMocks.listSuppliers).not.toHaveBeenCalled();
  });

  it("creates customer and adds customer note inside verified active company", async () => {
    tenantMocks.requireApiCompanyPermission.mockResolvedValue({
      session: { user: { id: "usr_mgr" } },
      membership: { companyId: "comp_a", role: "MANAGER" },
    });

    customerMocks.createCustomer.mockResolvedValueOnce({ id: "cust_1", name: "Acme" });
    const createRes = await customersPost(
      new Request("http://localhost:3000/api/customers", {
        method: "POST",
        body: JSON.stringify({ name: "Acme" }),
      })
    );
    expect(createRes.status).toBe(201);
    expect(customerMocks.createCustomer).toHaveBeenCalledWith("usr_mgr", "comp_a", {
      name: "Acme",
    });

    customerMocks.addCustomerNote.mockResolvedValueOnce({
      id: "note_1",
      content: "Verified PO",
    });
    const noteRes = await customerNotePost(
      new Request("http://localhost:3000/api/customers/cust_1/notes", {
        method: "POST",
        body: JSON.stringify({ content: "Verified PO" }),
      }),
      { params: Promise.resolve({ customerId: "cust_1" }) }
    );
    expect(noteRes.status).toBe(201);
  });

  it("maps duplicate SKU conflict to HTTP 409 with field issues on POST /api/products", async () => {
    tenantMocks.requireApiCompanyPermission.mockResolvedValueOnce({
      session: { user: { id: "usr_admin" } },
      membership: { companyId: "comp_a", role: "ADMIN" },
    });
    productMocks.createProduct.mockRejectedValueOnce(
      new CatalogServiceError("SKU_ALREADY_EXISTS", 'SKU "NS-100" already exists.', 409, {
        sku: ['SKU "NS-100" already exists.'],
      })
    );

    const res = await productsPost(
      new Request("http://localhost:3000/api/products", {
        method: "POST",
        body: JSON.stringify({ sku: "NS-100", name: "Widget" }),
      })
    );
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.code).toBe("SKU_ALREADY_EXISTS");
    expect(body.issues.sku).toBeDefined();
  });

  it("enforces operations:archive permission across archive endpoints", async () => {
    tenantMocks.requireApiCompanyPermission.mockRejectedValue(
      new TenantAuthorizationError("FORBIDDEN_PERMISSION", "Forbidden", 403)
    );

    const custRes = await archiveCustomerPost(
      new Request("http://localhost:3000/api/customers/c1/archive", { method: "POST" }),
      { params: Promise.resolve({ customerId: "c1" }) }
    );
    const supRes = await archiveSupplierPost(
      new Request("http://localhost:3000/api/suppliers/s1/archive", { method: "POST" }),
      { params: Promise.resolve({ supplierId: "s1" }) }
    );
    const prodRes = await archiveProductPost(
      new Request("http://localhost:3000/api/products/p1/archive", { method: "POST" }),
      { params: Promise.resolve({ productId: "p1" }) }
    );

    expect(custRes.status).toBe(403);
    expect(supRes.status).toBe(403);
    expect(prodRes.status).toBe(403);
    expect(tenantMocks.requireApiCompanyPermission).toHaveBeenCalledWith(
      "operations:archive",
      undefined
    );
  });
});

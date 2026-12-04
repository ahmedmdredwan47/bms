import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { disconnectPrisma, getPrismaClient } from "@/db/prisma";
import { resetDemoData } from "@/services/seed-reset.service";
import { seedMultiTenantData } from "@/services/seed.service";

// Simulated browser cookie jar for end-to-end Better Auth + API route testing.
let activeCookieHeader = "";

vi.mock("next/headers", () => ({
  headers: async () => {
    const h = new Headers();
    if (activeCookieHeader) {
      h.set("cookie", activeCookieHeader);
    }
    return h;
  },
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as customersGet, POST as customersPost } from "@/app/api/customers/route";
import {
  GET as customerByIdGet,
  PATCH as customerByIdPatch,
} from "@/app/api/customers/[customerId]/route";
import { GET as productsGet, POST as productsPost } from "@/app/api/products/route";
import { GET as accountingAccountsGet } from "@/app/api/accounting/accounts/route";
import { POST as branchesPost } from "@/app/api/companies/[companyId]/branches/route";

const prisma = getPrismaClient();

function extractCookieHeader(response: Response): string {
  const getSetCookie = (response.headers as Headers & { getSetCookie?: () => string[] })
    .getSetCookie;
  const setCookies =
    typeof getSetCookie === "function"
      ? getSetCookie.call(response.headers)
      : [response.headers.get("set-cookie")].filter((v): v is string => Boolean(v));

  return setCookies
    .map((entry) => entry.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

async function signInAs(email: string, password: string): Promise<string> {
  const req = new Request("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const res = await authPost(req);
  expect(res.status).toBe(200);
  const cookie = extractCookieHeader(res);
  expect(cookie.length).toBeGreaterThan(0);
  return cookie;
}

describe("E2E critical user journeys (Better Auth + API routes + PostgreSQL)", () => {
  let northstarId = "";
  let harborId = "";
  let createdCustomerId = "";

  beforeAll(async () => {
    await resetDemoData({ prisma });
    await seedMultiTenantData({ demoPassword: "CoreBmsDemo!2026", prisma });

    const [northstar, harbor] = await Promise.all([
      prisma.company.findUniqueOrThrow({
        where: { slug: "northstar-supply" },
        select: { id: true },
      }),
      prisma.company.findUniqueOrThrow({
        where: { slug: "harbor-retail" },
        select: { id: true },
      }),
    ]);
    northstarId = northstar.id;
    harborId = harbor.id;
  }, 30_000);

  afterAll(async () => {
    activeCookieHeader = "";
    if (createdCustomerId) {
      await prisma.customer.deleteMany({ where: { id: createdCustomerId } });
    }
    await resetDemoData({ prisma });
    await disconnectPrisma();
  }, 30_000);

  it("checks system health, rejects unauthenticated requests, and rejects bad credentials", async () => {
    activeCookieHeader = "";

    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { status: string };
    expect(healthJson.status).toBe("ok");

    const unauthCustomers = await customersGet(
      new Request("http://localhost:3000/api/customers")
    );
    expect(unauthCustomers.status).toBe(401);

    const unauthAccounts = await accountingAccountsGet(
      new Request("http://localhost:3000/api/accounting/accounts")
    );
    expect(unauthAccounts.status).toBe(401);

    const badLogin = await authPost(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "admin@northstar.demo",
          password: "WrongPassword123",
        }),
      })
    );
    expect(badLogin.status).toBeGreaterThanOrEqual(400);
    expect(badLogin.status).toBeLessThan(500);
  });

  it("enforces ADMIN vs STAFF permissions and cross-tenant isolation with real session cookies", async () => {
    const staffCookie = await signInAs("staff@northstar.demo", "CoreBmsDemo!2026");
    activeCookieHeader = staffCookie;

    // STAFF can read operational customers
    const staffCustomers = await customersGet(
      new Request("http://localhost:3000/api/customers")
    );
    expect(staffCustomers.status).toBe(200);

    // STAFF cannot access accounting or create branches
    const staffAccounts = await accountingAccountsGet(
      new Request("http://localhost:3000/api/accounting/accounts")
    );
    expect(staffAccounts.status).toBe(403);

    const staffBranchCreate = await branchesPost(
      new Request(`http://localhost:3000/api/companies/${northstarId}/branches`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Unauthorized Branch", code: "UNAUTH" }),
      }),
      { params: Promise.resolve({ companyId: northstarId }) }
    );
    expect(staffBranchCreate.status).toBe(403);

    // ADMIN can access accounting and cannot access an unrelated tenant (Harbor Retail)
    const adminCookie = await signInAs("admin@northstar.demo", "CoreBmsDemo!2026");
    activeCookieHeader = adminCookie;

    const adminAccounts = await accountingAccountsGet(
      new Request("http://localhost:3000/api/accounting/accounts")
    );
    expect(adminAccounts.status).toBe(200);

    const crossTenantRes = await customersGet(
      new Request(`http://localhost:3000/api/customers?companyId=${harborId}`)
    );
    expect(crossTenantRes.status).toBe(403);
  });

  it("executes customer CRUD, rejects invalid input, and blocks duplicate SKU submissions", async () => {
    activeCookieHeader = await signInAs("admin@northstar.demo", "CoreBmsDemo!2026");

    // 1. Invalid customer input -> 400
    const invalidRes = await customersPost(
      new Request("http://localhost:3000/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "", email: "not-an-email" }),
      })
    );
    expect(invalidRes.status).toBe(400);

    // 2. Create customer -> 201
    const createRes = await customersPost(
      new Request("http://localhost:3000/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "BUSINESS",
          name: "E2E Horizon Builders",
          code: "E2E-CUST-01",
          email: "billing@horizon-e2e.example.com",
          paymentTerms: "Net 30",
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      customer: { id: string; name: string };
    };
    createdCustomerId = createdJson.customer.id;
    expect(createdJson.customer.name).toBe("E2E Horizon Builders");

    // 3. Read customer -> 200
    const getRes = await customerByIdGet(
      new Request(`http://localhost:3000/api/customers/${createdCustomerId}`),
      { params: Promise.resolve({ customerId: createdCustomerId }) }
    );
    expect(getRes.status).toBe(200);

    // 4. Update customer -> 200
    const patchRes = await customerByIdPatch(
      new Request(`http://localhost:3000/api/customers/${createdCustomerId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "BUSINESS",
          name: "E2E Horizon Builders Updated",
          code: "E2E-CUST-01",
          email: "billing@horizon-e2e.example.com",
          paymentTerms: "Net 45",
        }),
      }),
      { params: Promise.resolve({ customerId: createdCustomerId }) }
    );
    expect(patchRes.status).toBe(200);
    const patchedJson = (await patchRes.json()) as { customer: { name: string } };
    expect(patchedJson.customer.name).toBe("E2E Horizon Builders Updated");

    // 5. Duplicate product SKU -> 409
    const productsListRes = await productsGet(
      new Request("http://localhost:3000/api/products?pageSize=1")
    );
    expect(productsListRes.status).toBe(200);
    const productsJson = (await productsListRes.json()) as {
      items: Array<{ sku: string; unitId: string | null }>;
    };
    const existingProduct = productsJson.items[0]!;

    const dupProductRes = await productsPost(
      new Request("http://localhost:3000/api/products", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sku: existingProduct.sku,
          name: "Duplicate SKU Product",
          unitId: existingProduct.unitId,
          purchasePrice: 10,
          sellingPrice: 20,
        }),
      })
    );
    expect(dupProductRes.status).toBe(409);
  });
});

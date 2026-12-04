import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectPrisma, getPrismaClient } from "@/db/prisma";
import { getTrialBalanceReport } from "@/services/financial-reports.service";
import { resetDemoData } from "@/services/seed-reset.service";
import { SEED_COMPANIES, SEED_USERS, seedMultiTenantData } from "@/services/seed.service";

const prisma = getPrismaClient();

describe("PostgreSQL integration: Idempotent demo seed and safe reset", () => {
  const runId = randomUUID().slice(0, 8);
  let nonDemoCompanyId = "";
  let nonDemoUserId = "";

  beforeAll(async () => {
    await resetDemoData({ prisma });

    // Create a non-demo user and company to verify seed/reset never touch non-demo records.
    const user = await prisma.user.create({
      data: {
        email: `preserve-user-${runId}@example.test`,
        name: "Preserved User",
        emailVerified: true,
        role: "ADMIN",
      },
      select: { id: true },
    });
    nonDemoUserId = user.id;

    const company = await prisma.company.create({
      data: {
        slug: `preserve-co-${runId}`,
        name: "Preserved Company",
        createdById: nonDemoUserId,
      },
      select: { id: true },
    });
    nonDemoCompanyId = company.id;
  }, 30_000);

  afterAll(async () => {
    await resetDemoData({ prisma });
    if (nonDemoCompanyId) {
      await prisma.company.deleteMany({ where: { id: nonDemoCompanyId } });
    }
    if (nonDemoUserId) {
      await prisma.user.deleteMany({ where: { id: nonDemoUserId } });
    }
    await disconnectPrisma();
  }, 30_000);

  it("seeds all modules idempotently without overwriting user edits, reconciles GL, and resets safely", async () => {
    const first = await seedMultiTenantData({
      demoPassword: "CoreBmsDemo!2026",
      prisma,
    });

    expect(first.companiesEnsured).toBe(SEED_COMPANIES.length);
    expect(first.usersCreated).toBe(SEED_USERS.length);
    expect(first.usersExisting).toBe(0);
    expect(first.customersEnsured).toBeGreaterThanOrEqual(14);
    expect(first.suppliersEnsured).toBeGreaterThanOrEqual(14);
    expect(first.productsEnsured).toBeGreaterThanOrEqual(14);
    expect(first.stockMovementsEnsured).toBeGreaterThan(0);

    // Verify demo platform ADMIN account and ordinary STAFF account roles.
    const adminUser = await prisma.user.findUnique({
      where: { email: "admin@northstar.demo" },
      select: { id: true, role: true, isActive: true },
    });
    const staffUser = await prisma.user.findUnique({
      where: { email: "staff@northstar.demo" },
      select: { id: true, role: true, isActive: true },
    });
    expect(adminUser?.role).toBe("ADMIN");
    expect(adminUser?.isActive).toBe(true);
    expect(staffUser?.role).toBe("STAFF");

    // Verify Northstar Supply Co. trial balance is balanced (debits === credits).
    const northstar = await prisma.company.findUniqueOrThrow({
      where: { slug: "northstar-supply" },
      select: { id: true },
    });
    const trialBalance = await getTrialBalanceReport(adminUser!.id, northstar.id);
    expect(trialBalance.totals.isBalanced).toBe(true);
    expect(trialBalance.totals.endingDebit).toBe(trialBalance.totals.endingCredit);
    expect(trialBalance.totals.endingDebit).toBeGreaterThan(0);

    // Simulate user edits on seeded records.
    const editedCustomer = await prisma.customer.findFirstOrThrow({
      where: { companyId: northstar.id },
      orderBy: { code: "asc" },
    });
    await prisma.customer.update({
      where: { id: editedCustomer.id },
      data: { phone: "+1-312-555-9999" },
    });

    const editedProduct = await prisma.product.findFirstOrThrow({
      where: { companyId: northstar.id },
      orderBy: { sku: "asc" },
    });
    await prisma.product.update({
      where: { id: editedProduct.id },
      data: { sellingPrice: "999.99" },
    });

    await prisma.company.update({
      where: { id: northstar.id },
      data: { industry: "Custom Edited Industry" },
    });

    const beforeCounts = {
      customers: await prisma.customer.count({ where: { companyId: northstar.id } }),
      suppliers: await prisma.supplier.count({ where: { companyId: northstar.id } }),
      products: await prisma.product.count({ where: { companyId: northstar.id } }),
      invoices: await prisma.salesInvoice.count({ where: { companyId: northstar.id } }),
      journals: await prisma.journalEntry.count({ where: { companyId: northstar.id } }),
    };

    // Rerun seed: must not duplicate records or overwrite user edits.
    const second = await seedMultiTenantData({
      demoPassword: "CoreBmsDemo!2026",
      prisma,
    });

    expect(second.usersCreated).toBe(0);
    expect(second.usersExisting).toBe(SEED_USERS.length);
    expect(second.stockMovementsEnsured).toBe(0);

    const afterCounts = {
      customers: await prisma.customer.count({ where: { companyId: northstar.id } }),
      suppliers: await prisma.supplier.count({ where: { companyId: northstar.id } }),
      products: await prisma.product.count({ where: { companyId: northstar.id } }),
      invoices: await prisma.salesInvoice.count({ where: { companyId: northstar.id } }),
      journals: await prisma.journalEntry.count({ where: { companyId: northstar.id } }),
    };
    expect(afterCounts).toEqual(beforeCounts);

    const reloadedCustomer = await prisma.customer.findUniqueOrThrow({
      where: { id: editedCustomer.id },
    });
    const reloadedProduct = await prisma.product.findUniqueOrThrow({
      where: { id: editedProduct.id },
    });
    const reloadedCompany = await prisma.company.findUniqueOrThrow({
      where: { id: northstar.id },
    });

    expect(reloadedCustomer.phone).toBe("+1-312-555-9999");
    expect(Number(reloadedProduct.sellingPrice)).toBe(999.99);
    expect(reloadedCompany.industry).toBe("Custom Edited Industry");

    // Reset demo data and verify non-demo records remain intact.
    const resetSummary = await resetDemoData({ prisma });
    expect(resetSummary.companiesDeleted).toBe(SEED_COMPANIES.length);
    expect(resetSummary.usersDeleted).toBe(SEED_USERS.length);

    const preservedCo = await prisma.company.findUnique({
      where: { id: nonDemoCompanyId },
    });
    const preservedUser = await prisma.user.findUnique({
      where: { id: nonDemoUserId },
    });
    expect(preservedCo).not.toBeNull();
    expect(preservedUser).not.toBeNull();
  }, 45_000);
});

import { loadEnvConfig } from "@next/env";
import { disconnectPrisma } from "@/db/prisma";
import { sanitizeDiagnosticMessage } from "@/services/admin-bootstrap.service";
import { SEED_USERS, seedMultiTenantData } from "@/services/seed.service";

export async function runSeedDemoCli(): Promise<number> {
  loadEnvConfig(process.cwd());

  const envPassword = process.env.SEED_DEMO_PASSWORD?.trim();
  const isProduction = process.env.NODE_ENV === "production";

  if (!envPassword && isProduction) {
    console.error(
      "Error: SEED_DEMO_PASSWORD is required when seeding demo data in production."
    );
    return 1;
  }

  const demoPassword = envPassword || "CoreBmsDemo!2026";

  try {
    const summary = await seedMultiTenantData({ demoPassword });
    console.log("Multi-tenant BMS seed completed:");
    console.log(`  Companies ensured:   ${summary.companiesEnsured}`);
    console.log(`  Branches ensured:    ${summary.branchesEnsured}`);
    console.log(`  Demo users created:  ${summary.usersCreated}`);
    console.log(`  Demo users existing: ${summary.usersExisting}`);
    console.log(`  Memberships synced:  ${summary.membershipsEnsured}`);
    console.log(`  Customers ensured:   ${summary.customersEnsured}`);
    console.log(`  Suppliers ensured:   ${summary.suppliersEnsured}`);
    console.log(`  Products ensured:    ${summary.productsEnsured}`);
    console.log(`  Stock balances:      ${summary.stockBalancesEnsured}`);
    console.log(`  Stock movements:     ${summary.stockMovementsEnsured}`);
    console.log(`  Demo accounts:       ${SEED_USERS.map((u) => u.email).join(", ")}`);
    return 0;
  } catch (error) {
    const message =
      error instanceof Error
        ? sanitizeDiagnosticMessage(error.message)
        : "Unknown seed error";
    console.error(`Error: ${message}`);
    return 1;
  } finally {
    await disconnectPrisma();
  }
}

import { loadEnvConfig } from "@next/env";
import { disconnectPrisma } from "@/db/prisma";
import { sanitizeDiagnosticMessage } from "@/services/admin-bootstrap.service";
import { resetDemoData } from "@/services/seed-reset.service";

export async function runResetDemoCli(argv = process.argv.slice(2)): Promise<number> {
  loadEnvConfig(process.cwd());

  if (process.env.NODE_ENV === "production") {
    console.error(
      "Error: Demo data reset is disabled in production (NODE_ENV=production)."
    );
    return 1;
  }

  const confirmed =
    argv.includes("--confirm") || process.env.CONFIRM_DEMO_RESET === "true";

  if (!confirmed) {
    console.error(
      "Refusing to reset demo data without explicit confirmation.\n" +
        "Run: npm run db:seed:reset -- --confirm"
    );
    return 1;
  }

  try {
    const summary = await resetDemoData();
    console.log("Demo data reset completed:");
    console.log(`  Demo companies deleted: ${summary.companiesDeleted}`);
    console.log(`  Demo users deleted:     ${summary.usersDeleted}`);
    return 0;
  } catch (error) {
    const message =
      error instanceof Error
        ? sanitizeDiagnosticMessage(error.message)
        : "Unknown reset error";
    console.error(`Error: ${message}`);
    return 1;
  } finally {
    await disconnectPrisma();
  }
}

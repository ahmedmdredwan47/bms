import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { vi } from "vitest";

// Load isolated test environment variables before any test module imports Prisma or env helpers.
const envTestPath = path.resolve(process.cwd(), ".env.test");
if (fs.existsSync(envTestPath)) {
  dotenv.config({ path: envTestPath, override: true });
}

// Guard against accidentally running integration/E2E tests against a development or production DB.
const dbUrl = process.env.DATABASE_URL;
if (dbUrl && process.env.ALLOW_NON_TEST_DB_FOR_TESTS !== "true") {
  let dbName = "";
  try {
    dbName = new URL(dbUrl).pathname.replace(/^\//, "");
  } catch {
    // Ignore malformed URLs in unit tests that mock env/db.
  }
  if (dbName && !dbName.endsWith("_test")) {
    throw new Error(
      `Refusing to run tests against non-test database "${dbName}". ` +
        `Configure DATABASE_URL in .env.test to point to an isolated *_test database (e.g. core_bms_test).`
    );
  }
}

// Allow importing server-only modules inside Vitest unit and route tests.
vi.mock("server-only", () => ({}));

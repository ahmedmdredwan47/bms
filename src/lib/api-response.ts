import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { TenantAuthorizationError } from "@/lib/auth/tenant";
import { EnvConfigurationError } from "@/lib/env";
import { logEvent } from "@/lib/logger";
import { CompanyServiceError } from "@/services/company.service";
import { CommercialServiceError } from "@/services/commercial.shared";
import { AccountingServiceError } from "@/services/accounting.shared";
import { InventoryServiceError } from "@/services/inventory.service";
import { CatalogServiceError } from "@/services/master-data.shared";
import { ProfileServiceError } from "@/services/profile.service";
import { RegistrationError } from "@/services/registration.service";
import { EnvValidationError } from "@/validation/env.schema";

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function resolveRequestedCompanyId(request: Request): string | undefined {
  const headerCompanyId = request.headers.get("x-company-id")?.trim();
  if (headerCompanyId) {
    return headerCompanyId;
  }

  try {
    const url = new URL(request.url);
    const paramCompanyId = url.searchParams.get("companyId")?.trim();
    return paramCompanyId || undefined;
  } catch {
    return undefined;
  }
}

export function extractQueryParams(request: Request): Record<string, string> {
  const url = new URL(request.url);
  const result: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

export function handleApiError(error: unknown, logContext: string): NextResponse {
  unstable_rethrow(error);

  if (
    error instanceof TenantAuthorizationError ||
    error instanceof CompanyServiceError ||
    error instanceof CommercialServiceError ||
    error instanceof AccountingServiceError ||
    error instanceof InventoryServiceError ||
    error instanceof CatalogServiceError ||
    error instanceof RegistrationError ||
    error instanceof ProfileServiceError
  ) {
    const issues = "issues" in error ? error.issues : undefined;
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        ...(issues ? { issues } : {}),
      },
      { status: error.status }
    );
  }

  if (error instanceof EnvConfigurationError || error instanceof EnvValidationError) {
    return NextResponse.json(
      { error: "Platform service is not configured", code: "SERVICE_UNCONFIGURED" },
      { status: 503 }
    );
  }

  if (isDatabaseUnavailableError(error)) {
    logEvent("error", logContext, "Database connectivity failure", {
      reason: error instanceof Error ? error.message : "Unknown database error",
    });

    return NextResponse.json(
      {
        error: "Database service is temporarily unavailable",
        code: "DATABASE_UNAVAILABLE",
      },
      { status: 503 }
    );
  }

  logEvent("error", logContext, "Unexpected route error", {
    reason: error instanceof Error ? error.message : "Unknown error",
  });

  return NextResponse.json(
    { error: "Internal server error", code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}

const DB_UNAVAILABLE_CODES = new Set([
  "P1001",
  "P1002",
  "P1008",
  "P1017",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENOTFOUND",
  "ECONNRESET",
]);

function isDatabaseUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const err = error as { name?: unknown; code?: unknown; message?: unknown };
  if (err.name === "PrismaClientInitializationError") {
    return true;
  }
  if (typeof err.code === "string" && DB_UNAVAILABLE_CODES.has(err.code)) {
    return true;
  }
  if (typeof err.message === "string") {
    const msg = err.message.toLowerCase();
    return (
      msg.includes("connection terminated due to connection timeout") ||
      msg.includes("timeout exceeded when trying to connect") ||
      msg.includes("can't reach database server")
    );
  }
  return false;
}

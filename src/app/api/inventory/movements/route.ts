import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { listStockMovements } from "@/services/inventory.service";
import type { StockMovementQueryInput } from "@/validation/inventory.schema";

export async function GET(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      requestedCompanyId
    );
    const query = extractQueryParams(request) as StockMovementQueryInput;
    const result = await listStockMovements(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/inventory/movements GET");
  }
}

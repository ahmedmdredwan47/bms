import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { recordStockAdjustment } from "@/services/inventory.service";
import type { StockAdjustmentInput } from "@/validation/inventory.schema";

export async function POST(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "inventory:adjust",
      requestedCompanyId
    );
    const body = (await parseJsonBody(request)) as StockAdjustmentInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const result = await recordStockAdjustment(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/inventory/adjustments POST");
  }
}

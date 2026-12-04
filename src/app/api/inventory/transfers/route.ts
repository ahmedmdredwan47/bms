import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createStockTransfer, listStockTransfers } from "@/services/inventory.service";
import type {
  StockTransferInput,
  StockTransferQueryInput,
} from "@/validation/inventory.schema";

export async function GET(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      requestedCompanyId
    );
    const query = extractQueryParams(request) as StockTransferQueryInput;
    const result = await listStockTransfers(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/inventory/transfers GET");
  }
}

export async function POST(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "inventory:transfer",
      requestedCompanyId
    );
    const body = (await parseJsonBody(request)) as StockTransferInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const transfer = await createStockTransfer(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ transfer }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/inventory/transfers POST");
  }
}

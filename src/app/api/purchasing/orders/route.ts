import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createPurchaseOrder, listPurchaseOrders } from "@/services/purchasing.service";
import type {
  PurchaseOrderInput,
  PurchaseOrderQueryInput,
} from "@/validation/purchasing.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as PurchaseOrderQueryInput;
    const result = await listPurchaseOrders(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/purchasing/orders GET");
  }
}

export async function POST(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as PurchaseOrderInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const purchaseOrder = await createPurchaseOrder(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ purchaseOrder }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/purchasing/orders POST");
  }
}

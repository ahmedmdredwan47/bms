import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getPurchaseOrderById, updatePurchaseOrder } from "@/services/purchasing.service";
import type { PurchaseOrderInput } from "@/validation/purchasing.schema";

export async function GET(
  request: Request,
  context: { params: Promise<{ purchaseOrderId: string }> }
) {
  try {
    const { purchaseOrderId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const purchaseOrder = await getPurchaseOrderById(
      session.user.id,
      membership.companyId,
      purchaseOrderId
    );
    return NextResponse.json({ purchaseOrder });
  } catch (error) {
    return handleApiError(error, "api/purchasing/orders/[purchaseOrderId] GET");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ purchaseOrderId: string }> }
) {
  try {
    const { purchaseOrderId } = await context.params;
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

    const purchaseOrder = await updatePurchaseOrder(
      session.user.id,
      membership.companyId,
      purchaseOrderId,
      body
    );
    return NextResponse.json({ purchaseOrder });
  } catch (error) {
    return handleApiError(error, "api/purchasing/orders/[purchaseOrderId] PATCH");
  }
}

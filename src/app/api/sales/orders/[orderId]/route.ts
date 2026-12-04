import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getSalesOrderById, updateSalesOrder } from "@/services/sales.service";
import type { SalesOrderInput } from "@/validation/sales.schema";

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const order = await getSalesOrderById(session.user.id, membership.companyId, orderId);
    return NextResponse.json({ order });
  } catch (error) {
    return handleApiError(error, "api/sales/orders/[orderId] GET");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as SalesOrderInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const order = await updateSalesOrder(
      session.user.id,
      membership.companyId,
      orderId,
      body
    );
    return NextResponse.json({ order });
  } catch (error) {
    return handleApiError(error, "api/sales/orders/[orderId] PATCH");
  }
}

import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { actOnSalesOrder } from "@/services/sales.service";
import type { SalesOrderActionInput } from "@/validation/sales.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:approve",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as SalesOrderActionInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const order = await actOnSalesOrder(
      session.user.id,
      membership.companyId,
      orderId,
      body
    );
    return NextResponse.json({ order });
  } catch (error) {
    return handleApiError(error, "api/sales/orders/[orderId]/approve POST");
  }
}

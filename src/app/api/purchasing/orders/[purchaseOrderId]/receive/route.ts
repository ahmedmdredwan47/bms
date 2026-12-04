import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { receivePurchaseOrderGoods } from "@/services/purchasing.service";
import type { ReceivePurchaseGoodsInput } from "@/validation/purchasing.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ purchaseOrderId: string }> }
) {
  try {
    const { purchaseOrderId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:approve",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as ReceivePurchaseGoodsInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const purchaseOrder = await receivePurchaseOrderGoods(
      session.user.id,
      membership.companyId,
      purchaseOrderId,
      body
    );
    return NextResponse.json({ purchaseOrder }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/purchasing/orders/[purchaseOrderId]/receive POST");
  }
}

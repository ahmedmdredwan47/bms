import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { generateSupplierBillFromPurchaseOrder } from "@/services/purchasing.service";
import type { GenerateSupplierBillFromPoInput } from "@/validation/purchasing.schema";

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
    const body = (await parseJsonBody(request)) as GenerateSupplierBillFromPoInput | null;

    const bill = await generateSupplierBillFromPurchaseOrder(
      session.user.id,
      membership.companyId,
      purchaseOrderId,
      body ?? {}
    );
    return NextResponse.json({ bill }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/purchasing/orders/[purchaseOrderId]/bill POST");
  }
}

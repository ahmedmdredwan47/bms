import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { listPurchaseReceipts } from "@/services/purchasing.service";
import type { PurchaseReceiptQueryInput } from "@/validation/purchasing.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as PurchaseReceiptQueryInput;
    const result = await listPurchaseReceipts(
      session.user.id,
      membership.companyId,
      query
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/purchasing/receipts GET");
  }
}

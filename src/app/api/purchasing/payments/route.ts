import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { listSupplierPayments } from "@/services/purchasing.service";
import type { SupplierPaymentQueryInput } from "@/validation/purchasing.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as SupplierPaymentQueryInput;
    const result = await listSupplierPayments(
      session.user.id,
      membership.companyId,
      query
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/purchasing/payments GET");
  }
}

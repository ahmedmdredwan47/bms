import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { listCustomerPayments } from "@/services/sales.service";
import type { CustomerPaymentQueryInput } from "@/validation/sales.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as CustomerPaymentQueryInput;
    const result = await listCustomerPayments(
      session.user.id,
      membership.companyId,
      query
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/sales/payments GET");
  }
}

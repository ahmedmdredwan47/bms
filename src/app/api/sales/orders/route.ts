import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createSalesOrder, listSalesOrders } from "@/services/sales.service";
import type { SalesOrderInput, SalesOrderQueryInput } from "@/validation/sales.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as SalesOrderQueryInput;
    const result = await listSalesOrders(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/sales/orders GET");
  }
}

export async function POST(request: Request) {
  try {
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

    const order = await createSalesOrder(session.user.id, membership.companyId, body);
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/sales/orders POST");
  }
}

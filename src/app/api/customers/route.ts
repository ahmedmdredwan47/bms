import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createCustomer, listCustomers } from "@/services/customer.service";
import type {
  CustomerListQueryInput,
  CustomerMutationInput,
} from "@/validation/customer.schema";

export async function GET(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      requestedCompanyId
    );
    const query = extractQueryParams(request) as CustomerListQueryInput;
    const result = await listCustomers(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/customers GET");
  }
}

export async function POST(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      requestedCompanyId
    );
    const body = (await parseJsonBody(request)) as CustomerMutationInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const customer = await createCustomer(session.user.id, membership.companyId, body);
    return NextResponse.json({ customer }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/customers POST");
  }
}

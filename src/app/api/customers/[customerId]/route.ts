import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getCustomerById, updateCustomer } from "@/services/customer.service";
import type { CustomerMutationInput } from "@/validation/customer.schema";

export async function GET(
  request: Request,
  context: { params: Promise<{ customerId: string }> }
) {
  try {
    const { customerId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const customer = await getCustomerById(
      session.user.id,
      membership.companyId,
      customerId
    );
    return NextResponse.json({ customer });
  } catch (error) {
    return handleApiError(error, "api/customers/[customerId] GET");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ customerId: string }> }
) {
  try {
    const { customerId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as CustomerMutationInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const customer = await updateCustomer(
      session.user.id,
      membership.companyId,
      customerId,
      body
    );
    return NextResponse.json({ customer });
  } catch (error) {
    return handleApiError(error, "api/customers/[customerId] PATCH");
  }
}

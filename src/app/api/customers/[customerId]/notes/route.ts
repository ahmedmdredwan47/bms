import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { addCustomerNote } from "@/services/customer.service";
import type { CreateCustomerNoteInput } from "@/validation/customer.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ customerId: string }> }
) {
  try {
    const { customerId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as CreateCustomerNoteInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const note = await addCustomerNote(
      session.user.id,
      membership.companyId,
      customerId,
      body
    );
    return NextResponse.json({ note }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/customers/[customerId]/notes POST");
  }
}

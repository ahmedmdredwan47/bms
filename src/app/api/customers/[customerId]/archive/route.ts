import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { setCustomerArchiveState } from "@/services/customer.service";
import type { ArchiveToggleInput } from "@/validation/common.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ customerId: string }> }
) {
  try {
    const { customerId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:archive",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as ArchiveToggleInput | null;
    const customer = await setCustomerArchiveState(
      session.user.id,
      membership.companyId,
      customerId,
      body && typeof body === "object" ? body : { archived: true }
    );
    return NextResponse.json({ customer });
  } catch (error) {
    return handleApiError(error, "api/customers/[customerId]/archive POST");
  }
}

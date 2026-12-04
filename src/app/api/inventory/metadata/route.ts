import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getInventoryFormMetadata } from "@/services/inventory.service";

export async function GET(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      requestedCompanyId
    );
    const metadata = await getInventoryFormMetadata(
      session.user.id,
      membership.companyId
    );
    return NextResponse.json(metadata);
  } catch (error) {
    return handleApiError(error, "api/inventory/metadata GET");
  }
}

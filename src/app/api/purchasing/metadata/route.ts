import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getPurchasingFormMetadata } from "@/services/purchasing.service";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const metadata = await getPurchasingFormMetadata(
      session.user.id,
      membership.companyId
    );
    return NextResponse.json(metadata);
  } catch (error) {
    return handleApiError(error, "api/purchasing/metadata GET");
  }
}

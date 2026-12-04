import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { setSupplierArchiveState } from "@/services/supplier.service";
import type { ArchiveToggleInput } from "@/validation/common.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ supplierId: string }> }
) {
  try {
    const { supplierId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:archive",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as ArchiveToggleInput | null;
    const supplier = await setSupplierArchiveState(
      session.user.id,
      membership.companyId,
      supplierId,
      body && typeof body === "object" ? body : { archived: true }
    );
    return NextResponse.json({ supplier });
  } catch (error) {
    return handleApiError(error, "api/suppliers/[supplierId]/archive POST");
  }
}

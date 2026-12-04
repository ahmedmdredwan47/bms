import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getSupplierById, updateSupplier } from "@/services/supplier.service";
import type { SupplierMutationInput } from "@/validation/supplier.schema";

export async function GET(
  request: Request,
  context: { params: Promise<{ supplierId: string }> }
) {
  try {
    const { supplierId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const supplier = await getSupplierById(
      session.user.id,
      membership.companyId,
      supplierId
    );
    return NextResponse.json({ supplier });
  } catch (error) {
    return handleApiError(error, "api/suppliers/[supplierId] GET");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ supplierId: string }> }
) {
  try {
    const { supplierId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as SupplierMutationInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const supplier = await updateSupplier(
      session.user.id,
      membership.companyId,
      supplierId,
      body
    );
    return NextResponse.json({ supplier });
  } catch (error) {
    return handleApiError(error, "api/suppliers/[supplierId] PATCH");
  }
}

import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { setProductArchiveState } from "@/services/product.service";
import type { ArchiveToggleInput } from "@/validation/common.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ productId: string }> }
) {
  try {
    const { productId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:archive",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as ArchiveToggleInput | null;
    const product = await setProductArchiveState(
      session.user.id,
      membership.companyId,
      productId,
      body && typeof body === "object" ? body : { archived: true }
    );
    return NextResponse.json({ product });
  } catch (error) {
    return handleApiError(error, "api/products/[productId]/archive POST");
  }
}

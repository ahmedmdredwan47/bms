import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getProductById, updateProduct } from "@/services/product.service";
import type { ProductMutationInput } from "@/validation/product.schema";

export async function GET(
  request: Request,
  context: { params: Promise<{ productId: string }> }
) {
  try {
    const { productId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const product = await getProductById(
      session.user.id,
      membership.companyId,
      productId
    );
    return NextResponse.json({ product });
  } catch (error) {
    return handleApiError(error, "api/products/[productId] GET");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ productId: string }> }
) {
  try {
    const { productId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as ProductMutationInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const product = await updateProduct(
      session.user.id,
      membership.companyId,
      productId,
      body
    );
    return NextResponse.json({ product });
  } catch (error) {
    return handleApiError(error, "api/products/[productId] PATCH");
  }
}

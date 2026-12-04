import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createProduct, listProducts } from "@/services/product.service";
import type {
  ProductListQueryInput,
  ProductMutationInput,
} from "@/validation/product.schema";

export async function GET(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      requestedCompanyId
    );
    const query = extractQueryParams(request) as ProductListQueryInput;
    const result = await listProducts(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/products GET");
  }
}

export async function POST(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      requestedCompanyId
    );
    const body = (await parseJsonBody(request)) as ProductMutationInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const product = await createProduct(session.user.id, membership.companyId, body);
    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/products POST");
  }
}

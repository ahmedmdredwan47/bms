import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createProductCategory } from "@/services/product.service";

export async function POST(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      resolveRequestedCompanyId(request)
    );
    const body = await parseJsonBody(request);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const category = await createProductCategory(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/products/categories POST");
  }
}

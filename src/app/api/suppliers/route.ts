import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createSupplier, listSuppliers } from "@/services/supplier.service";
import type {
  SupplierListQueryInput,
  SupplierMutationInput,
} from "@/validation/supplier.schema";

export async function GET(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      requestedCompanyId
    );
    const query = extractQueryParams(request) as SupplierListQueryInput;
    const result = await listSuppliers(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/suppliers GET");
  }
}

export async function POST(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "operations:write",
      requestedCompanyId
    );
    const body = (await parseJsonBody(request)) as SupplierMutationInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const supplier = await createSupplier(session.user.id, membership.companyId, body);
    return NextResponse.json({ supplier }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/suppliers POST");
  }
}

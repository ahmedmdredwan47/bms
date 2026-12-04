import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import {
  createDirectSupplierBill,
  listSupplierBills,
} from "@/services/purchasing.service";
import type {
  DirectSupplierBillInput,
  SupplierBillQueryInput,
} from "@/validation/purchasing.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as SupplierBillQueryInput;
    const result = await listSupplierBills(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/purchasing/bills GET");
  }
}

export async function POST(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "operations:approve",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as DirectSupplierBillInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const bill = await createDirectSupplierBill(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ bill }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/purchasing/bills POST");
  }
}

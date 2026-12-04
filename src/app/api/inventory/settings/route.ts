import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { updateInventorySettings } from "@/services/inventory.service";
import type { InventorySettingsInput } from "@/validation/inventory.schema";

export async function PATCH(request: Request) {
  try {
    const requestedCompanyId = resolveRequestedCompanyId(request);
    const { session, membership } = await requireApiCompanyPermission(
      "company:update",
      requestedCompanyId
    );
    const body = (await parseJsonBody(request)) as InventorySettingsInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const result = await updateInventorySettings(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/inventory/settings PATCH");
  }
}

import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { removeCompanyMember, updateCompanyMember } from "@/services/company.service";
import type { UpdateMembershipInput } from "@/validation/company.schema";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ companyId: string; membershipId: string }> }
) {
  try {
    const { companyId, membershipId } = await context.params;
    const { session } = await requireApiCompanyPermission(
      "member:update_role",
      companyId
    );
    const body = (await parseJsonBody(request)) as UpdateMembershipInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const updated = await updateCompanyMember(
      session.user.id,
      companyId,
      membershipId,
      body
    );
    return NextResponse.json({ membership: updated });
  } catch (error) {
    return handleApiError(
      error,
      "api/companies/[companyId]/members/[membershipId] PATCH"
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ companyId: string; membershipId: string }> }
) {
  try {
    const { companyId, membershipId } = await context.params;
    const { session } = await requireApiCompanyPermission("member:remove", companyId);
    await removeCompanyMember(session.user.id, companyId, membershipId);
    return NextResponse.json({ removed: true });
  } catch (error) {
    return handleApiError(
      error,
      "api/companies/[companyId]/members/[membershipId] DELETE"
    );
  }
}

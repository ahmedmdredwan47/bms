import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { revokeCompanyInvitation } from "@/services/company.service";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ companyId: string; invitationId: string }> }
) {
  try {
    const { companyId, invitationId } = await context.params;
    const { session } = await requireApiCompanyPermission("member:invite", companyId);
    await revokeCompanyInvitation(session.user.id, companyId, invitationId);
    return NextResponse.json({ revoked: true });
  } catch (error) {
    return handleApiError(
      error,
      "api/companies/[companyId]/invitations/[invitationId] DELETE"
    );
  }
}

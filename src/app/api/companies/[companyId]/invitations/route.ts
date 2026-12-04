import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { createCompanyInvitation } from "@/services/company.service";
import type { InviteMemberInput } from "@/validation/company.schema";

export async function POST(
  request: Request,
  context: { params: Promise<{ companyId: string }> }
) {
  try {
    const { companyId } = await context.params;
    const { session } = await requireApiCompanyPermission("member:invite", companyId);
    const body = (await parseJsonBody(request)) as InviteMemberInput | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const created = await createCompanyInvitation(session.user.id, companyId, body);
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/companies/[companyId]/invitations POST");
  }
}

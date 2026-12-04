import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { getJournalEntryById } from "@/services/accounting.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ entryId: string }> }
) {
  try {
    const { entryId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const entry = await getJournalEntryById(
      session.user.id,
      membership.companyId,
      entryId
    );
    return NextResponse.json({ entry });
  } catch (error) {
    return handleApiError(error, "api/accounting/journals/[entryId] GET");
  }
}

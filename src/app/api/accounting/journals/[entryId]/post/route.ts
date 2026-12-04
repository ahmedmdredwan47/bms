import { NextResponse } from "next/server";
import { handleApiError, resolveRequestedCompanyId } from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { postDraftJournalEntry } from "@/services/accounting.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ entryId: string }> }
) {
  try {
    const { entryId } = await context.params;
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:post",
      resolveRequestedCompanyId(request)
    );
    const entry = await postDraftJournalEntry(
      session.user.id,
      membership.companyId,
      entryId
    );
    return NextResponse.json({ entry });
  } catch (error) {
    return handleApiError(error, "api/accounting/journals/[entryId]/post POST");
  }
}

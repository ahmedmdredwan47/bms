import { NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import { reverseJournalEntry } from "@/services/accounting.service";
import type { ReverseJournalEntryInput } from "@/validation/accounting.schema";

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
    const body = (await parseJsonBody(request)) as ReverseJournalEntryInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const reversal = await reverseJournalEntry(
      session.user.id,
      membership.companyId,
      entryId,
      body
    );
    return NextResponse.json({ entry: reversal }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/accounting/journals/[entryId]/reverse POST");
  }
}

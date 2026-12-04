import { NextResponse } from "next/server";
import {
  extractQueryParams,
  handleApiError,
  parseJsonBody,
  resolveRequestedCompanyId,
} from "@/lib/api-response";
import { requireApiCompanyPermission } from "@/lib/auth/tenant";
import {
  createManualJournalEntry,
  listJournalEntries,
} from "@/services/accounting.service";
import type {
  JournalEntryQueryInput,
  ManualJournalEntryInput,
} from "@/validation/accounting.schema";

export async function GET(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:read",
      resolveRequestedCompanyId(request)
    );
    const query = extractQueryParams(request) as Partial<JournalEntryQueryInput>;
    const result = await listJournalEntries(session.user.id, membership.companyId, query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/accounting/journals GET");
  }
}

export async function POST(request: Request) {
  try {
    const { session, membership } = await requireApiCompanyPermission(
      "accounting:post",
      resolveRequestedCompanyId(request)
    );
    const body = (await parseJsonBody(request)) as ManualJournalEntryInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }
    const entry = await createManualJournalEntry(
      session.user.id,
      membership.companyId,
      body
    );
    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/accounting/journals POST");
  }
}

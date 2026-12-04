import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { requireApiSession } from "@/lib/auth/tenant";
import { switchActiveCompany } from "@/services/company.service";
import { switchCompanySchema } from "@/validation/company.schema";

export async function POST(request: Request) {
  try {
    const session = await requireApiSession();
    const body = await parseJsonBody(request);
    const parsed = switchCompanySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid company ID" },
        { status: 400 }
      );
    }

    const result = await switchActiveCompany(
      session.user.id,
      session.sessionId,
      parsed.data.companyId
    );

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/companies/active POST");
  }
}

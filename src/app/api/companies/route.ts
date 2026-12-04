import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { getUserWorkspaceContext, requireApiSession } from "@/lib/auth/tenant";
import { createCompanyWithOwner } from "@/services/company.service";
import type { CreateCompanyInput } from "@/validation/company.schema";

export async function GET() {
  try {
    const session = await requireApiSession();
    const workspace = await getUserWorkspaceContext(
      session.user.id,
      session.activeCompanyId,
      session.activeBranchId
    );
    return NextResponse.json(workspace);
  } catch (error) {
    return handleApiError(error, "api/companies GET");
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireApiSession();
    const body = (await parseJsonBody(request)) as CreateCompanyInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const created = await createCompanyWithOwner(session.user.id, body, {
      sessionId: session.sessionId,
    });

    return NextResponse.json(
      {
        company: {
          id: created.company.id,
          name: created.company.name,
          slug: created.company.slug,
          currency: created.company.currency,
          timezone: created.company.timezone,
        },
        branch: {
          id: created.branch.id,
          name: created.branch.name,
          code: created.branch.code,
        },
        role: created.membership.role,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, "api/companies POST");
  }
}

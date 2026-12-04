import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { requireApiSession } from "@/lib/auth/tenant";
import { checkRateLimit, rateLimitExceededResponse } from "@/lib/rate-limit";
import { acceptCompanyInvitationForUser } from "@/services/company.service";
import { acceptInvitationSchema } from "@/validation/company.schema";

export async function POST(request: Request) {
  const limit = checkRateLimit(request, {
    namespace: "invitations:accept",
    max: 15,
    windowSeconds: 60,
  });
  if (!limit.allowed) {
    return rateLimitExceededResponse(limit.retryAfterSeconds);
  }

  try {
    const session = await requireApiSession();
    const body = await parseJsonBody(request);
    const parsed = acceptInvitationSchema.safeParse(body);

    if (!parsed.success || (!parsed.data.token && !parsed.data.invitationId)) {
      return NextResponse.json(
        { error: "Provide an invitation ID or token", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const result = await acceptCompanyInvitationForUser(
      session.user.id,
      session.user.email,
      parsed.data,
      { sessionId: session.sessionId }
    );

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "api/invitations/accept POST");
  }
}

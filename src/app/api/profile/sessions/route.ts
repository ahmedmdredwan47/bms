import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireApiSession } from "@/lib/auth/tenant";
import {
  listUserSessions,
  revokeOtherUserSessions,
  revokeUserSessionById,
} from "@/services/profile.service";

export async function GET() {
  try {
    const session = await requireApiSession();
    const sessions = await listUserSessions(session.user.id, session.sessionId);
    return NextResponse.json({ sessions });
  } catch (error) {
    return handleApiError(error, "api/profile/sessions GET");
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope");
    const targetSessionId = searchParams.get("sessionId");

    if (scope === "others") {
      const revokedCount = await revokeOtherUserSessions(
        session.user.id,
        session.sessionId
      );
      return NextResponse.json({ revokedCount });
    }

    if (!targetSessionId) {
      return NextResponse.json(
        { error: "Specify sessionId or scope=others", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    await revokeUserSessionById(session.user.id, targetSessionId, session.sessionId);
    return NextResponse.json({ revoked: true });
  } catch (error) {
    return handleApiError(error, "api/profile/sessions DELETE");
  }
}

import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { requireApiSession } from "@/lib/auth/tenant";
import { changeUserPassword } from "@/services/profile.service";
import type { ChangePasswordInput } from "@/validation/auth.schema";

export async function POST(request: Request) {
  try {
    const session = await requireApiSession();
    const body = (await parseJsonBody(request)) as ChangePasswordInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    await changeUserPassword(session.user.id, request.headers, body);
    return NextResponse.json({ updated: true });
  } catch (error) {
    return handleApiError(error, "api/profile/password POST");
  }
}

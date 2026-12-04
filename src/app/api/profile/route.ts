import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { requireApiSession } from "@/lib/auth/tenant";
import { getUserProfile, updateUserProfile } from "@/services/profile.service";
import type { UpdateProfileInput } from "@/validation/auth.schema";

export async function GET() {
  try {
    const session = await requireApiSession();
    const profile = await getUserProfile(session.user.id);
    return NextResponse.json({ profile });
  } catch (error) {
    return handleApiError(error, "api/profile GET");
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireApiSession();
    const body = (await parseJsonBody(request)) as UpdateProfileInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const profile = await updateUserProfile(session.user.id, body);
    return NextResponse.json({ profile });
  } catch (error) {
    return handleApiError(error, "api/profile PATCH");
  }
}

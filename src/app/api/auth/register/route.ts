import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api-response";
import { getAuth } from "@/lib/auth/auth";
import { checkRateLimit, rateLimitExceededResponse } from "@/lib/rate-limit";
import { registerUserAccount } from "@/services/registration.service";
import type { SignUpInput } from "@/validation/auth.schema";

export async function POST(request: Request) {
  const limit = checkRateLimit(request, {
    namespace: "auth:register",
    max: 10,
    windowSeconds: 60,
  });
  if (!limit.allowed) {
    return rateLimitExceededResponse(limit.retryAfterSeconds);
  }

  try {
    const body = (await parseJsonBody(request)) as SignUpInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Request body must be valid JSON", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const result = await registerUserAccount(body);

    try {
      await getAuth().api.signInEmail({
        body: {
          email: result.user.email,
          password: String(body.password),
        },
        headers: request.headers,
      });
    } catch (signInError) {
      console.error("[api/auth/register] User created but auto sign-in failed:", {
        reason:
          signInError instanceof Error ? signInError.message : "Unknown sign-in error",
      });
    }

    return NextResponse.json(
      {
        user: result.user,
        acceptedCompanyId: result.acceptedCompanyId,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, "api/auth/register");
  }
}

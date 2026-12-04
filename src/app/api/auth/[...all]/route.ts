import { NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth/auth";
import { EnvConfigurationError } from "@/lib/env";
import { EnvValidationError } from "@/validation/env.schema";

async function authHandler(request: Request): Promise<Response> {
  try {
    return await getAuth().handler(request);
  } catch (error) {
    if (error instanceof EnvConfigurationError || error instanceof EnvValidationError) {
      return NextResponse.json(
        {
          error: "Authentication service is not configured",
        },
        { status: 503 }
      );
    }

    console.error("[api/auth] Unexpected authentication handler error:", {
      reason: error instanceof Error ? error.message : "Unknown auth error",
    });

    return NextResponse.json(
      {
        error: "Internal authentication error",
      },
      { status: 500 }
    );
  }
}

export const { GET, POST } = toNextJsHandler(authHandler);

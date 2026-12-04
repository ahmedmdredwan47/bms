import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth/auth";
import { isAuthConfigured } from "@/lib/env";
import { userRoleSchema, type UserRoleInput } from "@/validation/auth.schema";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRoleInput;
  isActive: boolean;
  image?: string | null;
  phone?: string | null;
  jobTitle?: string | null;
  timezone?: string;
}

export interface AuthenticatedSession {
  sessionId: string;
  expiresAt: Date;
  activeCompanyId: string | null;
  activeBranchId: string | null;
  user: AuthenticatedUser;
}

function normalizeUserRole(rawRole: unknown): UserRoleInput {
  const parsed = userRoleSchema.safeParse(rawRole);
  return parsed.success ? parsed.data : "STAFF";
}

function toOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

async function readSession(authoritative: boolean): Promise<AuthenticatedSession | null> {
  if (!isAuthConfigured()) {
    return null;
  }

  try {
    const result = await getAuth().api.getSession({
      headers: await headers(),
      query: authoritative ? { disableCookieCache: true } : undefined,
    });

    if (!result) {
      return null;
    }

    const isActive = result.user.isActive !== false;
    if (!isActive) {
      return null;
    }

    const rawUser = result.user as Record<string, unknown>;
    const rawSession = result.session as Record<string, unknown>;

    return {
      sessionId: result.session.id,
      expiresAt: result.session.expiresAt,
      activeCompanyId: toOptionalString(rawSession.activeCompanyId),
      activeBranchId: toOptionalString(rawSession.activeBranchId),
      user: {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        role: normalizeUserRole(result.user.role),
        isActive,
        image: toOptionalString(rawUser.image),
        phone: toOptionalString(rawUser.phone),
        jobTitle: toOptionalString(rawUser.jobTitle),
        timezone:
          typeof rawUser.timezone === "string" && rawUser.timezone.length > 0
            ? rawUser.timezone
            : "UTC",
      },
    };
  } catch (error) {
    console.error("[auth/session] Failed to resolve session:", {
      reason: error instanceof Error ? error.message : "Unknown session error",
    });
    return null;
  }
}

/**
 * Memoized session lookup for a React Server Component render pass.
 * Returns null when unauthenticated or when auth/database is not yet configured.
 */
export const getSession = cache(async (): Promise<AuthenticatedSession | null> => {
  return readSession(true);
});

/**
 * Authoritative non-redirecting session lookup for API Route Handlers.
 * Always bypasses cookie cache so revoked sessions or deactivated users fail immediately.
 */
export async function getApiSession(): Promise<AuthenticatedSession | null> {
  return readSession(true);
}

/**
 * Authoritative session guard for Server Components and Server Actions.
 * Bypasses cookie cache so revoked or deactivated accounts are rejected immediately.
 */
export async function requireSession(
  redirectTo = "/sign-in"
): Promise<AuthenticatedSession> {
  const session = await readSession(true);
  if (!session) {
    redirect(redirectTo);
  }
  return session;
}

export function hasRole(
  userRole: UserRoleInput,
  allowedRoles: readonly UserRoleInput[]
): boolean {
  return allowedRoles.includes(userRole);
}

/**
 * Role-based authorization guard for privileged Server Components and Server Actions.
 */
export async function requireRole(
  allowedRoles: readonly UserRoleInput[]
): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (!hasRole(session.user.role, allowedRoles)) {
    redirect("/");
  }
  return session;
}

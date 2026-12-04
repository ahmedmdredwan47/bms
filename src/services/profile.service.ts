import "server-only";

import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import { getAuth } from "@/lib/auth/auth";
import { isDemoUserEmail } from "@/lib/demo-accounts";
import {
  changePasswordSchema,
  updateProfileSchema,
  type ChangePasswordInput,
  type UpdateProfileInput,
} from "@/validation/auth.schema";

export type ProfileErrorCode =
  | "INVALID_INPUT"
  | "USER_NOT_FOUND"
  | "INVALID_CURRENT_PASSWORD"
  | "SESSION_NOT_FOUND"
  | "DEMO_ACCOUNT_PROTECTED";

export class ProfileServiceError extends Error {
  readonly code: ProfileErrorCode;
  readonly status: 400 | 403 | 404;
  readonly issues?: Record<string, string[]>;

  constructor(
    code: ProfileErrorCode,
    message: string,
    status: 400 | 403 | 404,
    issues?: Record<string, string[]>
  ) {
    super(message);
    this.name = "ProfileServiceError";
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

export interface UserProfileDTO {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  phone: string | null;
  jobTitle: string | null;
  timezone: string;
  role: "ADMIN" | "MANAGER" | "STAFF";
  isActive: boolean;
  createdAt: string;
}

export interface UserSessionDTO {
  id: string;
  isCurrent: boolean;
  ipAddress: string | null;
  userAgent: string | null;
  activeCompanyName: string | null;
  createdAt: string;
  expiresAt: string;
}

export async function getUserProfile(
  userId: string,
  prismaClient?: PrismaClient
): Promise<UserProfileDTO> {
  const prisma = prismaClient ?? getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      image: true,
      phone: true,
      jobTitle: true,
      timezone: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });

  if (!user) {
    throw new ProfileServiceError("USER_NOT_FOUND", "User account not found.", 404);
  }

  return {
    ...user,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
  prismaClient?: PrismaClient
): Promise<UserProfileDTO> {
  const parsed = updateProfileSchema.safeParse(input);
  if (!parsed.success) {
    throw new ProfileServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid profile details.",
      400,
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const data = parsed.data;
  const prisma = prismaClient ?? getPrismaClient();

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: {
        name: data.name,
        phone: data.phone,
        jobTitle: data.jobTitle,
        timezone: data.timezone,
        image: data.image,
      },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        image: true,
        phone: true,
        jobTitle: true,
        timezone: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "PROFILE_UPDATED",
        targetType: "User",
        targetId: userId,
        metadata: {
          timezone: user.timezone,
        },
      },
    });

    return user;
  });

  return {
    ...updated,
    createdAt: updated.createdAt.toISOString(),
  };
}

export async function changeUserPassword(
  userId: string,
  requestHeaders: Headers,
  input: ChangePasswordInput,
  prismaClient?: PrismaClient
): Promise<void> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    throw new ProfileServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid password update input.",
      400,
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const data = parsed.data;
  const prisma = prismaClient ?? getPrismaClient();

  const existingUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  if (isDemoUserEmail(existingUser?.email)) {
    throw new ProfileServiceError(
      "DEMO_ACCOUNT_PROTECTED",
      "Password changes are disabled for public demo accounts.",
      403
    );
  }

  try {
    await getAuth().api.changePassword({
      body: {
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
        revokeOtherSessions: data.revokeOtherSessions,
      },
      headers: requestHeaders,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to verify current password";
    throw new ProfileServiceError(
      "INVALID_CURRENT_PASSWORD",
      message.toLowerCase().includes("invalid")
        ? "Current password is incorrect."
        : message,
      400
    );
  }

  await prisma.auditLog.create({
    data: {
      actorUserId: userId,
      action: "PASSWORD_CHANGED",
      targetType: "User",
      targetId: userId,
      metadata: {
        revokeOtherSessions: data.revokeOtherSessions,
      },
    },
  });
}

export async function listUserSessions(
  userId: string,
  currentSessionId: string,
  prismaClient?: PrismaClient
): Promise<UserSessionDTO[]> {
  const prisma = prismaClient ?? getPrismaClient();
  const sessions = await prisma.session.findMany({
    where: {
      userId,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      createdAt: true,
      expiresAt: true,
      activeCompany: {
        select: { name: true },
      },
    },
  });

  return sessions.map((session) => ({
    id: session.id,
    isCurrent: session.id === currentSessionId,
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
    activeCompanyName: session.activeCompany?.name ?? null,
    createdAt: session.createdAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
  }));
}

export async function revokeUserSessionById(
  userId: string,
  targetSessionId: string,
  currentSessionId: string,
  prismaClient?: PrismaClient
): Promise<void> {
  if (targetSessionId === currentSessionId) {
    throw new ProfileServiceError(
      "INVALID_INPUT",
      "Use Sign out to end your current browser session.",
      400
    );
  }

  const prisma = prismaClient ?? getPrismaClient();
  const deleted = await prisma.session.deleteMany({
    where: {
      id: targetSessionId,
      userId,
    },
  });

  if (deleted.count === 0) {
    throw new ProfileServiceError(
      "SESSION_NOT_FOUND",
      "Session was not found for this account.",
      404
    );
  }
}

export async function revokeOtherUserSessions(
  userId: string,
  currentSessionId: string,
  prismaClient?: PrismaClient
): Promise<number> {
  const prisma = prismaClient ?? getPrismaClient();
  const deleted = await prisma.session.deleteMany({
    where: {
      userId,
      id: { not: currentSessionId },
    },
  });
  return deleted.count;
}

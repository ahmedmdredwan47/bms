import "server-only";

import { createHash } from "node:crypto";
import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import { getAuth } from "@/lib/auth/auth";
import { getServerEnv } from "@/lib/env";
import type { CompanyRole } from "@/lib/rbac";
import { signUpSchema, type SignUpInput } from "@/validation/auth.schema";

export type RegistrationErrorCode =
  | "INVALID_INPUT"
  | "SIGNUP_DISABLED"
  | "INVALID_INVITATION"
  | "INVITATION_EMAIL_MISMATCH"
  | "EMAIL_ALREADY_EXISTS";

export class RegistrationError extends Error {
  readonly code: RegistrationErrorCode;
  readonly status: 400 | 403 | 404 | 409;
  readonly issues?: Record<string, string[]>;

  constructor(
    code: RegistrationErrorCode,
    message: string,
    status: 400 | 403 | 404 | 409,
    issues?: Record<string, string[]>
  ) {
    super(message);
    this.name = "RegistrationError";
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

export interface RegisteredUserResult {
  user: {
    id: string;
    name: string;
    email: string;
    role: "STAFF";
    isActive: boolean;
  };
  acceptedCompanyId: string | null;
}

export interface RegistrationDependencies {
  prisma: PrismaClient;
  hashPassword: (password: string) => Promise<string>;
  allowPublicSignUp: () => boolean;
  now: () => Date;
}

export function hashInvitationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function defaultHashPassword(password: string): Promise<string> {
  const authContext = await getAuth().$context;
  return authContext.password.hash(password);
}

/**
 * Registers a new user securely using Better Auth's scrypt password hashing.
 * Enforces server-side Zod validation, prevents client role escalation, and
 * supports invitation-backed registration even when public sign-up is disabled.
 */
export async function registerUserAccount(
  input: SignUpInput,
  overrides?: Partial<RegistrationDependencies>
): Promise<RegisteredUserResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.flatten().fieldErrors;
    throw new RegistrationError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid registration details.",
      400,
      issues as Record<string, string[]>
    );
  }

  const validated = parsed.data;
  const prisma = overrides?.prisma ?? getPrismaClient();
  const hashPassword = overrides?.hashPassword ?? defaultHashPassword;
  const allowPublicSignUp =
    overrides?.allowPublicSignUp ?? (() => getServerEnv().AUTH_ALLOW_SIGNUP);
  const now = overrides?.now ?? (() => new Date());

  if (!validated.inviteToken && !allowPublicSignUp()) {
    throw new RegistrationError(
      "SIGNUP_DISABLED",
      "Public registration is disabled. Ask an organization owner or admin for an invitation link.",
      403
    );
  }

  const existingUser = await prisma.user.findFirst({
    where: { email: { equals: validated.email, mode: "insensitive" } },
    select: { id: true },
  });

  if (existingUser) {
    throw new RegistrationError(
      "EMAIL_ALREADY_EXISTS",
      "An account with this email address already exists.",
      409
    );
  }

  const passwordHash = await hashPassword(validated.password);
  const currentTime = now();

  try {
    return await prisma.$transaction(async (tx) => {
      let validInvitation: {
        id: string;
        companyId: string;
        branchId: string | null;
        email: string;
        role: CompanyRole;
        allBranches: boolean;
      } | null = null;

      if (validated.inviteToken) {
        const tokenHash = hashInvitationToken(validated.inviteToken);
        const invitation = await tx.companyInvitation.findUnique({
          where: { tokenHash },
          include: {
            company: { select: { id: true, isActive: true } },
          },
        });

        if (
          !invitation ||
          invitation.status !== "PENDING" ||
          invitation.expiresAt <= currentTime ||
          !invitation.company.isActive
        ) {
          throw new RegistrationError(
            "INVALID_INVITATION",
            "This company invitation is invalid or has expired.",
            400
          );
        }

        if (invitation.email.toLowerCase() !== validated.email) {
          throw new RegistrationError(
            "INVITATION_EMAIL_MISMATCH",
            "Registration email must match the invited email address.",
            403
          );
        }

        const claimResult = await tx.companyInvitation.updateMany({
          where: {
            id: invitation.id,
            status: "PENDING",
            expiresAt: { gt: currentTime },
          },
          data: {
            status: "ACCEPTED",
            acceptedAt: currentTime,
          },
        });

        if (claimResult.count !== 1) {
          throw new RegistrationError(
            "INVALID_INVITATION",
            "This invitation has already been claimed.",
            409
          );
        }

        validInvitation = {
          id: invitation.id,
          companyId: invitation.companyId,
          branchId: invitation.branchId,
          email: invitation.email,
          role: invitation.role,
          allBranches: invitation.allBranches,
        };
      }

      const createdUser = await tx.user.create({
        data: {
          name: validated.name,
          email: validated.email,
          emailVerified: Boolean(validInvitation),
          role: "STAFF",
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
        },
      });

      await tx.account.create({
        data: {
          userId: createdUser.id,
          providerId: "credential",
          accountId: createdUser.id,
          password: passwordHash,
        },
      });

      if (validInvitation) {
        const membership = await tx.companyMembership.create({
          data: {
            userId: createdUser.id,
            companyId: validInvitation.companyId,
            role: validInvitation.role,
            status: "ACTIVE",
            defaultBranchId: validInvitation.branchId,
            allBranches: validInvitation.allBranches,
            isDefault: true,
            joinedAt: currentTime,
          },
        });

        if (!validInvitation.allBranches && validInvitation.branchId) {
          await tx.membershipBranchAccess.create({
            data: {
              companyId: validInvitation.companyId,
              membershipId: membership.id,
              branchId: validInvitation.branchId,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            companyId: validInvitation.companyId,
            actorUserId: createdUser.id,
            action: "MEMBER_JOINED",
            targetType: "CompanyMembership",
            targetId: membership.id,
            metadata: {
              role: validInvitation.role,
              invitationId: validInvitation.id,
            },
          },
        });
      }

      return {
        user: {
          id: createdUser.id,
          name: createdUser.name,
          email: createdUser.email,
          role: "STAFF",
          isActive: createdUser.isActive,
        },
        acceptedCompanyId: validInvitation?.companyId ?? null,
      };
    });
  } catch (error) {
    if (error instanceof RegistrationError) {
      throw error;
    }
    if (isUniqueConstraintError(error)) {
      throw new RegistrationError(
        "EMAIL_ALREADY_EXISTS",
        "An account with this email address already exists.",
        409
      );
    }
    throw error;
  }
}

import "server-only";

import { AccountingServiceError } from "@/services/accounting.shared";
import { ensureCompanyAccountingSetupInTx } from "@/services/accounting-posting.service";

import { randomBytes } from "node:crypto";
import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import {
  canMemberAccessBranch,
  requireBranchInCompany,
  requireCompanyMembership,
  requireCompanyPermission,
  TenantAuthorizationError,
} from "@/lib/auth/tenant";
import {
  canAssignCompanyRole,
  canManageCompanyMember,
  hasCompanyPermission,
  type CompanyRole,
} from "@/lib/rbac";
import { isDemoCompanySlug, isDemoUserEmail } from "@/lib/demo-accounts";
import { hashInvitationToken } from "@/services/registration.service";
import { DEFAULT_PRODUCT_UNITS } from "@/services/product.service";
import {
  createBranchSchema,
  createCompanySchema,
  inviteMemberSchema,
  updateBranchSchema,
  updateCompanyProfileSchema,
  updateMembershipSchema,
  type CreateBranchInput,
  type CreateCompanyInput,
  type InviteMemberInput,
  type UpdateBranchInput,
  type UpdateCompanyProfileInput,
  type UpdateMembershipInput,
} from "@/validation/company.schema";

export type CompanyServiceErrorCode =
  | "INVALID_INPUT"
  | "SLUG_TAKEN"
  | "BRANCH_CODE_EXISTS"
  | "INVALID_BRANCH"
  | "CANNOT_DEACTIVATE_LAST_BRANCH"
  | "ALREADY_MEMBER"
  | "INVITATION_NOT_FOUND"
  | "INVITATION_EXPIRED"
  | "INVITATION_EMAIL_MISMATCH"
  | "MEMBER_NOT_FOUND"
  | "FORBIDDEN_ROLE_ESCALATION"
  | "LAST_OWNER_PROTECTED"
  | "DEMO_RECORD_PROTECTED";

export class CompanyServiceError extends Error {
  readonly code: CompanyServiceErrorCode;
  readonly status: 400 | 403 | 404 | 409;
  readonly issues?: Record<string, string[]>;

  constructor(
    code: CompanyServiceErrorCode,
    message: string,
    status: 400 | 403 | 404 | 409,
    issues?: Record<string, string[]>
  ) {
    super(message);
    this.name = "CompanyServiceError";
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

export interface CompanyMemberDTO {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: CompanyRole;
  status: "ACTIVE" | "SUSPENDED";
  jobTitle: string | null;
  defaultBranchId: string | null;
  allBranches: boolean;
  assignedBranchIds: string[];
  joinedAt: string;
}

export interface CompanyInvitationDTO {
  id: string;
  companyId: string;
  companyName: string;
  email: string;
  role: CompanyRole;
  branchId: string | null;
  branchName: string | null;
  allBranches: boolean;
  status: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
  expiresAt: string;
  createdAt: string;
}

export interface AuditLogDTO {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  createdAt: string;
  metadata: unknown;
}

export function slugifyCompanyName(name: string): string {
  const normalized = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 52);

  return normalized.length >= 2 ? normalized : "company";
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function resolveUniqueCompanySlug(
  prisma: PrismaClient,
  companyName: string,
  requestedSlug?: string
): Promise<string> {
  if (requestedSlug) {
    const existing = await prisma.company.findUnique({
      where: { slug: requestedSlug },
      select: { id: true },
    });
    if (existing) {
      throw new CompanyServiceError(
        "SLUG_TAKEN",
        "This workspace slug is already in use.",
        409
      );
    }
    return requestedSlug;
  }

  const base = slugifyCompanyName(companyName);
  const existingBase = await prisma.company.findUnique({
    where: { slug: base },
    select: { id: true },
  });
  if (!existingBase) {
    return base;
  }

  for (let attempt = 2; attempt <= 20; attempt += 1) {
    const candidate = `${base}-${attempt}`;
    const clash = await prisma.company.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!clash) {
      return candidate;
    }
  }

  return `${base}-${randomBytes(3).toString("hex")}`;
}

/**
 * Creates a new company workspace, provisions its primary branch (HQ), assigns the
 * creating user as OWNER, and updates the active session context if provided.
 */
export async function createCompanyWithOwner(
  actorUserId: string,
  input: CreateCompanyInput,
  options?: { sessionId?: string; prisma?: PrismaClient }
) {
  const parsed = createCompanySchema.safeParse(input);
  if (!parsed.success) {
    throw new CompanyServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid company details.",
      400,
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const data = parsed.data;
  const prisma = options?.prisma ?? getPrismaClient();
  const slug = await resolveUniqueCompanySlug(prisma, data.name, data.slug);

  try {
    return await prisma.$transaction(async (tx) => {
      const existingMembershipsCount = await tx.companyMembership.count({
        where: { userId: actorUserId, status: "ACTIVE" },
      });

      const company = await tx.company.create({
        data: {
          name: data.name,
          slug,
          legalName: data.legalName,
          industry: data.industry,
          logoUrl: data.logoUrl,
          email: data.email,
          phone: data.phone,
          website: data.website,
          taxId: data.taxId,
          addressLine1: data.addressLine1,
          addressLine2: data.addressLine2,
          city: data.city,
          state: data.state,
          postalCode: data.postalCode,
          country: data.country,
          currency: data.currency,
          timezone: data.timezone,
          fiscalYearStartMonth: data.fiscalYearStartMonth,
          isActive: true,
          onboardingCompletedAt: new Date(),
          createdById: actorUserId,
        },
      });

      const branch = await tx.branch.create({
        data: {
          companyId: company.id,
          name: data.branchName,
          code: data.branchCode,
          email: data.email,
          phone: data.phone,
          addressLine1: data.addressLine1,
          addressLine2: data.addressLine2,
          city: data.city,
          state: data.state,
          postalCode: data.postalCode,
          country: data.country,
          timezone: data.timezone,
          isHeadquarters: true,
          isActive: true,
        },
      });

      const membership = await tx.companyMembership.create({
        data: {
          userId: actorUserId,
          companyId: company.id,
          defaultBranchId: branch.id,
          role: "OWNER",
          status: "ACTIVE",
          allBranches: true,
          isDefault: existingMembershipsCount === 0,
        },
      });

      await tx.auditLog.create({
        data: {
          companyId: company.id,
          actorUserId,
          action: "COMPANY_CREATED",
          targetType: "Company",
          targetId: company.id,
          metadata: {
            name: company.name,
            currency: company.currency,
            timezone: company.timezone,
            branchCode: branch.code,
          },
        },
      });

      if ("productUnit" in tx && tx.productUnit) {
        await tx.productUnit.createMany({
          data: DEFAULT_PRODUCT_UNITS.map((unit) => ({
            companyId: company.id,
            code: unit.code,
            codeNormalized: unit.code,
            name: unit.name,
            isActive: true,
          })),
          skipDuplicates: true,
        });
      }

      if ("ledgerAccount" in tx && tx.ledgerAccount) {
        await ensureCompanyAccountingSetupInTx(tx, company.id);
      }

      if (options?.sessionId) {
        await tx.session.updateMany({
          where: { id: options.sessionId, userId: actorUserId },
          data: {
            activeCompanyId: company.id,
            activeBranchId: branch.id,
          },
        });
      }

      return { company, branch, membership };
    });
  } catch (error) {
    if (error instanceof CompanyServiceError) {
      throw error;
    }
    if (isUniqueConstraintError(error)) {
      throw new CompanyServiceError(
        "SLUG_TAKEN",
        "A company with this workspace slug already exists.",
        409
      );
    }
    throw error;
  }
}

export async function updateCompanyProfile(
  actorUserId: string,
  companyId: string,
  input: UpdateCompanyProfileInput,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "company:update");

  const parsed = updateCompanyProfileSchema.safeParse(input);
  if (!parsed.success) {
    throw new CompanyServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid company profile input.",
      400,
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const data = parsed.data;
  const prisma = prismaClient ?? getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const existingCompany =
      "findUnique" in tx.company && typeof tx.company.findUnique === "function"
        ? await tx.company.findUnique({
            where: { id: companyId },
            select: { currency: true },
          })
        : null;

    if (
      existingCompany &&
      existingCompany.currency.toUpperCase() !== data.currency.toUpperCase() &&
      "journalEntry" in tx &&
      tx.journalEntry
    ) {
      const [jeCount, invCount, billCount, expCount] = await Promise.all([
        tx.journalEntry.count({ where: { companyId } }),
        tx.salesInvoice.count({ where: { companyId } }),
        tx.supplierBill.count({ where: { companyId } }),
        tx.expense.count({ where: { companyId } }),
      ]);
      if (jeCount > 0 || invCount > 0 || billCount > 0 || expCount > 0) {
        throw new AccountingServiceError(
          "CURRENCY_LOCKED",
          `Reporting currency (${existingCompany.currency}) is locked once financial transactions or journal entries exist.`,
          409,
          {
            currency: [
              `Cannot change currency from ${existingCompany.currency} after transactions exist.`,
            ],
          }
        );
      }
    }

    const updated = await tx.company.update({
      where: { id: companyId },
      data: {
        name: data.name,
        legalName: data.legalName,
        industry: data.industry,
        logoUrl: data.logoUrl,
        email: data.email,
        phone: data.phone,
        website: data.website,
        taxId: data.taxId,
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2,
        city: data.city,
        state: data.state,
        postalCode: data.postalCode,
        country: data.country,
        currency: data.currency,
        timezone: data.timezone,
        fiscalYearStartMonth: data.fiscalYearStartMonth,
        ...(typeof data.allowNegativeStock === "boolean"
          ? { allowNegativeStock: data.allowNegativeStock }
          : {}),
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "COMPANY_UPDATED",
        targetType: "Company",
        targetId: companyId,
        metadata: {
          name: updated.name,
          currency: updated.currency,
          timezone: updated.timezone,
          allowNegativeStock: updated.allowNegativeStock,
        },
      },
    });

    return updated;
  });
}

export async function switchActiveCompany(
  actorUserId: string,
  sessionId: string,
  companyId: string,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyMembership(actorUserId, companyId);
  const prisma = prismaClient ?? getPrismaClient();

  const branches = await prisma.branch.findMany({
    where: { companyId, isActive: true },
    orderBy: [{ isHeadquarters: "desc" }, { createdAt: "asc" }],
    select: { id: true },
  });

  const accessibleBranchIds = branches
    .map((branch) => branch.id)
    .filter((branchId) => canMemberAccessBranch(membership, branchId));

  const nextBranchId =
    membership.defaultBranchId && accessibleBranchIds.includes(membership.defaultBranchId)
      ? membership.defaultBranchId
      : (accessibleBranchIds[0] ?? null);

  await prisma.session.updateMany({
    where: { id: sessionId, userId: actorUserId },
    data: {
      activeCompanyId: companyId,
      activeBranchId: nextBranchId,
    },
  });

  return {
    activeCompanyId: companyId,
    activeBranchId: nextBranchId,
  };
}

export async function switchActiveBranch(
  actorUserId: string,
  sessionId: string,
  companyId: string,
  branchId: string,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyMembership(actorUserId, companyId);
  const branch = await requireBranchInCompany(companyId, branchId, membership);

  if (!branch.isActive) {
    throw new CompanyServiceError(
      "INVALID_BRANCH",
      "Cannot switch to an inactive branch.",
      400
    );
  }

  const prisma = prismaClient ?? getPrismaClient();
  await prisma.session.updateMany({
    where: { id: sessionId, userId: actorUserId },
    data: {
      activeCompanyId: companyId,
      activeBranchId: branch.id,
    },
  });

  return {
    activeCompanyId: companyId,
    activeBranchId: branch.id,
  };
}

export async function createCompanyBranch(
  actorUserId: string,
  companyId: string,
  input: CreateBranchInput,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "branch:create");

  const parsed = createBranchSchema.safeParse(input);
  if (!parsed.success) {
    throw new CompanyServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid branch input.",
      400,
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const data = parsed.data;
  const prisma = prismaClient ?? getPrismaClient();

  try {
    return await prisma.$transaction(async (tx) => {
      if (data.isHeadquarters) {
        await tx.branch.updateMany({
          where: { companyId, isHeadquarters: true },
          data: { isHeadquarters: false },
        });
      }

      const branch = await tx.branch.create({
        data: {
          companyId,
          name: data.name,
          code: data.code,
          email: data.email,
          phone: data.phone,
          addressLine1: data.addressLine1,
          addressLine2: data.addressLine2,
          city: data.city,
          state: data.state,
          postalCode: data.postalCode,
          country: data.country,
          timezone: data.timezone,
          isHeadquarters: data.isHeadquarters,
          isWarehouse: data.isWarehouse,
          isActive: true,
        },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "BRANCH_CREATED",
          targetType: "Branch",
          targetId: branch.id,
          metadata: {
            name: branch.name,
            code: branch.code,
            isWarehouse: branch.isWarehouse,
          },
        },
      });

      return branch;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new CompanyServiceError(
        "BRANCH_CODE_EXISTS",
        `Branch code "${data.code}" already exists in this company.`,
        409
      );
    }
    throw error;
  }
}

export async function updateCompanyBranch(
  actorUserId: string,
  companyId: string,
  branchId: string,
  input: UpdateBranchInput,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "branch:update");
  await requireBranchInCompany(companyId, branchId);

  const parsed = updateBranchSchema.safeParse(input);
  if (!parsed.success) {
    throw new CompanyServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid branch input.",
      400,
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const data = parsed.data;
  const prisma = prismaClient ?? getPrismaClient();

  try {
    return await prisma.$transaction(async (tx) => {
      if (!data.isActive) {
        if (
          "company" in tx &&
          tx.company &&
          typeof tx.company.findUnique === "function"
        ) {
          const company = await tx.company.findUnique({
            where: { id: companyId },
            select: { slug: true },
          });
          if (isDemoCompanySlug(company?.slug)) {
            throw new CompanyServiceError(
              "DEMO_RECORD_PROTECTED",
              "Core demo branches cannot be deactivated in demo mode.",
              403
            );
          }
        }

        const otherActiveCount = await tx.branch.count({
          where: { companyId, isActive: true, id: { not: branchId } },
        });
        if (otherActiveCount === 0) {
          throw new CompanyServiceError(
            "CANNOT_DEACTIVATE_LAST_BRANCH",
            "At least one active branch must remain open in the company.",
            400
          );
        }
      }

      if (
        (!data.isActive || !data.isWarehouse) &&
        "stockBalance" in tx &&
        tx.stockBalance
      ) {
        const nonZeroStock = await tx.stockBalance.count({
          where: {
            companyId,
            warehouseId: branchId,
            quantityOnHand: { not: 0 },
          },
        });
        if (nonZeroStock > 0) {
          throw new CompanyServiceError(
            "INVALID_BRANCH",
            "Transfer or clear non-zero stock balances before deactivating or disabling warehouse mode on this branch.",
            409
          );
        }
      }

      if (data.isHeadquarters) {
        await tx.branch.updateMany({
          where: { companyId, isHeadquarters: true, id: { not: branchId } },
          data: { isHeadquarters: false },
        });
      }

      const branch = await tx.branch.update({
        where: { id: branchId, companyId },
        data: {
          name: data.name,
          code: data.code,
          email: data.email,
          phone: data.phone,
          addressLine1: data.addressLine1,
          addressLine2: data.addressLine2,
          city: data.city,
          state: data.state,
          postalCode: data.postalCode,
          country: data.country,
          timezone: data.timezone,
          isHeadquarters: data.isHeadquarters,
          isWarehouse: data.isWarehouse,
          isActive: data.isActive,
        },
      });

      if (!data.isActive) {
        await tx.session.updateMany({
          where: { activeCompanyId: companyId, activeBranchId: branchId },
          data: { activeBranchId: null },
        });
      }

      await tx.auditLog.create({
        data: {
          companyId,
          actorUserId,
          action: "BRANCH_UPDATED",
          targetType: "Branch",
          targetId: branch.id,
          metadata: {
            name: branch.name,
            code: branch.code,
            isActive: branch.isActive,
            isWarehouse: branch.isWarehouse,
          },
        },
      });

      return branch;
    });
  } catch (error) {
    if (error instanceof CompanyServiceError) {
      throw error;
    }
    if (isUniqueConstraintError(error)) {
      throw new CompanyServiceError(
        "BRANCH_CODE_EXISTS",
        `Branch code "${data.code}" already exists in this company.`,
        409
      );
    }
    throw error;
  }
}

export async function getCompanyAccessOverview(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
): Promise<{
  members: CompanyMemberDTO[];
  invitations: CompanyInvitationDTO[];
  auditLogs: AuditLogDTO[];
}> {
  const actorMembership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "member:read"
  );
  const prisma = prismaClient ?? getPrismaClient();

  const [memberships, invitations, auditLogs] = await Promise.all([
    prisma.companyMembership.findMany({
      where: { companyId },
      orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
          },
        },
        branchAssignments: {
          select: { branchId: true },
        },
      },
    }),
    prisma.companyInvitation.findMany({
      where: {
        companyId,
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
      include: {
        company: { select: { name: true } },
        branch: { select: { name: true } },
      },
    }),
    hasCompanyPermission(actorMembership.role, "audit:read")
      ? prisma.auditLog.findMany({
          where: { companyId },
          orderBy: { createdAt: "desc" },
          take: 25,
          include: {
            actor: {
              select: { name: true, email: true },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  return {
    members: memberships.map((member) => ({
      membershipId: member.id,
      userId: member.user.id,
      name: member.user.name,
      email: member.user.email,
      image: member.user.image,
      role: member.role,
      status: member.status,
      jobTitle: member.jobTitle,
      defaultBranchId: member.defaultBranchId,
      allBranches: member.allBranches,
      assignedBranchIds: member.branchAssignments.map((b) => b.branchId),
      joinedAt: member.joinedAt.toISOString(),
    })),
    invitations: invitations.map((invite) => ({
      id: invite.id,
      companyId: invite.companyId,
      companyName: invite.company.name,
      email: invite.email,
      role: invite.role,
      branchId: invite.branchId,
      branchName: invite.branch?.name ?? null,
      allBranches: invite.allBranches,
      status: invite.status,
      expiresAt: invite.expiresAt.toISOString(),
      createdAt: invite.createdAt.toISOString(),
    })),
    auditLogs: auditLogs.map((log) => ({
      id: log.id,
      action: log.action,
      targetType: log.targetType,
      targetId: log.targetId,
      actorName: log.actor?.name ?? null,
      actorEmail: log.actor?.email ?? null,
      createdAt: log.createdAt.toISOString(),
      metadata: log.metadata,
    })),
  };
}

export async function createCompanyInvitation(
  actorUserId: string,
  companyId: string,
  input: InviteMemberInput,
  prismaClient?: PrismaClient
): Promise<{
  invitation: CompanyInvitationDTO;
  inviteToken: string;
}> {
  const actorMembership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "member:invite"
  );

  const parsed = inviteMemberSchema.safeParse(input);
  if (!parsed.success) {
    throw new CompanyServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid invitation input.",
      400,
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const data = parsed.data;
  if (!canAssignCompanyRole(actorMembership.role, data.role)) {
    throw new CompanyServiceError(
      "FORBIDDEN_ROLE_ESCALATION",
      `Role ${actorMembership.role} cannot invite members with role ${data.role}.`,
      403
    );
  }

  if (data.defaultBranchId) {
    await requireBranchInCompany(companyId, data.defaultBranchId);
  }

  const prisma = prismaClient ?? getPrismaClient();

  const existingMember = await prisma.companyMembership.findFirst({
    where: {
      companyId,
      user: { email: { equals: data.email, mode: "insensitive" } },
    },
    select: { id: true, status: true },
  });

  if (existingMember) {
    throw new CompanyServiceError(
      "ALREADY_MEMBER",
      "A user with this email already belongs to this company.",
      409
    );
  }

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashInvitationToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const invitation = await prisma.$transaction(async (tx) => {
    await tx.companyInvitation.updateMany({
      where: {
        companyId,
        email: data.email,
        status: "PENDING",
      },
      data: {
        status: "REVOKED",
      },
    });

    const created = await tx.companyInvitation.create({
      data: {
        companyId,
        branchId: data.defaultBranchId,
        email: data.email,
        role: data.role,
        allBranches: data.allBranches,
        tokenHash,
        status: "PENDING",
        invitedById: actorUserId,
        expiresAt,
      },
      include: {
        company: { select: { name: true } },
        branch: { select: { name: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "MEMBER_INVITED",
        targetType: "CompanyInvitation",
        targetId: created.id,
        metadata: {
          email: created.email,
          role: created.role,
        },
      },
    });

    return created;
  });

  return {
    invitation: {
      id: invitation.id,
      companyId: invitation.companyId,
      companyName: invitation.company.name,
      email: invitation.email,
      role: invitation.role,
      branchId: invitation.branchId,
      branchName: invitation.branch?.name ?? null,
      allBranches: invitation.allBranches,
      status: invitation.status,
      expiresAt: invitation.expiresAt.toISOString(),
      createdAt: invitation.createdAt.toISOString(),
    },
    inviteToken: rawToken,
  };
}

export async function revokeCompanyInvitation(
  actorUserId: string,
  companyId: string,
  invitationId: string,
  prismaClient?: PrismaClient
) {
  await requireCompanyPermission(actorUserId, companyId, "member:invite");
  const prisma = prismaClient ?? getPrismaClient();

  const updated = await prisma.companyInvitation.updateMany({
    where: {
      id: invitationId,
      companyId,
      status: "PENDING",
    },
    data: { status: "REVOKED" },
  });

  if (updated.count === 0) {
    throw new CompanyServiceError(
      "INVITATION_NOT_FOUND",
      "Pending invitation not found in this company.",
      404
    );
  }

  await prisma.auditLog.create({
    data: {
      companyId,
      actorUserId,
      action: "INVITATION_REVOKED",
      targetType: "CompanyInvitation",
      targetId: invitationId,
    },
  });
}

export async function listPendingInvitationsForEmail(
  email: string,
  prismaClient?: PrismaClient
): Promise<CompanyInvitationDTO[]> {
  const prisma = prismaClient ?? getPrismaClient();
  const normalized = email.trim().toLowerCase();

  const invitations = await prisma.companyInvitation.findMany({
    where: {
      email: { equals: normalized, mode: "insensitive" },
      status: "PENDING",
      expiresAt: { gt: new Date() },
      company: { isActive: true },
    },
    orderBy: { createdAt: "desc" },
    include: {
      company: { select: { name: true } },
      branch: { select: { name: true } },
    },
  });

  return invitations.map((invite) => ({
    id: invite.id,
    companyId: invite.companyId,
    companyName: invite.company.name,
    email: invite.email,
    role: invite.role,
    branchId: invite.branchId,
    branchName: invite.branch?.name ?? null,
    allBranches: invite.allBranches,
    status: invite.status,
    expiresAt: invite.expiresAt.toISOString(),
    createdAt: invite.createdAt.toISOString(),
  }));
}

export async function acceptCompanyInvitationForUser(
  actorUserId: string,
  actorEmail: string,
  params: { token?: string; invitationId?: string },
  options?: { sessionId?: string; prisma?: PrismaClient }
) {
  const prisma = options?.prisma ?? getPrismaClient();
  const now = new Date();

  const whereClause = params.token
    ? { tokenHash: hashInvitationToken(params.token) }
    : params.invitationId
      ? { id: params.invitationId }
      : null;

  if (!whereClause) {
    throw new CompanyServiceError(
      "INVALID_INPUT",
      "An invitation ID or token is required.",
      400
    );
  }

  return prisma.$transaction(async (tx) => {
    const invitation = await tx.companyInvitation.findUnique({
      where: whereClause,
      include: { company: { select: { id: true, name: true, isActive: true } } },
    });

    if (!invitation || invitation.status !== "PENDING" || !invitation.company.isActive) {
      throw new CompanyServiceError(
        "INVITATION_NOT_FOUND",
        "Invitation is no longer valid.",
        404
      );
    }

    if (invitation.expiresAt <= now) {
      await tx.companyInvitation.update({
        where: { id: invitation.id },
        data: { status: "EXPIRED" },
      });
      throw new CompanyServiceError(
        "INVITATION_EXPIRED",
        "This invitation has expired.",
        400
      );
    }

    if (invitation.email.toLowerCase() !== actorEmail.toLowerCase()) {
      throw new CompanyServiceError(
        "INVITATION_EMAIL_MISMATCH",
        "This invitation belongs to a different email address.",
        403
      );
    }

    const claim = await tx.companyInvitation.updateMany({
      where: {
        id: invitation.id,
        status: "PENDING",
        expiresAt: { gt: now },
      },
      data: {
        status: "ACCEPTED",
        acceptedAt: now,
      },
    });

    if (claim.count !== 1) {
      throw new CompanyServiceError(
        "INVITATION_NOT_FOUND",
        "Invitation was already accepted or revoked.",
        409
      );
    }

    const existingMembershipCount = await tx.companyMembership.count({
      where: { userId: actorUserId, status: "ACTIVE" },
    });

    const membership = await tx.companyMembership.upsert({
      where: {
        userId_companyId: {
          userId: actorUserId,
          companyId: invitation.companyId,
        },
      },
      update: {
        role: invitation.role,
        status: "ACTIVE",
        defaultBranchId: invitation.branchId,
        allBranches: invitation.allBranches,
        joinedAt: now,
      },
      create: {
        userId: actorUserId,
        companyId: invitation.companyId,
        role: invitation.role,
        status: "ACTIVE",
        defaultBranchId: invitation.branchId,
        allBranches: invitation.allBranches,
        isDefault: existingMembershipCount === 0,
        joinedAt: now,
      },
    });

    if (!invitation.allBranches && invitation.branchId) {
      await tx.membershipBranchAccess.upsert({
        where: {
          membershipId_branchId: {
            membershipId: membership.id,
            branchId: invitation.branchId,
          },
        },
        update: {},
        create: {
          companyId: invitation.companyId,
          membershipId: membership.id,
          branchId: invitation.branchId,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: invitation.companyId,
        actorUserId,
        action: "MEMBER_JOINED",
        targetType: "CompanyMembership",
        targetId: membership.id,
        metadata: {
          role: invitation.role,
          invitationId: invitation.id,
        },
      },
    });

    if (options?.sessionId) {
      await tx.session.updateMany({
        where: { id: options.sessionId, userId: actorUserId },
        data: {
          activeCompanyId: invitation.companyId,
          activeBranchId: invitation.branchId,
        },
      });
    }

    return {
      companyId: invitation.companyId,
      companyName: invitation.company.name,
      membership,
    };
  });
}

export async function updateCompanyMember(
  actorUserId: string,
  companyId: string,
  membershipId: string,
  input: UpdateMembershipInput,
  prismaClient?: PrismaClient
) {
  const actorMembership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "member:update_role"
  );

  const parsed = updateMembershipSchema.safeParse(input);
  if (!parsed.success) {
    throw new CompanyServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid member update input.",
      400,
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const data = parsed.data;
  const prisma = prismaClient ?? getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const target = await tx.companyMembership.findFirst({
      where: { id: membershipId, companyId },
    });

    if (!target) {
      throw new CompanyServiceError(
        "MEMBER_NOT_FOUND",
        "Member does not exist in this company.",
        404
      );
    }

    if (!canManageCompanyMember(actorMembership.role, target.role, data.role)) {
      throw new CompanyServiceError(
        "FORBIDDEN_ROLE_ESCALATION",
        `Role ${actorMembership.role} cannot assign or modify ${target.role} memberships.`,
        403
      );
    }

    if (
      ((data.role && data.role !== target.role) || data.status === "SUSPENDED") &&
      "company" in tx &&
      tx.company &&
      typeof tx.company.findUnique === "function" &&
      "user" in tx &&
      tx.user &&
      typeof tx.user.findUnique === "function"
    ) {
      const [company, targetUser] = await Promise.all([
        tx.company.findUnique({ where: { id: companyId }, select: { slug: true } }),
        tx.user.findUnique({ where: { id: target.userId }, select: { email: true } }),
      ]);
      if (isDemoCompanySlug(company?.slug) && isDemoUserEmail(targetUser?.email)) {
        throw new CompanyServiceError(
          "DEMO_RECORD_PROTECTED",
          "Core demo account roles and active status cannot be modified in demo mode.",
          403
        );
      }
    }

    const willLeaveOwnerRole =
      target.role === "OWNER" &&
      ((data.role && data.role !== "OWNER") || data.status === "SUSPENDED");

    if (willLeaveOwnerRole) {
      const activeOwners = await tx.companyMembership.count({
        where: { companyId, role: "OWNER", status: "ACTIVE" },
      });
      if (activeOwners <= 1) {
        throw new CompanyServiceError(
          "LAST_OWNER_PROTECTED",
          "A company must retain at least one active Owner.",
          400
        );
      }
    }

    if (data.defaultBranchId) {
      const validDefaultBranch = await tx.branch.findFirst({
        where: { id: data.defaultBranchId, companyId },
        select: { id: true },
      });
      if (!validDefaultBranch) {
        throw new TenantAuthorizationError(
          "BRANCH_NOT_FOUND",
          "Default branch does not belong to this company.",
          404
        );
      }
    }

    if (data.branchIds) {
      const uniqueBranchIds = Array.from(new Set(data.branchIds));
      if (uniqueBranchIds.length > 0) {
        const matched = await tx.branch.count({
          where: { id: { in: uniqueBranchIds }, companyId },
        });
        if (matched !== uniqueBranchIds.length) {
          throw new TenantAuthorizationError(
            "BRANCH_NOT_FOUND",
            "One or more assigned branches do not belong to this company.",
            404
          );
        }
      }

      await tx.membershipBranchAccess.deleteMany({
        where: { membershipId: target.id, companyId },
      });

      if (uniqueBranchIds.length > 0 && data.allBranches !== true) {
        await tx.membershipBranchAccess.createMany({
          data: uniqueBranchIds.map((branchId) => ({
            companyId,
            membershipId: target.id,
            branchId,
          })),
        });
      }
    }

    const updated = await tx.companyMembership.update({
      where: { id: target.id, companyId },
      data: {
        role: data.role,
        status: data.status,
        jobTitle: data.jobTitle,
        defaultBranchId: data.defaultBranchId,
        allBranches: data.allBranches,
      },
    });

    if (data.status === "SUSPENDED") {
      await tx.session.updateMany({
        where: { userId: target.userId, activeCompanyId: companyId },
        data: { activeCompanyId: null, activeBranchId: null },
      });
    }

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "MEMBER_UPDATED",
        targetType: "CompanyMembership",
        targetId: target.id,
        metadata: {
          previousRole: target.role,
          nextRole: updated.role,
          status: updated.status,
        },
      },
    });

    return updated;
  });
}

export async function removeCompanyMember(
  actorUserId: string,
  companyId: string,
  membershipId: string,
  prismaClient?: PrismaClient
) {
  const actorMembership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "member:remove"
  );
  const prisma = prismaClient ?? getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const target = await tx.companyMembership.findFirst({
      where: { id: membershipId, companyId },
    });

    if (!target) {
      throw new CompanyServiceError(
        "MEMBER_NOT_FOUND",
        "Member does not exist in this company.",
        404
      );
    }

    if (!canManageCompanyMember(actorMembership.role, target.role)) {
      throw new CompanyServiceError(
        "FORBIDDEN_ROLE_ESCALATION",
        `Role ${actorMembership.role} cannot remove a ${target.role}.`,
        403
      );
    }

    if (
      "company" in tx &&
      tx.company &&
      typeof tx.company.findUnique === "function" &&
      "user" in tx &&
      tx.user &&
      typeof tx.user.findUnique === "function"
    ) {
      const [company, targetUser] = await Promise.all([
        tx.company.findUnique({ where: { id: companyId }, select: { slug: true } }),
        tx.user.findUnique({ where: { id: target.userId }, select: { email: true } }),
      ]);
      if (isDemoCompanySlug(company?.slug) && isDemoUserEmail(targetUser?.email)) {
        throw new CompanyServiceError(
          "DEMO_RECORD_PROTECTED",
          "Core demo team members cannot be removed in demo mode.",
          403
        );
      }
    }

    if (target.role === "OWNER" && target.status === "ACTIVE") {
      const activeOwners = await tx.companyMembership.count({
        where: { companyId, role: "OWNER", status: "ACTIVE" },
      });
      if (activeOwners <= 1) {
        throw new CompanyServiceError(
          "LAST_OWNER_PROTECTED",
          "Cannot remove the last active Owner of the company.",
          400
        );
      }
    }

    await tx.companyMembership.delete({
      where: { id: target.id, companyId },
    });

    await tx.session.updateMany({
      where: { userId: target.userId, activeCompanyId: companyId },
      data: { activeCompanyId: null, activeBranchId: null },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        actorUserId,
        action: "MEMBER_REMOVED",
        targetType: "CompanyMembership",
        targetId: target.id,
        metadata: {
          removedUserId: target.userId,
          removedRole: target.role,
        },
      },
    });
  });
}

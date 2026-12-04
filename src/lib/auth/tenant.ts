import "server-only";

import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import {
  getApiSession,
  requireSession,
  type AuthenticatedSession,
} from "@/lib/auth/session";
import {
  hasCompanyPermission,
  type CompanyPermission,
  type CompanyRole,
} from "@/lib/rbac";

export type TenantErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN_COMPANY_ACCESS"
  | "FORBIDDEN_PERMISSION"
  | "FORBIDDEN_BRANCH_ACCESS"
  | "COMPANY_NOT_FOUND"
  | "BRANCH_NOT_FOUND"
  | "NO_ACTIVE_COMPANY";

export class TenantAuthorizationError extends Error {
  readonly code: TenantErrorCode;
  readonly status: 400 | 401 | 403 | 404;

  constructor(
    code: TenantErrorCode,
    message: string,
    status: 400 | 401 | 403 | 404 = 403
  ) {
    super(message);
    this.name = "TenantAuthorizationError";
    this.code = code;
    this.status = status;
  }
}

export interface BranchSummaryDTO {
  id: string;
  companyId: string;
  name: string;
  code: string;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  timezone: string | null;
  isHeadquarters: boolean;
  isWarehouse?: boolean;
  isActive: boolean;
}

export interface CompanySummaryDTO {
  id: string;
  name: string;
  slug: string;
  legalName: string | null;
  industry: string | null;
  logoUrl: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  taxId: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  currency: string;
  timezone: string;
  fiscalYearStartMonth: number;
  allowNegativeStock?: boolean;
  isActive: boolean;
  onboardingCompletedAt: string | null;
  membershipId: string;
  role: CompanyRole;
  jobTitle: string | null;
  isDefault: boolean;
  allBranches: boolean;
  defaultBranchId: string | null;
  memberCount: number;
  branches: BranchSummaryDTO[];
}

export interface ActiveWorkspaceDTO {
  companies: CompanySummaryDTO[];
  activeCompany: CompanySummaryDTO | null;
  activeBranch: BranchSummaryDTO | null;
}

export interface VerifiedMembershipRecord {
  id: string;
  userId: string;
  companyId: string;
  role: CompanyRole;
  status: "ACTIVE" | "SUSPENDED";
  defaultBranchId: string | null;
  allBranches: boolean;
  isDefault: boolean;
  company: {
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
    currency: string;
    timezone: string;
    allowNegativeStock?: boolean;
  };
  branchAssignments: { branchId: string }[];
}

export interface TenantDalClient {
  companyMembership: {
    findUnique: (args: {
      where: { userId_companyId: { userId: string; companyId: string } };
      include: {
        company: {
          select: {
            id: true;
            name: true;
            slug: true;
            isActive: true;
            currency: true;
            timezone: true;
            allowNegativeStock: true;
          };
        };
        branchAssignments: {
          select: { branchId: true };
        };
      };
    }) => Promise<VerifiedMembershipRecord | null>;
    findMany: (args: {
      where: {
        userId: string;
        status: "ACTIVE";
        company: { isActive: true };
      };
      orderBy: ({ isDefault: "desc" } | { createdAt: "asc" })[];
      include: {
        company: {
          include: {
            branches: {
              orderBy: ({ isHeadquarters: "desc" } | { createdAt: "asc" })[];
            };
            _count: {
              select: {
                memberships: { where: { status: "ACTIVE" } };
              };
            };
          };
        };
        branchAssignments: {
          select: { branchId: true };
        };
      };
    }) => Promise<
      Array<{
        id: string;
        userId: string;
        companyId: string;
        role: CompanyRole;
        status: "ACTIVE" | "SUSPENDED";
        jobTitle: string | null;
        isDefault: boolean;
        allBranches: boolean;
        defaultBranchId: string | null;
        branchAssignments: { branchId: string }[];
        company: {
          id: string;
          name: string;
          slug: string;
          legalName: string | null;
          industry: string | null;
          logoUrl: string | null;
          email: string | null;
          phone: string | null;
          website: string | null;
          taxId: string | null;
          addressLine1: string | null;
          addressLine2: string | null;
          city: string | null;
          state: string | null;
          postalCode: string | null;
          country: string | null;
          currency: string;
          timezone: string;
          fiscalYearStartMonth: number;
          allowNegativeStock?: boolean;
          isActive: boolean;
          onboardingCompletedAt: Date | null;
          branches: Array<{
            id: string;
            companyId: string;
            name: string;
            code: string;
            email: string | null;
            phone: string | null;
            addressLine1: string | null;
            addressLine2: string | null;
            city: string | null;
            state: string | null;
            postalCode: string | null;
            country: string | null;
            timezone: string | null;
            isHeadquarters: boolean;
            isWarehouse?: boolean;
            isActive: boolean;
          }>;
          _count: { memberships: number };
        };
      }>
    >;
  };
  branch: {
    findFirst: (args: {
      where: { id: string; companyId: string };
      select: {
        id: true;
        companyId: true;
        name: true;
        code: true;
        isActive: true;
        isHeadquarters: true;
        isWarehouse?: boolean;
      };
    }) => Promise<{
      id: string;
      companyId: string;
      name: string;
      code: string;
      isActive: boolean;
      isHeadquarters: boolean;
      isWarehouse?: boolean;
    } | null>;
  };
}

function createPrismaTenantClient(prisma: PrismaClient): TenantDalClient {
  return {
    companyMembership: {
      findUnique: (args) => prisma.companyMembership.findUnique(args),
      findMany: (args) => prisma.companyMembership.findMany(args),
    },
    branch: {
      findFirst: (args) => prisma.branch.findFirst(args),
    },
  };
}

export function canMemberAccessBranch(
  membership: Pick<
    VerifiedMembershipRecord,
    "role" | "allBranches" | "branchAssignments"
  >,
  branchId: string
): boolean {
  if (
    membership.role === "OWNER" ||
    membership.role === "ADMIN" ||
    membership.allBranches
  ) {
    return true;
  }
  return membership.branchAssignments.some((entry) => entry.branchId === branchId);
}

/**
 * Authoritatively checks that `userId` holds an active membership in `companyId`.
 * Fails closed with 403 if the user is not a member, is suspended, or company is inactive.
 */
export async function requireCompanyMembership(
  userId: string,
  companyId: string,
  db?: TenantDalClient
): Promise<VerifiedMembershipRecord> {
  if (!userId || !companyId) {
    throw new TenantAuthorizationError(
      "FORBIDDEN_COMPANY_ACCESS",
      "Company membership could not be verified.",
      403
    );
  }

  const client = db ?? createPrismaTenantClient(getPrismaClient());
  const membership = await client.companyMembership.findUnique({
    where: { userId_companyId: { userId, companyId } },
    include: {
      company: {
        select: {
          id: true,
          name: true,
          slug: true,
          isActive: true,
          currency: true,
          timezone: true,
          allowNegativeStock: true,
        },
      },
      branchAssignments: {
        select: { branchId: true },
      },
    },
  });

  if (!membership || membership.status !== "ACTIVE" || !membership.company.isActive) {
    throw new TenantAuthorizationError(
      "FORBIDDEN_COMPANY_ACCESS",
      "You do not have active access to this company.",
      403
    );
  }

  return membership;
}

/**
 * Verifies both active membership in `companyId` AND RBAC permission for the member's role.
 */
export async function requireCompanyPermission(
  userId: string,
  companyId: string,
  permission: CompanyPermission,
  db?: TenantDalClient
): Promise<VerifiedMembershipRecord> {
  const membership = await requireCompanyMembership(userId, companyId, db);

  if (!hasCompanyPermission(membership.role, permission)) {
    throw new TenantAuthorizationError(
      "FORBIDDEN_PERMISSION",
      `Role ${membership.role} is not authorized to perform ${permission}.`,
      403
    );
  }

  return membership;
}

/**
 * Ensures `branchId` belongs to `companyId` and optionally verifies member branch access.
 * Prevents cross-tenant branch IDOR attacks.
 */
export async function requireBranchInCompany(
  companyId: string,
  branchId: string,
  membership?: VerifiedMembershipRecord,
  db?: TenantDalClient
) {
  const client = db ?? createPrismaTenantClient(getPrismaClient());
  const branch = await client.branch.findFirst({
    where: { id: branchId, companyId },
    select: {
      id: true,
      companyId: true,
      name: true,
      code: true,
      isActive: true,
      isHeadquarters: true,
      isWarehouse: true,
    },
  });

  if (!branch) {
    throw new TenantAuthorizationError(
      "BRANCH_NOT_FOUND",
      "Branch does not exist in this company.",
      404
    );
  }

  if (membership && !canMemberAccessBranch(membership, branch.id)) {
    throw new TenantAuthorizationError(
      "FORBIDDEN_BRANCH_ACCESS",
      "You do not have access to this branch.",
      403
    );
  }

  return branch;
}

/**
 * Loads only the companies and branches the authenticated user is explicitly authorized to view.
 */
export async function getUserWorkspaceContext(
  userId: string,
  sessionActiveCompanyId?: string | null,
  sessionActiveBranchId?: string | null,
  db?: TenantDalClient
): Promise<ActiveWorkspaceDTO> {
  const client = db ?? createPrismaTenantClient(getPrismaClient());

  const memberships = await client.companyMembership.findMany({
    where: {
      userId,
      status: "ACTIVE",
      company: { isActive: true },
    },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    include: {
      company: {
        include: {
          branches: {
            orderBy: [{ isHeadquarters: "desc" }, { createdAt: "asc" }],
          },
          _count: {
            select: {
              memberships: { where: { status: "ACTIVE" } },
            },
          },
        },
      },
      branchAssignments: {
        select: { branchId: true },
      },
    },
  });

  const companies: CompanySummaryDTO[] = memberships.map((membership) => {
    const canSeeAllBranches =
      membership.role === "OWNER" ||
      membership.role === "ADMIN" ||
      membership.allBranches;
    const assignedBranchIds = new Set(
      membership.branchAssignments.map((entry) => entry.branchId)
    );

    const visibleBranches = membership.company.branches
      .filter((branch) => {
        if (!canSeeAllBranches && !assignedBranchIds.has(branch.id)) {
          return false;
        }
        // Staff and Managers see active branches; Owners and Admins also see inactive branches for management.
        if (membership.role === "OWNER" || membership.role === "ADMIN") {
          return true;
        }
        return branch.isActive;
      })
      .map((branch) => ({
        id: branch.id,
        companyId: branch.companyId,
        name: branch.name,
        code: branch.code,
        email: branch.email,
        phone: branch.phone,
        addressLine1: branch.addressLine1,
        addressLine2: branch.addressLine2,
        city: branch.city,
        state: branch.state,
        postalCode: branch.postalCode,
        country: branch.country,
        timezone: branch.timezone,
        isHeadquarters: branch.isHeadquarters,
        isWarehouse: branch.isWarehouse ?? true,
        isActive: branch.isActive,
      }));

    return {
      id: membership.company.id,
      name: membership.company.name,
      slug: membership.company.slug,
      legalName: membership.company.legalName,
      industry: membership.company.industry,
      logoUrl: membership.company.logoUrl,
      email: membership.company.email,
      phone: membership.company.phone,
      website: membership.company.website,
      taxId: membership.company.taxId,
      addressLine1: membership.company.addressLine1,
      addressLine2: membership.company.addressLine2,
      city: membership.company.city,
      state: membership.company.state,
      postalCode: membership.company.postalCode,
      country: membership.company.country,
      currency: membership.company.currency,
      timezone: membership.company.timezone,
      fiscalYearStartMonth: membership.company.fiscalYearStartMonth,
      allowNegativeStock: membership.company.allowNegativeStock ?? false,
      isActive: membership.company.isActive,
      onboardingCompletedAt: membership.company.onboardingCompletedAt
        ? membership.company.onboardingCompletedAt.toISOString()
        : null,
      membershipId: membership.id,
      role: membership.role,
      jobTitle: membership.jobTitle,
      isDefault: membership.isDefault,
      allBranches: membership.allBranches,
      defaultBranchId: membership.defaultBranchId,
      memberCount: membership.company._count.memberships,
      branches: visibleBranches,
    };
  });

  if (companies.length === 0) {
    return {
      companies: [],
      activeCompany: null,
      activeBranch: null,
    };
  }

  const activeCompany =
    (sessionActiveCompanyId
      ? companies.find((company) => company.id === sessionActiveCompanyId)
      : undefined) ?? companies[0];

  const activeBranches = activeCompany.branches.filter((branch) => branch.isActive);
  const activeBranch =
    (sessionActiveBranchId
      ? activeBranches.find((branch) => branch.id === sessionActiveBranchId)
      : undefined) ??
    (activeCompany.defaultBranchId
      ? activeBranches.find((branch) => branch.id === activeCompany.defaultBranchId)
      : undefined) ??
    activeBranches[0] ??
    null;

  return {
    companies,
    activeCompany,
    activeBranch,
  };
}

/**
 * Convenience server-component guard resolving an authenticated session and active company workspace.
 */
export async function requireWorkspaceContext(): Promise<{
  session: AuthenticatedSession;
  workspace: ActiveWorkspaceDTO;
}> {
  const session = await requireSession();
  const workspace = await getUserWorkspaceContext(
    session.user.id,
    session.activeCompanyId,
    session.activeBranchId
  );

  return { session, workspace };
}

/**
 * API route guard resolving an authenticated session without redirecting.
 */
export async function requireApiSession(): Promise<AuthenticatedSession> {
  const session = await getApiSession();
  if (!session) {
    throw new TenantAuthorizationError("UNAUTHORIZED", "Authentication required.", 401);
  }
  return session;
}

/**
 * API route guard resolving session AND checking permission against an explicit `companyId`
 * (or the session's active company if omitted). Never trusts client-provided company IDs
 * without verifying live DB membership.
 */
export async function requireApiCompanyPermission(
  permission: CompanyPermission,
  requestedCompanyId?: string | null
): Promise<{
  session: AuthenticatedSession;
  membership: VerifiedMembershipRecord;
}> {
  const session = await requireApiSession();
  const targetCompanyId = requestedCompanyId ?? session.activeCompanyId;

  if (!targetCompanyId) {
    throw new TenantAuthorizationError(
      "NO_ACTIVE_COMPANY",
      "No active company selected. Complete company onboarding first.",
      400
    );
  }

  const membership = await requireCompanyPermission(
    session.user.id,
    targetCompanyId,
    permission
  );

  return { session, membership };
}

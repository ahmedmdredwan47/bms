import "server-only";

import { createHash } from "node:crypto";
import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import { getAuth } from "@/lib/auth/auth";
import type { CompanyRole } from "@/lib/rbac";
import { seedCommercialDataForCompanies } from "@/services/seed-commercial-data";
import { runSeedAccountingBackfill } from "@/services/seed-accounting-data";
import { seedMasterDataForCompanies } from "@/services/seed-master-data";

export interface SeedCompanyDefinition {
  slug: string;
  name: string;
  legalName: string;
  industry: string;
  currency: string;
  timezone: string;
  fiscalYearStartMonth: number;
  email: string;
  phone: string;
  website: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  branches: Array<{
    code: string;
    name: string;
    city: string;
    state?: string;
    postalCode?: string;
    country: string;
    addressLine1: string;
    timezone?: string;
    isHeadquarters: boolean;
  }>;
}

export interface SeedUserDefinition {
  email: string;
  name: string;
  platformRole?: "ADMIN" | "MANAGER" | "STAFF";
  jobTitle: string;
  phone: string;
  timezone: string;
  memberships: Array<{
    companySlug: string;
    role: CompanyRole;
    jobTitle: string;
    defaultBranchCode: string;
    allBranches: boolean;
    assignedBranchCodes?: string[];
    isDefault: boolean;
  }>;
}

export const SEED_COMPANIES: SeedCompanyDefinition[] = [
  {
    slug: "northstar-supply",
    name: "Northstar Supply Co.",
    legalName: "Northstar Commercial Supply LLC",
    industry: "Wholesale & Distribution",
    currency: "USD",
    timezone: "America/Chicago",
    fiscalYearStartMonth: 1,
    email: "ops@northstar.demo",
    phone: "+1-312-555-0140",
    website: "https://northstar-supply.example.com",
    addressLine1: "420 W Huron St, Suite 600",
    city: "Chicago",
    state: "IL",
    postalCode: "60654",
    country: "United States",
    branches: [
      {
        code: "HQ",
        name: "Chicago Headquarters",
        addressLine1: "420 W Huron St, Suite 600",
        city: "Chicago",
        state: "IL",
        postalCode: "60654",
        country: "United States",
        timezone: "America/Chicago",
        isHeadquarters: true,
      },
      {
        code: "NORTH",
        name: "North Hub Warehouse",
        addressLine1: "1105 Industrial Pkwy",
        city: "Minneapolis",
        state: "MN",
        postalCode: "55413",
        country: "United States",
        timezone: "America/Chicago",
        isHeadquarters: false,
      },
      {
        code: "EAST",
        name: "East Fulfillment Center",
        addressLine1: "88 Portside Ave",
        city: "Newark",
        state: "NJ",
        postalCode: "07114",
        country: "United States",
        timezone: "America/New_York",
        isHeadquarters: false,
      },
    ],
  },
  {
    slug: "harbor-retail",
    name: "Harbor Retail Group",
    legalName: "Harbor Retail Group Ltd.",
    industry: "Multi-Branch Retail",
    currency: "GBP",
    timezone: "Europe/London",
    fiscalYearStartMonth: 4,
    email: "hello@harbor.demo",
    phone: "+44-20-7946-0192",
    website: "https://harbor-retail.example.com",
    addressLine1: "14 Bishopsgate",
    city: "London",
    state: "Greater London",
    postalCode: "EC2N 4BQ",
    country: "United Kingdom",
    branches: [
      {
        code: "LDN-HQ",
        name: "London Flagship",
        addressLine1: "14 Bishopsgate",
        city: "London",
        state: "Greater London",
        postalCode: "EC2N 4BQ",
        country: "United Kingdom",
        timezone: "Europe/London",
        isHeadquarters: true,
      },
      {
        code: "MAN-01",
        name: "Manchester Depot",
        addressLine1: "72 Trafford Park Rd",
        city: "Manchester",
        state: "Greater Manchester",
        postalCode: "M17 1AN",
        country: "United Kingdom",
        timezone: "Europe/London",
        isHeadquarters: false,
      },
    ],
  },
  {
    slug: "summit-logistics",
    name: "Summit Logistics Asia",
    legalName: "Summit Logistics Pte. Ltd.",
    industry: "Freight & Logistics",
    currency: "SGD",
    timezone: "Asia/Singapore",
    fiscalYearStartMonth: 1,
    email: "dispatch@summit.demo",
    phone: "+65-6555-0188",
    website: "https://summit-logistics.example.com",
    addressLine1: "8 Marina View, Level 18",
    city: "Singapore",
    state: "Central Singapore",
    postalCode: "018960",
    country: "Singapore",
    branches: [
      {
        code: "SG-HQ",
        name: "Singapore Central Hub",
        addressLine1: "8 Marina View, Level 18",
        city: "Singapore",
        state: "Central Singapore",
        postalCode: "018960",
        country: "Singapore",
        timezone: "Asia/Singapore",
        isHeadquarters: true,
      },
    ],
  },
];

export const SEED_USERS: SeedUserDefinition[] = [
  {
    email: "owner@northstar.demo",
    name: "Elena Vance",
    jobTitle: "Managing Partner",
    phone: "+1-312-555-0101",
    timezone: "America/Chicago",
    memberships: [
      {
        companySlug: "northstar-supply",
        role: "OWNER",
        jobTitle: "Owner & CEO",
        defaultBranchCode: "HQ",
        allBranches: true,
        isDefault: true,
      },
      {
        companySlug: "harbor-retail",
        role: "MANAGER",
        jobTitle: "Advisory Operations Lead",
        defaultBranchCode: "LDN-HQ",
        allBranches: true,
        isDefault: false,
      },
    ],
  },
  {
    email: "admin@northstar.demo",
    name: "Marcus Chen",
    platformRole: "ADMIN",
    jobTitle: "Operations Administrator",
    phone: "+1-312-555-0102",
    timezone: "America/Chicago",
    memberships: [
      {
        companySlug: "northstar-supply",
        role: "ADMIN",
        jobTitle: "VP of Operations",
        defaultBranchCode: "HQ",
        allBranches: true,
        isDefault: true,
      },
    ],
  },
  {
    email: "manager@northstar.demo",
    name: "Priya Patel",
    platformRole: "MANAGER",
    jobTitle: "Regional Warehouse Manager",
    phone: "+1-612-555-0103",
    timezone: "America/Chicago",
    memberships: [
      {
        companySlug: "northstar-supply",
        role: "MANAGER",
        jobTitle: "Regional Manager",
        defaultBranchCode: "NORTH",
        allBranches: false,
        assignedBranchCodes: ["NORTH", "EAST"],
        isDefault: true,
      },
    ],
  },
  {
    email: "staff@northstar.demo",
    name: "Liam O'Connor",
    jobTitle: "Fulfillment Coordinator",
    phone: "+1-973-555-0104",
    timezone: "America/New_York",
    memberships: [
      {
        companySlug: "northstar-supply",
        role: "STAFF",
        jobTitle: "Warehouse Specialist",
        defaultBranchCode: "EAST",
        allBranches: false,
        assignedBranchCodes: ["EAST"],
        isDefault: true,
      },
    ],
  },
  {
    email: "owner@harbor.demo",
    name: "Claire Bennett",
    jobTitle: "Founder & Director",
    phone: "+44-20-7946-0111",
    timezone: "Europe/London",
    memberships: [
      {
        companySlug: "harbor-retail",
        role: "OWNER",
        jobTitle: "Managing Director",
        defaultBranchCode: "LDN-HQ",
        allBranches: true,
        isDefault: true,
      },
    ],
  },
  {
    email: "staff@summit.demo",
    name: "Kenji Sato",
    jobTitle: "Logistics Coordinator",
    phone: "+65-6555-0115",
    timezone: "Asia/Singapore",
    memberships: [
      {
        companySlug: "summit-logistics",
        role: "STAFF",
        jobTitle: "Dispatch Coordinator",
        defaultBranchCode: "SG-HQ",
        allBranches: true,
        isDefault: true,
      },
    ],
  },
];

export interface SeedSummary {
  companiesEnsured: number;
  branchesEnsured: number;
  usersCreated: number;
  usersExisting: number;
  membershipsEnsured: number;
  customersEnsured: number;
  suppliersEnsured: number;
  productsEnsured: number;
  stockBalancesEnsured: number;
  stockMovementsEnsured: number;
  commercialDocsEnsured: number;
}

async function defaultHashPassword(password: string): Promise<string> {
  const authContext = await getAuth().$context;
  return authContext.password.hash(password);
}

/**
 * Idempotently seeds multi-company, multi-branch, and multi-role BMS data.
 * Existing accounts (including bootstrap ADMINs) keep their credentials intact.
 */
export async function seedMultiTenantData(options: {
  demoPassword: string;
  prisma?: PrismaClient;
  hashPassword?: (password: string) => Promise<string>;
}): Promise<SeedSummary> {
  const prisma = options.prisma ?? getPrismaClient();
  const hashPassword = options.hashPassword ?? defaultHashPassword;
  const passwordHash = await hashPassword(options.demoPassword);

  const companyMap = new Map<string, string>();
  const branchMap = new Map<string, Map<string, string>>();

  let branchesEnsured = 0;

  for (const companyDef of SEED_COMPANIES) {
    const company = await prisma.company.upsert({
      where: { slug: companyDef.slug },
      update: {},
      create: {
        slug: companyDef.slug,
        name: companyDef.name,
        legalName: companyDef.legalName,
        industry: companyDef.industry,
        currency: companyDef.currency,
        timezone: companyDef.timezone,
        fiscalYearStartMonth: companyDef.fiscalYearStartMonth,
        email: companyDef.email,
        phone: companyDef.phone,
        website: companyDef.website,
        addressLine1: companyDef.addressLine1,
        city: companyDef.city,
        state: companyDef.state,
        postalCode: companyDef.postalCode,
        country: companyDef.country,
        isActive: true,
        onboardingCompletedAt: new Date(),
      },
    });

    companyMap.set(companyDef.slug, company.id);
    const codeToId = new Map<string, string>();

    for (const branchDef of companyDef.branches) {
      const branch = await prisma.branch.upsert({
        where: {
          companyId_code: {
            companyId: company.id,
            code: branchDef.code,
          },
        },
        update: {},
        create: {
          companyId: company.id,
          code: branchDef.code,
          name: branchDef.name,
          addressLine1: branchDef.addressLine1,
          city: branchDef.city,
          state: branchDef.state ?? null,
          postalCode: branchDef.postalCode ?? null,
          country: branchDef.country,
          timezone: branchDef.timezone ?? companyDef.timezone,
          isHeadquarters: branchDef.isHeadquarters,
          isActive: true,
        },
      });
      codeToId.set(branchDef.code, branch.id);
      branchesEnsured += 1;
    }

    branchMap.set(companyDef.slug, codeToId);
  }

  let usersCreated = 0;
  let usersExisting = 0;
  let membershipsEnsured = 0;
  const companyActorMap = new Map<string, string>();

  for (const userDef of SEED_USERS) {
    let user = await prisma.user.findUnique({
      where: { email: userDef.email },
      select: { id: true, email: true },
    });

    if (!user) {
      user = await prisma.$transaction(
        async (tx) => {
          const created = await tx.user.create({
            data: {
              name: userDef.name,
              email: userDef.email,
              emailVerified: true,
              phone: userDef.phone,
              jobTitle: userDef.jobTitle,
              timezone: userDef.timezone,
              role: userDef.platformRole ?? "STAFF",
              isActive: true,
            },
            select: { id: true, email: true },
          });

          await tx.account.create({
            data: {
              userId: created.id,
              providerId: "credential",
              accountId: created.id,
              password: passwordHash,
            },
          });

          return created;
        },
        { maxWait: 10_000, timeout: 30_000 }
      );
      usersCreated += 1;
    } else {
      usersExisting += 1;
    }

    for (const membershipDef of userDef.memberships) {
      const companyId = companyMap.get(membershipDef.companySlug);
      const companyBranches = branchMap.get(membershipDef.companySlug);
      if (!companyId || !companyBranches) continue;

      const defaultBranchId =
        companyBranches.get(membershipDef.defaultBranchCode) ?? null;

      const existingMembership = await prisma.companyMembership.findUnique({
        where: {
          userId_companyId: {
            userId: user.id,
            companyId,
          },
        },
        select: { id: true },
      });

      if (!existingMembership) {
        const membership = await prisma.companyMembership.create({
          data: {
            userId: user.id,
            companyId,
            role: membershipDef.role,
            status: "ACTIVE",
            jobTitle: membershipDef.jobTitle,
            defaultBranchId,
            allBranches: membershipDef.allBranches,
            isDefault: membershipDef.isDefault,
          },
        });

        if (!membershipDef.allBranches && membershipDef.assignedBranchCodes) {
          const branchIds = membershipDef.assignedBranchCodes
            .map((code) => companyBranches.get(code))
            .filter((id): id is string => Boolean(id));

          if (branchIds.length > 0) {
            await prisma.membershipBranchAccess.createMany({
              data: branchIds.map((branchId) => ({
                companyId,
                membershipId: membership.id,
                branchId,
              })),
            });
          }
        }
      }

      membershipsEnsured += 1;
      if (
        membershipDef.role === "OWNER" ||
        !companyActorMap.has(membershipDef.companySlug)
      ) {
        companyActorMap.set(membershipDef.companySlug, user.id);
      }
    }
  }

  // Ensure a sample pending invitation exists idempotently for Northstar Supply Co.
  const northstarId = companyMap.get("northstar-supply");
  const eastBranchId = branchMap.get("northstar-supply")?.get("EAST") ?? null;
  if (northstarId) {
    const existingInvite = await prisma.companyInvitation.findFirst({
      where: {
        companyId: northstarId,
        email: "new.hire@northstar.demo",
        status: "PENDING",
      },
      select: { id: true },
    });

    if (!existingInvite) {
      const tokenHash = createHash("sha256")
        .update("seed-northstar-invite-token")
        .digest("hex");
      await prisma.companyInvitation.upsert({
        where: { tokenHash },
        update: {},
        create: {
          companyId: northstarId,
          branchId: eastBranchId,
          email: "new.hire@northstar.demo",
          role: "STAFF",
          allBranches: false,
          tokenHash,
          status: "PENDING",
          expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        },
      });
    }
  }

  const masterSummary = await seedMasterDataForCompanies(
    prisma,
    companyMap,
    branchMap,
    companyActorMap
  );

  const commercialDocsEnsured = await seedCommercialDataForCompanies(
    prisma,
    companyMap,
    branchMap,
    companyActorMap
  );

  await runSeedAccountingBackfill(prisma);

  return {
    companiesEnsured: SEED_COMPANIES.length,
    branchesEnsured,
    usersCreated,
    usersExisting,
    membershipsEnsured,
    ...masterSummary,
    commercialDocsEnsured,
  };
}

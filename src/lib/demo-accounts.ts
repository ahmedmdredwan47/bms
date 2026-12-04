import type { CompanyRole } from "@/lib/rbac";

export const PUBLIC_DEMO_PASSWORD =
  process.env.NEXT_PUBLIC_DEMO_PASSWORD?.trim() || "CoreBmsDemo!2026";

export const DEMO_COMPANY_SLUGS = [
  "northstar-supply",
  "harbor-retail",
  "summit-logistics",
] as const;

export interface DemoAccountInfo {
  email: string;
  name: string;
  companyRole: CompanyRole;
  platformRole: "ADMIN" | "MANAGER" | "STAFF";
  roleBadge: string;
  companyName: string;
  branchScope: string;
  exploreSummary: string;
  tier: "primary" | "secondary";
}

export const DEMO_ACCOUNTS: readonly DemoAccountInfo[] = [
  {
    email: "owner@northstar.demo",
    name: "Elena Vance",
    companyRole: "OWNER",
    platformRole: "STAFF",
    roleBadge: "Owner",
    companyName: "Northstar Supply Co.",
    branchScope: "All branches (HQ, NORTH, EAST) + Harbor Retail",
    exploreSummary:
      "Unrestricted workspace access: company settings, team & role management, multi-company switching, approvals, and full accounting.",
    tier: "primary",
  },
  {
    email: "admin@northstar.demo",
    name: "Marcus Chen",
    companyRole: "ADMIN",
    platformRole: "ADMIN",
    roleBadge: "System Admin",
    companyName: "Northstar Supply Co.",
    branchScope: "All branches (HQ, NORTH, EAST)",
    exploreSummary:
      "Platform & workspace administration: branch setup, member invitations, audit logs, chart of accounts, sales, purchasing, and inventory.",
    tier: "primary",
  },
  {
    email: "manager@northstar.demo",
    name: "Priya Patel",
    companyRole: "MANAGER",
    platformRole: "MANAGER",
    roleBadge: "Manager",
    companyName: "Northstar Supply Co.",
    branchScope: "NORTH & EAST warehouses",
    exploreSummary:
      "Regional operations lead: approve orders & expenses, adjust or transfer stock, review accounting, and invite staff.",
    tier: "primary",
  },
  {
    email: "staff@northstar.demo",
    name: "Liam O'Connor",
    companyRole: "STAFF",
    platformRole: "STAFF",
    roleBadge: "Staff",
    companyName: "Northstar Supply Co.",
    branchScope: "EAST fulfillment center only",
    exploreSummary:
      "Least-privilege day-to-day operations: create quotations & orders and view customers & stock (accounting, reports, and admin settings restricted).",
    tier: "primary",
  },
  {
    email: "owner@harbor.demo",
    name: "Claire Bennett",
    companyRole: "OWNER",
    platformRole: "STAFF",
    roleBadge: "Owner (UK)",
    companyName: "Harbor Retail Group (GBP)",
    branchScope: "All branches (LDN-HQ, MAN-01)",
    exploreSummary:
      "Isolated multi-tenant UK retail workspace in GBP with London & Manchester branches.",
    tier: "secondary",
  },
  {
    email: "staff@summit.demo",
    name: "Kenji Sato",
    companyRole: "STAFF",
    platformRole: "STAFF",
    roleBadge: "Staff (SG)",
    companyName: "Summit Logistics Asia (SGD)",
    branchScope: "SG-HQ",
    exploreSummary:
      "Isolated Singapore freight workspace in SGD with single-branch staff permissions.",
    tier: "secondary",
  },
];

const DEMO_COMPANY_SLUG_SET = new Set<string>(DEMO_COMPANY_SLUGS);
const DEMO_USER_EMAIL_SET = new Set<string>(
  DEMO_ACCOUNTS.map((account) => account.email.toLowerCase())
);

export function isDemoCompanySlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return DEMO_COMPANY_SLUG_SET.has(slug.trim().toLowerCase());
}

export function isDemoUserEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return DEMO_USER_EMAIL_SET.has(email.trim().toLowerCase());
}

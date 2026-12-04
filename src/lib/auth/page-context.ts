import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireWorkspaceContext, type CompanySummaryDTO } from "@/lib/auth/tenant";
import { hasCompanyPermission, type CompanyPermission } from "@/lib/rbac";

export interface AuthorizedModuleContext {
  userId: string;
  company: CompanySummaryDTO;
  canWrite: boolean;
  canApprove: boolean;
  canArchive: boolean;
  canAdjustInventory: boolean;
  canTransferInventory: boolean;
  canManageBranches: boolean;
  canUpdateCompany: boolean;
  canReadAccounting: boolean;
  canPostAccounting: boolean;
  canManageAccounting: boolean;
}

/**
 * Resolves authenticated workspace context for App Router Server Components
 * and enforces the required company-level permission.
 */
export async function requireAuthorizedModuleContext(
  permission: CompanyPermission = "operations:read"
): Promise<AuthorizedModuleContext> {
  await connection();
  const { session, workspace } = await requireWorkspaceContext();

  if (!workspace.activeCompany) {
    redirect("/onboarding");
  }

  const company = workspace.activeCompany;
  if (!hasCompanyPermission(company.role, permission)) {
    redirect("/");
  }

  return {
    userId: session.user.id,
    company,
    canWrite: hasCompanyPermission(company.role, "operations:write"),
    canApprove: hasCompanyPermission(company.role, "operations:approve"),
    canArchive: hasCompanyPermission(company.role, "operations:archive"),
    canAdjustInventory: hasCompanyPermission(company.role, "inventory:adjust"),
    canTransferInventory: hasCompanyPermission(company.role, "inventory:transfer"),
    canManageBranches: hasCompanyPermission(company.role, "branch:create"),
    canUpdateCompany: hasCompanyPermission(company.role, "company:update"),
    canReadAccounting: hasCompanyPermission(company.role, "accounting:read"),
    canPostAccounting: hasCompanyPermission(company.role, "accounting:post"),
    canManageAccounting: hasCompanyPermission(company.role, "accounting:manage"),
  };
}

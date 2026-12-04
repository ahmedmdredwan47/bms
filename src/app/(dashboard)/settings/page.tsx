import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SettingsView } from "@/components/modules/settings-view";
import { SystemStatusCard } from "@/components/system/system-status-card";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireWorkspaceContext } from "@/lib/auth/tenant";
import { hasCompanyPermission } from "@/lib/rbac";
import { getCompanyAccessOverview } from "@/services/company.service";

export const metadata: Metadata = {
  title: "Company Settings",
};

async function SettingsServerContent() {
  await connection();
  const { session, workspace } = await requireWorkspaceContext();

  if (!workspace.activeCompany) {
    redirect("/onboarding");
  }

  const company = workspace.activeCompany;
  const canReadMembers = hasCompanyPermission(company.role, "member:read");
  const accessOverview = canReadMembers
    ? await getCompanyAccessOverview(session.user.id, company.id)
    : { members: [], invitations: [], auditLogs: [] };

  return (
    <SettingsView
      liveCompany={company}
      currentUserId={session.user.id}
      members={accessOverview.members}
      invitations={accessOverview.invitations}
      auditLogs={accessOverview.auditLogs}
      systemStatusSlot={
        <Suspense
          fallback={
            <Card>
              <CardHeader>
                <CardTitle>System Readiness</CardTitle>
                <CardDescription>
                  Checking application and database status...
                </CardDescription>
              </CardHeader>
            </Card>
          }
        >
          <SystemStatusCard />
        </Suspense>
      }
    />
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <CardHeader>
            <CardTitle>Company Settings</CardTitle>
            <CardDescription>
              Verifying tenant authorization and loading company settings...
            </CardDescription>
          </CardHeader>
        </Card>
      }
    >
      <SettingsServerContent />
    </Suspense>
  );
}

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { UserProfileMenu } from "@/components/layout/user-profile-menu";
import { requireSession } from "@/lib/auth/session";
import { getUserWorkspaceContext } from "@/lib/auth/tenant";

export async function WorkspaceGate({ children }: { children: React.ReactNode }) {
  await connection();
  const session = await requireSession("/sign-in");
  const workspace = await getUserWorkspaceContext(
    session.user.id,
    session.activeCompanyId,
    session.activeBranchId
  );

  if (workspace.companies.length === 0) {
    redirect("/onboarding");
  }

  return (
    <DashboardShell
      initialWorkspace={workspace}
      userProfileSlot={
        <UserProfileMenu
          user={session.user}
          activeRole={workspace.activeCompany?.role ?? null}
        />
      }
    >
      {children}
    </DashboardShell>
  );
}

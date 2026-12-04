import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ShieldAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireWorkspaceContext } from "@/lib/auth/tenant";
import { hasCompanyPermission, type CompanyPermission } from "@/lib/rbac";

export async function ProtectedPageGate({
  permission = "operations:read",
  children,
}: {
  permission?: CompanyPermission;
  children: React.ReactNode;
}) {
  await connection();
  const { workspace } = await requireWorkspaceContext();

  if (!workspace.activeCompany) {
    redirect("/onboarding");
  }

  if (!hasCompanyPermission(workspace.activeCompany.role, permission)) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="text-destructive size-5" aria-hidden="true" />
            Access Restricted
          </CardTitle>
          <CardDescription>
            Your role ({workspace.activeCompany.role}) does not include the{" "}
            <code>{permission}</code> permission required for this page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Return to Dashboard
          </Link>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}

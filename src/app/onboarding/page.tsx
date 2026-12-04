import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { CompanyOnboardingForm } from "@/components/onboarding/company-onboarding-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth/session";
import { getUserWorkspaceContext } from "@/lib/auth/tenant";
import { listPendingInvitationsForEmail } from "@/services/company.service";

export const metadata: Metadata = {
  title: "Company Onboarding",
};

async function OnboardingContent({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; mode?: string }>;
}) {
  await connection();
  const [session, resolvedParams] = await Promise.all([
    requireSession("/sign-in"),
    searchParams,
  ]);

  const [workspace, pendingInvitations] = await Promise.all([
    getUserWorkspaceContext(
      session.user.id,
      session.activeCompanyId,
      session.activeBranchId
    ),
    listPendingInvitationsForEmail(session.user.email),
  ]);

  const hasExistingCompanies = workspace.companies.length > 0;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {hasExistingCompanies ? (
            <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              <ArrowLeft />
              Back to dashboard
            </Link>
          ) : (
            <span className="text-muted-foreground text-xs font-medium">
              Signed in as {session.user.email}
            </span>
          )}
        </div>
        <SignOutButton />
      </div>

      <CompanyOnboardingForm
        userEmail={session.user.email}
        userName={session.user.name}
        pendingInvitations={pendingInvitations}
        inviteToken={resolvedParams.invite}
        hasExistingCompanies={hasExistingCompanies}
      />
    </div>
  );
}

export default function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; mode?: string }>;
}) {
  return (
    <main className="bg-muted/30 min-h-screen px-4 py-10 sm:px-6">
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-3xl">
            <Card>
              <CardHeader>
                <CardTitle>Company Onboarding</CardTitle>
                <CardDescription>
                  Preparing your workspace setup and checking invitations...
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        }
      >
        <OnboardingContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

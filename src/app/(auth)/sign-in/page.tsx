import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SignInWorkspace } from "@/components/auth/sign-in-workspace";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";
import { getSession } from "@/lib/auth/session";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

async function SignInContent({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  await connection();
  const [session, resolvedParams] = await Promise.all([getSession(), searchParams]);
  const callbackUrl = sanitizeRedirectPath(resolvedParams.callbackUrl);

  if (session) {
    redirect(callbackUrl);
  }

  const showDemoGuide = process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN !== "false";

  return <SignInWorkspace callbackUrl={callbackUrl} showDemoGuide={showDemoGuide} />;
}

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  return (
    <main className="bg-muted/30 flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full">
        <Suspense
          fallback={
            <div className="mx-auto w-full max-w-md">
              <Card>
                <CardHeader>
                  <CardTitle>Sign in to CoreBMS</CardTitle>
                  <CardDescription>Checking active session...</CardDescription>
                </CardHeader>
              </Card>
            </div>
          }
        >
          <SignInContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

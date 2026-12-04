import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ShieldCheck } from "lucide-react";
import { SignInForm } from "@/components/auth/sign-in-form";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";
import { getSession } from "@/lib/auth/session";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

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

  return (
    <Card>
      <CardHeader className="space-y-1">
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-primary size-5" />
          <CardTitle>Sign in to CoreBMS</CardTitle>
        </div>
        <CardDescription>
          Access your multi-company business workspace with your credentials.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SignInForm callbackUrl={callbackUrl} />
        <p className="text-muted-foreground text-center text-xs">
          New to CoreBMS?{" "}
          <Link
            href="/sign-up"
            className="text-primary font-medium underline underline-offset-4"
          >
            Create an account
          </Link>
        </p>
      </CardContent>
      <CardFooter className="text-muted-foreground justify-between text-xs">
        <span>Protected by Better Auth &amp; PostgreSQL sessions</span>
        <span>Multi-tenant RBAC</span>
      </CardFooter>
    </Card>
  );
}

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  return (
    <main className="bg-muted/30 flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-4">
        <Suspense
          fallback={
            <Card>
              <CardHeader>
                <CardTitle>Sign in to CoreBMS</CardTitle>
                <CardDescription>Checking active session...</CardDescription>
              </CardHeader>
            </Card>
          }
        >
          <SignInContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Building2 } from "lucide-react";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { getSession } from "@/lib/auth/session";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

async function SignUpContent({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; email?: string }>;
}) {
  await connection();
  const [session, resolvedParams] = await Promise.all([getSession(), searchParams]);

  if (session) {
    redirect(
      resolvedParams.invite
        ? `/onboarding?invite=${encodeURIComponent(resolvedParams.invite)}`
        : "/"
    );
  }

  return (
    <Card>
      <CardHeader className="space-y-1">
        <div className="flex items-center gap-2">
          <Building2 className="text-primary size-5" />
          <CardTitle>Create your CoreBMS account</CardTitle>
        </div>
        <CardDescription>
          Register securely and onboard your company workspace in minutes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SignUpForm
          defaultEmail={resolvedParams.email ?? ""}
          inviteToken={resolvedParams.invite}
        />
        <p className="text-muted-foreground text-center text-xs">
          Already have an account?{" "}
          <Link
            href="/sign-in"
            className="text-primary font-medium underline underline-offset-4"
          >
            Sign in
          </Link>
        </p>
      </CardContent>
      <CardFooter className="text-muted-foreground justify-between text-xs">
        <span>Scrypt password hashing</span>
        <span>PostgreSQL session store</span>
      </CardFooter>
    </Card>
  );
}

export default function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; email?: string }>;
}) {
  return (
    <main className="bg-muted/30 flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-4">
        <Suspense
          fallback={
            <Card>
              <CardHeader>
                <CardTitle>Create your CoreBMS account</CardTitle>
                <CardDescription>Loading registration form...</CardDescription>
              </CardHeader>
            </Card>
          }
        >
          <SignUpContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

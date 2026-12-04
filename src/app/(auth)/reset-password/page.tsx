import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { KeyRound } from "lucide-react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

async function ResetPasswordContent({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  await connection();
  const resolved = await searchParams;
  const token = resolved.error ? undefined : resolved.token;

  return (
    <Card>
      <CardHeader className="space-y-1">
        <div className="flex items-center gap-2">
          <KeyRound className="text-primary size-5" />
          <CardTitle>Choose a new password</CardTitle>
        </div>
        <CardDescription>
          Enter a strong password (8+ characters with letters and numbers).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ResetPasswordForm token={token} />
        <p className="text-muted-foreground text-center text-xs">
          <Link
            href="/sign-in"
            className="text-primary font-medium underline underline-offset-4"
          >
            Back to sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  return (
    <main className="bg-muted/30 flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-4">
        <Suspense
          fallback={
            <Card>
              <CardHeader>
                <CardTitle>Choose a new password</CardTitle>
                <CardDescription>Verifying reset token...</CardDescription>
              </CardHeader>
            </Card>
          }
        >
          <ResetPasswordContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

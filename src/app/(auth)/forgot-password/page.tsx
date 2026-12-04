import Link from "next/link";
import { KeyRound } from "lucide-react";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function ForgotPasswordPage() {
  return (
    <main className="bg-muted/30 flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-4">
        <Card>
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <KeyRound className="text-primary size-5" />
              <CardTitle>Reset your password</CardTitle>
            </div>
            <CardDescription>
              Enter your work email and we will send you a link to choose a new password.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ForgotPasswordForm />
            <p className="text-muted-foreground text-center text-xs">
              Remembered your password?{" "}
              <Link
                href="/sign-in"
                className="text-primary font-medium underline underline-offset-4"
              >
                Back to sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

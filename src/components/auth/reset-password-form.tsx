"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, LockKeyhole } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { strongPasswordSchema } from "@/validation/auth.schema";

const resetPasswordFormSchema = z
  .object({
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Please confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type ResetPasswordFormInput = z.infer<typeof resetPasswordFormSchema>;

export function ResetPasswordForm({ token }: { token?: string }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormInput>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
  });

  if (!token) {
    return (
      <div
        role="alert"
        className="border-destructive/30 bg-destructive/10 text-destructive space-y-2 rounded-lg border px-3 py-3 text-sm"
      >
        <p className="font-medium">Invalid or missing reset token</p>
        <p className="text-xs">
          Please request a new password reset link from the{" "}
          <Link href="/forgot-password" className="underline">
            forgot password page
          </Link>
          .
        </p>
      </div>
    );
  }

  async function onSubmit(values: ResetPasswordFormInput) {
    setServerError(null);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPassword: values.newPassword,
          token,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        setServerError(
          payload.message ||
            payload.error ||
            "This reset link is invalid or expired. Please request a new one."
        );
        return;
      }

      setCompleted(true);
      setTimeout(() => {
        router.push("/sign-in");
      }, 1500);
    } catch {
      setServerError("Authentication service is unavailable. Please try again later.");
    }
  }

  if (completed) {
    return (
      <div
        role="status"
        className="border-primary/20 bg-primary/5 text-foreground space-y-2 rounded-lg border px-4 py-3 text-sm"
      >
        <div className="flex items-center gap-2 font-medium">
          <CheckCircle2 className="text-primary size-4" />
          Password updated
        </div>
        <p className="text-muted-foreground text-xs">
          Your password has been reset. Redirecting you to sign in...
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError ? (
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2.5 text-sm"
        >
          {serverError}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="reset-password">New password</Label>
        <Input
          id="reset-password"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          aria-invalid={Boolean(errors.newPassword)}
          disabled={isSubmitting}
          {...register("newPassword")}
        />
        {errors.newPassword ? (
          <p className="text-destructive text-xs" role="alert">
            {errors.newPassword.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="reset-confirm-password">Confirm new password</Label>
        <Input
          id="reset-confirm-password"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          aria-invalid={Boolean(errors.confirmPassword)}
          disabled={isSubmitting}
          {...register("confirmPassword")}
        />
        {errors.confirmPassword ? (
          <p className="text-destructive text-xs" role="alert">
            {errors.confirmPassword.message}
          </p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? (
          <>
            <Loader2 className="animate-spin" />
            Updating password...
          </>
        ) : (
          <>
            <LockKeyhole />
            Update password
          </>
        )}
      </Button>
    </form>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, LockKeyhole } from "lucide-react";
import { authClient } from "@/lib/auth/auth-client";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";
import { signInSchema, type SignInInput } from "@/validation/auth.schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface DemoSignInTrigger {
  email: string;
  password: string;
  requestId: number;
}

export interface SignInFormProps {
  callbackUrl?: string;
  demoTrigger?: DemoSignInTrigger | null;
  onSubmittingChange?: (submitting: boolean) => void;
}

export function SignInForm({
  callbackUrl,
  demoTrigger,
  onSubmittingChange,
}: SignInFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [isDemoSubmitting, setIsDemoSubmitting] = useState(false);
  const lastDemoRequestIdRef = useRef<number | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const effectiveSubmitting = isSubmitting || isDemoSubmitting;

  useEffect(() => {
    onSubmittingChange?.(effectiveSubmitting);
  }, [effectiveSubmitting, onSubmittingChange]);

  const submitCredentials = useCallback(
    async (values: SignInInput) => {
      setServerError(null);

      try {
        const response = await authClient.signIn.email({
          email: values.email.trim().toLowerCase(),
          password: values.password,
        });

        if (response.error) {
          setServerError(
            response.error.message || "Unable to sign in with the provided credentials."
          );
          return;
        }

        router.push(sanitizeRedirectPath(callbackUrl));
        router.refresh();
      } catch {
        setServerError(
          "Authentication service is unavailable. Verify database and environment configuration."
        );
      }
    },
    [callbackUrl, router]
  );

  useEffect(() => {
    if (!demoTrigger || lastDemoRequestIdRef.current === demoTrigger.requestId) {
      return;
    }

    lastDemoRequestIdRef.current = demoTrigger.requestId;
    setValue("email", demoTrigger.email, { shouldValidate: true });
    setValue("password", demoTrigger.password, { shouldValidate: true });
    setIsDemoSubmitting(true);
    void submitCredentials({
      email: demoTrigger.email,
      password: demoTrigger.password,
    }).finally(() => {
      setIsDemoSubmitting(false);
    });
  }, [demoTrigger, setValue, submitCredentials]);

  async function onSubmit(values: SignInInput) {
    await submitCredentials(values);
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
        <Label htmlFor="email">Work email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="owner@company.com"
          aria-invalid={Boolean(errors.email)}
          disabled={effectiveSubmitting}
          {...register("email")}
        />
        {errors.email ? (
          <p className="text-destructive text-xs" role="alert">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link
            href="/forgot-password"
            className="text-muted-foreground hover:text-primary text-xs underline-offset-4 hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          aria-invalid={Boolean(errors.password)}
          disabled={effectiveSubmitting}
          {...register("password")}
        />
        {errors.password ? (
          <p className="text-destructive text-xs" role="alert">
            {errors.password.message}
          </p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" disabled={effectiveSubmitting}>
        {effectiveSubmitting ? (
          <>
            <Loader2 className="animate-spin" />
            Signing in...
          </>
        ) : (
          <>
            <LockKeyhole />
            Sign in
          </>
        )}
      </Button>
    </form>
  );
}

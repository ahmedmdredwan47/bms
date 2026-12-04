"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, UserPlus } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signUpSchema } from "@/validation/auth.schema";

const signUpFormSchema = signUpSchema
  .extend({
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type SignUpFormValues = z.input<typeof signUpFormSchema>;

export interface SignUpFormProps {
  defaultEmail?: string;
  inviteToken?: string;
}

export function SignUpForm({ defaultEmail = "", inviteToken }: SignUpFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpFormValues>({
    resolver: zodResolver(signUpFormSchema),
    defaultValues: {
      name: "",
      email: defaultEmail,
      password: "",
      confirmPassword: "",
      inviteToken: inviteToken ?? "",
    },
  });

  async function onSubmit(values: SignUpFormValues) {
    setServerError(null);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: values.name,
          email: values.email,
          password: values.password,
          inviteToken: values.inviteToken || undefined,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        acceptedCompanyId?: string | null;
      };

      if (!response.ok) {
        setServerError(
          payload.error ||
            "Unable to complete account registration. Please check your details."
        );
        return;
      }

      router.push(payload.acceptedCompanyId ? "/" : "/onboarding");
      router.refresh();
    } catch {
      setServerError("Registration service is unavailable. Please try again.");
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {inviteToken ? (
        <div className="border-primary/20 bg-primary/5 text-foreground rounded-lg border px-3 py-2.5 text-xs">
          You are registering with a company invitation link. Your workspace membership
          will be activated automatically upon sign-up.
        </div>
      ) : null}

      {serverError ? (
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2.5 text-sm"
        >
          {serverError}
        </div>
      ) : null}

      <input type="hidden" {...register("inviteToken")} />

      <div className="space-y-1.5">
        <Label htmlFor="signup-name">Full name</Label>
        <Input
          id="signup-name"
          type="text"
          autoComplete="name"
          placeholder="Elena Vance"
          aria-invalid={Boolean(errors.name)}
          disabled={isSubmitting}
          {...register("name")}
        />
        {errors.name ? (
          <p className="text-destructive text-xs" role="alert">
            {errors.name.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="signup-email">Work email</Label>
        <Input
          id="signup-email"
          type="email"
          autoComplete="email"
          placeholder="elena@company.com"
          aria-invalid={Boolean(errors.email)}
          disabled={isSubmitting}
          {...register("email")}
        />
        {errors.email ? (
          <p className="text-destructive text-xs" role="alert">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="signup-password">Password</Label>
        <Input
          id="signup-password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 characters with letters & numbers"
          aria-invalid={Boolean(errors.password)}
          disabled={isSubmitting}
          {...register("password")}
        />
        {errors.password ? (
          <p className="text-destructive text-xs" role="alert">
            {errors.password.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="signup-confirm-password">Confirm password</Label>
        <Input
          id="signup-confirm-password"
          type="password"
          autoComplete="new-password"
          placeholder="Repeat password"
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
            Creating account...
          </>
        ) : (
          <>
            <UserPlus />
            Create account
          </>
        )}
      </Button>
    </form>
  );
}

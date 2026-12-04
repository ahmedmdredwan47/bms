"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { DemoAccountsPanel } from "@/components/auth/demo-accounts-panel";
import { SignInForm, type DemoSignInTrigger } from "@/components/auth/sign-in-form";
import { PUBLIC_DEMO_PASSWORD, type DemoAccountInfo } from "@/lib/demo-accounts";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export interface SignInWorkspaceProps {
  callbackUrl?: string;
  showDemoGuide?: boolean;
}

export function SignInWorkspace({
  callbackUrl,
  showDemoGuide = true,
}: SignInWorkspaceProps) {
  const [demoTrigger, setDemoTrigger] = useState<DemoSignInTrigger | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeDemoEmail, setActiveDemoEmail] = useState<string | null>(null);
  const requestCounterRef = useRef(0);

  function handleLoginAsDemo(account: DemoAccountInfo) {
    if (isSubmitting) {
      return;
    }

    requestCounterRef.current += 1;
    setActiveDemoEmail(account.email);
    setDemoTrigger({
      email: account.email,
      password: PUBLIC_DEMO_PASSWORD,
      requestId: requestCounterRef.current,
    });
  }

  const signInCard = (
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
        <SignInForm
          callbackUrl={callbackUrl}
          demoTrigger={demoTrigger}
          onSubmittingChange={(submitting) => {
            setIsSubmitting(submitting);
            if (!submitting) {
              setActiveDemoEmail(null);
            }
          }}
        />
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

  if (!showDemoGuide) {
    return <div className="mx-auto w-full max-w-md space-y-4">{signInCard}</div>;
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-start gap-6 lg:grid-cols-12">
      <div className="lg:col-span-5">{signInCard}</div>
      <div className="lg:col-span-7">
        <DemoAccountsPanel
          isSubmitting={isSubmitting}
          activeDemoEmail={activeDemoEmail}
          onLoginAsDemo={handleLoginAsDemo}
        />
      </div>
    </div>
  );
}

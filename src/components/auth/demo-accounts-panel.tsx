"use client";

import { useState } from "react";
import {
  Building2,
  Check,
  Copy,
  KeyRound,
  Loader2,
  LogIn,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  DEMO_ACCOUNTS,
  PUBLIC_DEMO_PASSWORD,
  type DemoAccountInfo,
} from "@/lib/demo-accounts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export interface DemoAccountsPanelProps {
  isSubmitting: boolean;
  activeDemoEmail: string | null;
  onLoginAsDemo: (account: DemoAccountInfo) => void;
}

function getRoleBadgeVariant(
  role: DemoAccountInfo["companyRole"]
): "default" | "secondary" | "outline" {
  switch (role) {
    case "OWNER":
      return "default";
    case "ADMIN":
      return "secondary";
    case "MANAGER":
    case "STAFF":
      return "outline";
  }
}

export function DemoAccountsPanel({
  isSubmitting,
  activeDemoEmail,
  onLoginAsDemo,
}: DemoAccountsPanelProps) {
  const [copiedPassword, setCopiedPassword] = useState(false);

  const primaryAccounts = DEMO_ACCOUNTS.filter((account) => account.tier === "primary");
  const secondaryAccounts = DEMO_ACCOUNTS.filter(
    (account) => account.tier === "secondary"
  );

  async function handleCopyPassword() {
    try {
      await navigator.clipboard.writeText(PUBLIC_DEMO_PASSWORD);
      setCopiedPassword(true);
      window.setTimeout(() => setCopiedPassword(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts; password remains visible in text.
    }
  }

  return (
    <Card className="border-primary/20 shadow-sm">
      <CardHeader className="space-y-2 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="text-primary size-5" />
            <CardTitle className="text-lg">Explore Demo Accounts</CardTitle>
          </div>
          <Badge variant="secondary" className="font-medium">
            Public Demo Credentials
          </Badge>
        </div>
        <CardDescription>
          Test role-based access control (RBAC) and branch isolation across{" "}
          <span className="text-foreground font-medium">Northstar Supply Co.</span> and
          additional demo workspaces.
        </CardDescription>

        <div className="bg-muted/60 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
          <div className="flex items-center gap-2">
            <KeyRound className="text-muted-foreground size-3.5 shrink-0" />
            <span className="text-muted-foreground">Shared public demo password:</span>
            <code className="bg-background rounded border px-1.5 py-0.5 font-mono font-semibold">
              {PUBLIC_DEMO_PASSWORD}
            </code>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={handleCopyPassword}
          >
            {copiedPassword ? (
              <>
                <Check className="size-3.5" />
                Copied
              </>
            ) : (
              <>
                <Copy className="size-3.5" />
                Copy
              </>
            )}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {primaryAccounts.map((account) => {
            const isActiveLoading =
              isSubmitting &&
              activeDemoEmail?.toLowerCase() === account.email.toLowerCase();

            return (
              <div
                key={account.email}
                className="bg-card hover:border-primary/40 flex flex-col justify-between gap-3 rounded-lg border p-3.5 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm leading-tight font-semibold">
                        {account.name}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {account.branchScope}
                      </p>
                    </div>
                    <Badge variant={getRoleBadgeVariant(account.companyRole)}>
                      {account.roleBadge}
                    </Badge>
                  </div>

                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {account.exploreSummary}
                  </p>

                  <div className="bg-muted/40 space-y-1 rounded-md border px-2.5 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Email:</span>
                      <code className="font-mono font-medium">{account.email}</code>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Password:</span>
                      <code className="font-mono">{PUBLIC_DEMO_PASSWORD}</code>
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  disabled={isSubmitting}
                  onClick={() => onLoginAsDemo(account)}
                >
                  {isActiveLoading ? (
                    <>
                      <Loader2 className="animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      <LogIn />
                      Login as Demo
                    </>
                  )}
                </Button>
              </div>
            );
          })}
        </div>

        {secondaryAccounts.length > 0 ? (
          <div className="space-y-2 border-t pt-3">
            <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
              <Building2 className="size-3.5" />
              <span>Additional Isolated Demo Workspaces</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {secondaryAccounts.map((account) => {
                const isActiveLoading =
                  isSubmitting &&
                  activeDemoEmail?.toLowerCase() === account.email.toLowerCase();

                return (
                  <div
                    key={account.email}
                    className="bg-muted/30 flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold">
                          {account.name}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {account.roleBadge}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground truncate text-[11px]">
                        {account.companyName}
                      </p>
                      <p className="text-muted-foreground truncate font-mono text-[11px]">
                        {account.email}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 text-xs"
                      disabled={isSubmitting}
                      onClick={() => onLoginAsDemo(account)}
                    >
                      {isActiveLoading ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        "Login as Demo"
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="text-muted-foreground flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-[11px] leading-relaxed">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Public portfolio sandbox: all credentials above are public demo accounts
            isolated to demo companies. Core demo passwords, roles, and branches are
            protected against destructive changes.
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

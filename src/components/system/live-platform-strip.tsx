import Link from "next/link";
import { connection } from "next/server";
import { Database, Lock, Server } from "lucide-react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";
import { getSystemHealth } from "@/services/health.service";

export async function LivePlatformStrip() {
  await connection();
  const [health, session] = await Promise.all([getSystemHealth(), getSession()]);

  const dbStatus =
    health.checks.database.status === "up"
      ? ("healthy" as const)
      : health.checks.database.status === "unconfigured"
        ? ("unconfigured" as const)
        : ("degraded" as const);

  return (
    <Card size="sm" className="border-border bg-card">
      <CardContent className="flex flex-col gap-3 py-1 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <div className="flex items-center gap-2">
            <Server className="text-muted-foreground size-3.5" aria-hidden="true" />
            <span className="text-muted-foreground">Runtime:</span>
            <StatusBadge status="live_database" label={`Up (${health.uptimeSeconds}s)`} />
          </div>

          <div className="flex items-center gap-2">
            <Database className="text-muted-foreground size-3.5" aria-hidden="true" />
            <span className="text-muted-foreground">PostgreSQL:</span>
            <StatusBadge
              status={dbStatus}
              label={
                health.checks.database.latencyMs !== null
                  ? `${health.checks.database.status} (${health.checks.database.latencyMs}ms)`
                  : health.checks.database.message
              }
            />
          </div>

          <div className="flex items-center gap-2">
            <Lock className="text-muted-foreground size-3.5" aria-hidden="true" />
            <span className="text-muted-foreground">Session:</span>
            {session ? (
              <span className="text-foreground font-medium">
                {session.user.email} · Signed in ({session.user.role})
              </span>
            ) : (
              <span className="text-muted-foreground">
                No active session (Guest preview)
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            href="/settings"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            System diagnostics
          </Link>
          {session ? (
            <SignOutButton />
          ) : (
            <Link href="/sign-in" className={buttonVariants({ size: "sm" })}>
              Sign in
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

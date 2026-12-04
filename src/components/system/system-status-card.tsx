import Link from "next/link";
import { connection } from "next/server";
import { Activity, Database, Lock, Server } from "lucide-react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";
import { getSystemHealth } from "@/services/health.service";

export async function SystemStatusCard() {
  await connection();
  const [health, session] = await Promise.all([getSystemHealth(), getSession()]);

  const dbBadgeVariant =
    health.checks.database.status === "up"
      ? "default"
      : health.checks.database.status === "unconfigured"
        ? "secondary"
        : "destructive";

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="text-primary size-4" />
            <CardTitle>System Readiness</CardTitle>
          </div>
          <Badge variant={health.status === "ok" ? "default" : "secondary"}>
            {health.status === "ok" ? "Healthy" : "Setup Required"}
          </Badge>
        </div>
        <CardDescription>
          Live runtime diagnostics from the server health service.
        </CardDescription>
      </CardHeader>

      <CardContent className="grid gap-3 sm:grid-cols-3">
        <div className="bg-muted/40 flex flex-col gap-1.5 rounded-lg border p-3">
          <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <Server className="size-3.5" />
            Application
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Next.js App Router</span>
            <Badge variant="default">Up</Badge>
          </div>
          <span className="text-muted-foreground text-xs">
            Uptime: {health.uptimeSeconds}s
          </span>
        </div>

        <div className="bg-muted/40 flex flex-col gap-1.5 rounded-lg border p-3">
          <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <Database className="size-3.5" />
            PostgreSQL + Prisma
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium capitalize">
              {health.checks.database.status}
            </span>
            <Badge variant={dbBadgeVariant}>
              {health.checks.database.latencyMs !== null
                ? `${health.checks.database.latencyMs}ms`
                : health.checks.database.status}
            </Badge>
          </div>
          <span className="text-muted-foreground text-xs">
            {health.checks.database.message}
          </span>
        </div>

        <div className="bg-muted/40 flex flex-col gap-1.5 rounded-lg border p-3">
          <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <Lock className="size-3.5" />
            Authentication
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">
              {session ? session.user.email : "Session Guard"}
            </span>
            <Badge variant={health.checks.auth.configured ? "default" : "secondary"}>
              {health.checks.auth.configured ? "Configured" : "Unconfigured"}
            </Badge>
          </div>
          <span className="text-muted-foreground text-xs">
            {session ? `Signed in (${session.user.role})` : "No active session"}
          </span>
        </div>
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-2">
        <a
          href="/api/health"
          className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-4"
        >
          Inspect JSON payload at /api/health
        </a>
        {session ? (
          <SignOutButton />
        ) : (
          <Link href="/sign-in" className={buttonVariants({ size: "sm" })}>
            Open Sign-In
          </Link>
        )}
      </CardFooter>
    </Card>
  );
}

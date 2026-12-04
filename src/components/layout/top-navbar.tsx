"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Info,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { useCompany } from "@/components/layout/company-context";
import { CompanySelector } from "@/components/layout/company-selector";
import { getRouteMeta } from "@/components/layout/navigation-config";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface TopNavbarProps {
  isSidebarCollapsed: boolean;
  onToggleSidebarCollapse: () => void;
  onOpenMobileMenu: () => void;
  userProfileSlot: React.ReactNode;
}

export function TopNavbar({
  isSidebarCollapsed,
  onToggleSidebarCollapse,
  onOpenMobileMenu,
  userProfileSlot,
}: TopNavbarProps) {
  const pathname = usePathname();
  const routeMeta = getRouteMeta(pathname);
  const { isLiveWorkspace, activeLiveCompany } = useCompany();

  return (
    <header className="bg-background/95 supports-backdrop-filter:bg-background/85 sticky top-0 z-30 border-b backdrop-blur print:hidden">
      <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="lg:hidden"
          >
            <Menu className="size-4" aria-hidden="true" />
          </Button>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={onToggleSidebarCollapse}
                  aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  className="hidden lg:inline-flex"
                />
              }
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen className="size-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="size-4" aria-hidden="true" />
              )}
            </TooltipTrigger>
            <TooltipContent>
              {isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            </TooltipContent>
          </Tooltip>

          <CompanySelector />

          <div className="hidden items-center gap-2.5 xl:flex">
            <Separator orientation="vertical" className="h-4" />
            <span className="text-muted-foreground text-xs font-medium">
              {routeMeta.label}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Tooltip>
            <TooltipTrigger
              render={
                <Badge
                  variant="outline"
                  className="text-muted-foreground hidden cursor-help gap-1.5 px-2.5 py-1 text-xs font-normal md:inline-flex"
                />
              }
            >
              {isLiveWorkspace && activeLiveCompany ? (
                <>
                  <ShieldCheck
                    className="size-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{activeLiveCompany.role}</span>
                </>
              ) : (
                <>
                  <Info className="size-3.5" aria-hidden="true" />
                  <span>Sample preview</span>
                </>
              )}
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              {isLiveWorkspace && activeLiveCompany
                ? `Authenticated in ${activeLiveCompany.name} (${activeLiveCompany.currency} · ${activeLiveCompany.timezone}). Tenant isolation and RBAC are enforced server-side.`
                : "Financial cards, charts, and operational tables display static sample data for visual development. Session and health checks are live from PostgreSQL."}
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href="/settings"
                  aria-label="Workspace settings and system health"
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "icon-sm" }),
                    "hidden sm:inline-flex"
                  )}
                />
              }
            >
              <Settings2 className="size-4" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>Settings &amp; health</TooltipContent>
          </Tooltip>

          <ThemeToggle />

          {userProfileSlot}
        </div>
      </div>
    </header>
  );
}

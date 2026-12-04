"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Database } from "lucide-react";
import { DASHBOARD_NAV_GROUPS } from "@/components/layout/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { hasCompanyPermission, type CompanyRole } from "@/lib/rbac";
import { cn } from "@/lib/utils";

export interface SidebarNavContentProps {
  collapsed?: boolean;
  onNavigate?: () => void;
  activeRole?: CompanyRole | null;
}

export function SidebarNavContent({
  collapsed = false,
  onNavigate,
  activeRole,
}: SidebarNavContentProps) {
  const pathname = usePathname();
  const visibleGroups = DASHBOARD_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        !item.requiredPermission ||
        !activeRole ||
        hasCompanyPermission(activeRole, item.requiredPermission)
    ),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "border-sidebar-border flex h-14 shrink-0 items-center border-b px-4",
          collapsed && "justify-center px-2"
        )}
      >
        <Link
          href="/"
          onClick={onNavigate}
          className="focus-visible:ring-ring flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-2"
        >
          <span className="bg-sidebar-primary text-sidebar-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-lg">
            <Building2 className="size-4" aria-hidden="true" />
          </span>
          {!collapsed ? (
            <span className="flex items-center gap-2">
              <span className="font-heading text-sidebar-foreground text-sm font-semibold tracking-tight">
                CoreBMS
              </span>
              <Badge variant="secondary" className="h-4.5 px-1.5 text-[10px]">
                SMB
              </Badge>
            </span>
          ) : null}
        </Link>
      </div>

      <nav
        aria-label="Primary navigation"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {visibleGroups.map((group) => (
          <div key={group.label} className="space-y-1">
            {!collapsed ? (
              <p className="text-muted-foreground px-2.5 pb-1 text-[11px] font-medium tracking-wider uppercase">
                {group.label}
              </p>
            ) : null}

            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);

                const linkElement = (
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "group focus-visible:ring-sidebar-ring flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2",
                      isActive
                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                        : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
                      collapsed && "justify-center px-2"
                    )}
                  >
                    <Icon
                      aria-hidden="true"
                      className={cn(
                        "size-4 shrink-0 transition-colors",
                        isActive
                          ? "text-sidebar-foreground"
                          : "text-muted-foreground group-hover:text-sidebar-foreground"
                      )}
                    />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                  </Link>
                );

                return (
                  <li key={item.href}>
                    {collapsed ? (
                      <Tooltip>
                        <TooltipTrigger render={linkElement} />
                        <TooltipContent side="right">{item.label}</TooltipContent>
                      </Tooltip>
                    ) : (
                      linkElement
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {!collapsed ? (
        <div className="border-sidebar-border border-t p-3">
          <div className="bg-muted/40 space-y-1.5 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-foreground flex items-center gap-1.5 text-xs font-medium">
                <Database
                  className="size-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                Tenant Isolation
              </span>
              <span className="text-muted-foreground text-[10px] font-medium uppercase">
                Enforced
              </span>
            </div>
            <p className="text-muted-foreground text-[11px] leading-relaxed">
              Auth, companies, branches, and RBAC run live on PostgreSQL.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

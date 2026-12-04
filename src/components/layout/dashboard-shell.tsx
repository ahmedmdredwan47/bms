"use client";

import * as React from "react";
import { SidebarNavContent } from "@/components/layout/app-sidebar";
import { CompanyProvider } from "@/components/layout/company-context";
import { TopNavbar } from "@/components/layout/top-navbar";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { ActiveWorkspaceDTO } from "@/lib/auth/tenant";
import { cn } from "@/lib/utils";

export interface DashboardShellProps {
  userProfileSlot: React.ReactNode;
  initialWorkspace?: ActiveWorkspaceDTO;
  children: React.ReactNode;
}

export function DashboardShell({
  userProfileSlot,
  initialWorkspace,
  children,
}: DashboardShellProps) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = React.useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false);
  const activeRole = initialWorkspace?.activeCompany?.role ?? null;

  return (
    <CompanyProvider initialWorkspace={initialWorkspace}>
      <div className="bg-background flex min-h-screen w-full">
        <aside
          aria-label="Workspace sidebar"
          className={cn(
            "border-sidebar-border bg-sidebar sticky top-0 hidden h-screen shrink-0 flex-col border-r transition-[width] duration-200 lg:flex print:hidden",
            isSidebarCollapsed ? "w-16" : "w-64"
          )}
        >
          <SidebarNavContent collapsed={isSidebarCollapsed} activeRole={activeRole} />
        </aside>

        <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
          <SheetContent
            side="left"
            showCloseButton={false}
            className="bg-sidebar w-72 p-0"
          >
            <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
            <SheetDescription className="sr-only">
              Navigate between CoreBMS business modules and settings.
            </SheetDescription>
            <SidebarNavContent
              collapsed={false}
              activeRole={activeRole}
              onNavigate={() => setIsMobileMenuOpen(false)}
            />
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <TopNavbar
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleSidebarCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
            userProfileSlot={userProfileSlot}
          />

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0">
            {children}
          </main>
        </div>
      </div>
    </CompanyProvider>
  );
}

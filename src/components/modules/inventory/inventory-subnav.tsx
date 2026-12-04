"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  History,
  Layers,
  Warehouse,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface InventorySubnavProps {
  alertCount?: number;
}

const INVENTORY_TABS = [
  { href: "/inventory", label: "Stock & Valuation", icon: Layers, exact: true },
  {
    href: "/inventory/movements",
    label: "Movement History",
    icon: History,
    exact: false,
  },
  {
    href: "/inventory/transfers",
    label: "Transfers",
    icon: ArrowLeftRight,
    exact: false,
  },
  {
    href: "/inventory/alerts",
    label: "Low-Stock Alerts",
    icon: AlertTriangle,
    exact: false,
  },
  { href: "/inventory/reports", label: "Reports", icon: BarChart3, exact: false },
  { href: "/inventory/warehouses", label: "Warehouses", icon: Warehouse, exact: false },
] as const;

export function InventorySubnav({ alertCount }: InventorySubnavProps) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Inventory sections"
      className="bg-muted/40 flex flex-wrap items-center gap-1 rounded-xl border p-1"
    >
      {INVENTORY_TABS.map((tab) => {
        const isActive = tab.exact
          ? pathname === tab.href
          : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        const Icon = tab.icon;

        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              isActive
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground hover:bg-background/60"
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span>{tab.label}</span>
            {tab.href === "/inventory/alerts" &&
            typeof alertCount === "number" &&
            alertCount > 0 ? (
              <Badge
                variant="secondary"
                className="ml-0.5 h-4 bg-amber-500/15 px-1.5 text-[10px] text-amber-800 dark:text-amber-300"
              >
                {alertCount}
              </Badge>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

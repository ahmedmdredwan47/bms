"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Banknote,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  PackageCheck,
  Receipt,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { cn } from "@/lib/utils";

const SALES_TABS = [
  {
    href: "/sales",
    label: "Sales Orders",
    icon: ShoppingBag,
    matchPrefixes: ["/sales/orders", "/sales/new"],
  },
  {
    href: "/sales/quotations",
    label: "Quotations",
    icon: FileText,
    matchPrefixes: ["/sales/quotations"],
  },
  {
    href: "/sales/invoices",
    label: "Invoices",
    icon: FileSpreadsheet,
    matchPrefixes: ["/sales/invoices"],
  },
  {
    href: "/sales/payments",
    label: "Customer Payments",
    icon: Banknote,
    matchPrefixes: ["/sales/payments"],
  },
] as const;

const PURCHASING_TABS = [
  {
    href: "/purchasing",
    label: "Purchase Orders",
    icon: Truck,
    matchPrefixes: ["/purchasing/orders", "/purchasing/new"],
  },
  {
    href: "/purchasing/receipts",
    label: "Goods Receipts",
    icon: PackageCheck,
    matchPrefixes: ["/purchasing/receipts"],
  },
  {
    href: "/purchasing/bills",
    label: "Supplier Bills",
    icon: Receipt,
    matchPrefixes: ["/purchasing/bills"],
  },
  {
    href: "/purchasing/payments",
    label: "Supplier Payments",
    icon: ClipboardCheck,
    matchPrefixes: ["/purchasing/payments"],
  },
] as const;

function SubnavBar({
  label,
  tabs,
}: {
  label: string;
  tabs: ReadonlyArray<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    matchPrefixes: readonly string[];
  }>;
}) {
  const pathname = usePathname();

  return (
    <nav
      aria-label={label}
      className="bg-muted/40 flex flex-wrap items-center gap-1 rounded-xl border p-1 print:hidden"
    >
      {tabs.map((tab) => {
        const isActive =
          pathname === tab.href ||
          tab.matchPrefixes.some(
            (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
          );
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
          </Link>
        );
      })}
    </nav>
  );
}

export function SalesSubnav() {
  return <SubnavBar label="Sales sections" tabs={SALES_TABS} />;
}

export function PurchasingSubnav() {
  return <SubnavBar label="Purchasing sections" tabs={PURCHASING_TABS} />;
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ACCOUNTING_LINKS = [
  { href: "/accounting", label: "Overview", exact: true },
  { href: "/accounting/accounts", label: "Chart of Accounts" },
  { href: "/accounting/journals", label: "Journal Entries" },
  { href: "/accounting/ledger", label: "General Ledger" },
  { href: "/accounting/receivables-payables", label: "AR & AP Aging" },
  { href: "/accounting/cash-bank", label: "Cash & Bank" },
  { href: "/accounting/periods", label: "Periods" },
  { href: "/accounting/reports", label: "Financial Reports" },
];

export function AccountingSubnav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Accounting sections"
      className="bg-card flex flex-wrap items-center gap-1.5 rounded-lg border p-1.5"
    >
      {ACCOUNTING_LINKS.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

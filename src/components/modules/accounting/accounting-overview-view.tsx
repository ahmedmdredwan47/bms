"use client";

import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  Landmark,
  Plus,
  Scale,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { AccountingSubnav } from "@/components/modules/accounting/accounting-subnav";
import {
  formatAccountingMoney,
  formatShortIsoDate,
  SOURCE_TYPE_LABELS,
  toBusinessStatus,
} from "@/components/modules/accounting/accounting-ui.shared";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export interface AccountingOverviewData {
  company: { id: string; name: string; currency: string };
  kpis: {
    cashAndBank: number;
    accountsReceivable: number;
    inventoryAsset: number;
    accountsPayable: number;
    grniAccrued: number;
    totalRevenue: number;
    totalCogs: number;
    totalOperatingExpenses: number;
    netProfit: number;
  };
  recentJournals: Array<{
    id: string;
    entryNumber: string;
    entryDate: string;
    sourceType: string;
    description: string;
    amount: number;
    status: string;
  }>;
  periods: Array<{ id: string; name: string; status: string }>;
}

export interface ReconciliationSummaryData {
  receivables: {
    glControlBalance: number;
    totals: { total: number };
    reconciliationDifference: number;
  };
  payables: {
    glControlBalance: number;
    totals: { total: number };
    reconciliationDifference: number;
  };
  reconciliation: {
    grniAccruedBalance: number;
    glInventoryBalance: number;
    stockValuationTotal: number;
    inventoryDifference: number;
  };
}

export function AccountingOverviewView({
  overview,
  reconciliation,
  canPost,
}: {
  overview: AccountingOverviewData;
  reconciliation: ReconciliationSummaryData;
  canPost: boolean;
}) {
  const { company, kpis } = overview;
  const currency = company.currency;

  const isReconciled =
    Math.abs(reconciliation.receivables.reconciliationDifference) < 0.01 &&
    Math.abs(reconciliation.payables.reconciliationDifference) < 0.01 &&
    Math.abs(reconciliation.reconciliation.inventoryDifference) < 0.01;

  const cards = [
    {
      label: "Cash & Bank",
      value: formatAccountingMoney(kpis.cashAndBank, currency),
      href: "/accounting/cash-bank",
      hint: "Live GL cash & bank balance",
    },
    {
      label: "Accounts Receivable",
      value: formatAccountingMoney(kpis.accountsReceivable, currency),
      href: "/accounting/receivables-payables",
      hint: "Open customer invoices & AR",
    },
    {
      label: "Inventory Asset",
      value: formatAccountingMoney(kpis.inventoryAsset, currency),
      href: "/inventory/reports",
      hint: `Stock value: ${formatAccountingMoney(reconciliation.reconciliation.stockValuationTotal, currency)}`,
    },
    {
      label: "Accounts Payable",
      value: formatAccountingMoney(kpis.accountsPayable, currency),
      href: "/accounting/receivables-payables",
      hint: `GRNI Clearing: ${formatAccountingMoney(reconciliation.reconciliation.grniAccruedBalance, currency)}`,
    },
    {
      label: "Net Profit / (Loss)",
      value: formatAccountingMoney(kpis.netProfit, currency),
      href: "/accounting/reports",
      hint: `Rev ${formatAccountingMoney(kpis.totalRevenue, currency)}`,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting & General Ledger"
        description={`Double-entry ledger, subledger reconciliations, and financial statements for ${company.name} (${currency}).`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/accounting/reports"
              className={buttonVariants({ variant: "outline" })}
            >
              <Scale className="mr-2 size-4" />
              Financial Reports
            </Link>
            {canPost && (
              <Link
                href="/accounting/journals/new"
                className={buttonVariants({ variant: "default" })}
              >
                <Plus className="mr-2 size-4" />
                New Journal Entry
              </Link>
            )}
          </div>
        }
      />

      <AccountingSubnav />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((card) => (
          <Link key={card.label} href={card.href} className="group block">
            <Card className="group-hover:border-primary/50 h-full transition-colors">
              <CardHeader className="pb-2">
                <CardTitle className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  {card.label}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tracking-tight">{card.value}</div>
                <p className="text-muted-foreground mt-1 text-xs">{card.hint}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Recent Journal Entries</CardTitle>
              <p className="text-muted-foreground text-xs">
                Double-entry postings automatically synchronized from operations and
                manual entries.
              </p>
            </div>
            <Link
              href="/accounting/journals"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              View All <ArrowRight className="ml-1 size-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {overview.recentJournals.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">
                No journal entries posted yet.
              </p>
            ) : (
              overview.recentJournals.map((je) => (
                <Link
                  key={je.id}
                  href={`/accounting/journals/${je.id}`}
                  className="hover:bg-muted/50 flex items-center justify-between rounded-md border px-3 py-2.5 text-sm transition-colors"
                >
                  <div className="min-w-0 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{je.entryNumber}</span>
                      <Badge variant="outline" className="text-[11px]">
                        {SOURCE_TYPE_LABELS[je.sourceType] ?? je.sourceType}
                      </Badge>
                      <StatusBadge status={toBusinessStatus(je.status)} />
                    </div>
                    <p className="text-muted-foreground mt-0.5 truncate text-xs">
                      {formatShortIsoDate(je.entryDate)} &bull; {je.description}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono font-semibold">
                    {formatAccountingMoney(je.amount, currency)}
                  </span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                {isReconciled ? (
                  <CheckCircle2 className="size-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="size-4 text-amber-600" />
                )}
                GL Subledger Reconciliation
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">AR Control vs Invoices</span>
                <span className="font-mono font-medium">
                  {formatAccountingMoney(
                    reconciliation.receivables.reconciliationDifference,
                    currency
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">AP Control vs Bills/Exp</span>
                <span className="font-mono font-medium">
                  {formatAccountingMoney(
                    reconciliation.payables.reconciliationDifference,
                    currency
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Inventory GL vs Stock</span>
                <span className="font-mono font-medium">
                  {formatAccountingMoney(
                    reconciliation.reconciliation.inventoryDifference,
                    currency
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between border-t pt-2">
                <span className="text-muted-foreground">Unbilled GRNI Balance</span>
                <span className="font-mono font-medium">
                  {formatAccountingMoney(
                    reconciliation.reconciliation.grniAccruedBalance,
                    currency
                  )}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarClock className="text-muted-foreground size-4" />
                Accounting Periods
              </CardTitle>
              <Link
                href="/accounting/periods"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                Manage
              </Link>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {overview.periods.map((p) => (
                <div key={p.id} className="flex items-center justify-between">
                  <span>{p.name}</span>
                  <StatusBadge status={toBusinessStatus(p.status)} />
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Quick Shortcuts</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2">
              <Link
                href="/accounting/ledger"
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "justify-start",
                })}
              >
                <BookOpen className="mr-2 size-4" />
                Explore General Ledger
              </Link>
              <Link
                href="/accounting/cash-bank"
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "justify-start",
                })}
              >
                <Landmark className="mr-2 size-4" />
                Cash & Bank Transfers
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

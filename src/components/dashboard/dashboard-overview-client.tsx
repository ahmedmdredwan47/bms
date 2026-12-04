"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LockKeyhole, Package, Plus, Receipt, ShoppingBag } from "lucide-react";
import { ActivityFeedCard } from "@/components/dashboard/activity-feed-card";
import { CategoryBreakdownCard } from "@/components/dashboard/category-breakdown-card";
import { RecentTransactionsCard } from "@/components/dashboard/recent-transactions-card";
import { RevenueTrendsChart } from "@/components/dashboard/revenue-trends-chart";
import { SummaryCards } from "@/components/dashboard/summary-cards";
import { useCompany } from "@/components/layout/company-context";
import { DataProvenanceBanner } from "@/components/shared/data-provenance-banner";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  ActivityEvent,
  CategoryBreakdownItem,
  DashboardSummaryMetrics,
  TimeframeKey,
  TransactionRecord,
  TransactionStatus,
  TrendPoint,
} from "@/types/dashboard";

export interface LiveDashboardOverviewPayload {
  hasAccountingAccess?: boolean;
  canWriteOperations?: boolean;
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
    currentMonthRevenue: number;
    previousMonthRevenue: number;
    currentMonthExpenses: number;
    previousMonthExpenses: number;
  };
  dailySeries: Array<{
    date: string;
    revenue: number;
    expenses: number;
    netProfit: number;
  }>;
  expenseBreakdown: Array<{
    accountId: string;
    code: string;
    name: string;
    amount: number;
    sharePct: number;
  }>;
  recentTransactions: Array<{
    id: string;
    href: string;
    kind: "INVOICE" | "BILL" | "EXPENSE" | "CUSTOMER_PAYMENT" | "SUPPLIER_PAYMENT";
    number: string;
    party: string;
    category: string;
    date: string;
    amount: number;
    direction: "inflow" | "outflow";
    status: string;
    currency: string;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    targetType: string | null;
    targetId: string | null;
    actorName: string;
    createdAt: string;
  }>;
  ordersCount: number;
  totalSkus: number;
  lowStockCount: number;
}

export interface DashboardOverviewClientProps {
  platformStatusSlot: React.ReactNode;
  liveOverview?: LiveDashboardOverviewPayload;
}

const CHART_COLOR_TOKENS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

function computeDeltaPct(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));
}

function mapTransactionStatus(raw: string): TransactionStatus {
  const lower = raw.toLowerCase();
  if (lower === "paid") return "paid";
  if (lower === "partial" || lower === "posted" || lower === "issued") return "pending";
  if (lower === "void") return "cancelled";
  return "pending";
}

function buildLiveTrends(
  dailySeries: LiveDashboardOverviewPayload["dailySeries"],
  ordersCount: number
): Record<TimeframeKey, TrendPoint[]> {
  const sliceRange = (days: number): TrendPoint[] => {
    const cutoff = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    const filtered = dailySeries.filter((d) => d.date >= cutoff);
    if (filtered.length === 0) {
      return [
        {
          label: "Current",
          periodDetail: "No posted activity in window",
          revenue: 0,
          expenses: 0,
          orders: 0,
        },
      ];
    }
    return filtered.map((d) => ({
      label: d.date.slice(5),
      periodDetail: d.date,
      revenue: d.revenue,
      expenses: d.expenses,
      orders: ordersCount,
    }));
  };

  // Group 12m by YYYY-MM
  const monthlyMap = new Map<string, { revenue: number; expenses: number }>();
  for (const d of dailySeries) {
    const key = d.date.slice(0, 7);
    const cur = monthlyMap.get(key) ?? { revenue: 0, expenses: 0 };
    cur.revenue += d.revenue;
    cur.expenses += d.expenses;
    monthlyMap.set(key, cur);
  }
  const twelveMonths: TrendPoint[] =
    monthlyMap.size > 0
      ? Array.from(monthlyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, val]) => ({
            label: month,
            periodDetail: month,
            revenue: Number(val.revenue.toFixed(2)),
            expenses: Number(val.expenses.toFixed(2)),
            orders: ordersCount,
          }))
      : [
          {
            label: new Date().toISOString().slice(0, 7),
            periodDetail: "Current Month",
            revenue: 0,
            expenses: 0,
            orders: 0,
          },
        ];

  return {
    "7d": sliceRange(7),
    "30d": sliceRange(30),
    "90d": sliceRange(90),
    "12m": twelveMonths,
  };
}

export function DashboardOverviewClient({
  platformStatusSlot,
  liveOverview,
}: DashboardOverviewClientProps) {
  const router = useRouter();
  const { activeDataset, isLiveWorkspace } = useCompany();

  const { company } = activeDataset;
  const hasAccountingAccess = liveOverview
    ? (liveOverview.hasAccountingAccess ?? true)
    : true;
  const canWriteOperations = liveOverview
    ? (liveOverview.canWriteOperations ?? true)
    : true;

  const summary: DashboardSummaryMetrics = liveOverview
    ? {
        revenue: liveOverview.kpis.totalRevenue,
        revenueDeltaPct: computeDeltaPct(
          liveOverview.kpis.currentMonthRevenue,
          liveOverview.kpis.previousMonthRevenue
        ),
        expenses: liveOverview.kpis.totalCogs + liveOverview.kpis.totalOperatingExpenses,
        expensesDeltaPct: computeDeltaPct(
          liveOverview.kpis.currentMonthExpenses,
          liveOverview.kpis.previousMonthExpenses
        ),
        orders: liveOverview.ordersCount,
        ordersDeltaPct: 0,
        inventoryValue: liveOverview.kpis.inventoryAsset,
        lowStockCount: liveOverview.lowStockCount,
        totalSkus: liveOverview.totalSkus,
        netMarginPct:
          liveOverview.kpis.totalRevenue > 0
            ? Number(
                (
                  (liveOverview.kpis.netProfit / liveOverview.kpis.totalRevenue) *
                  100
                ).toFixed(1)
              )
            : 0,
      }
    : activeDataset.summary;

  const trends: Record<TimeframeKey, TrendPoint[]> = liveOverview
    ? buildLiveTrends(liveOverview.dailySeries, liveOverview.ordersCount)
    : activeDataset.trends;

  const expenseBreakdown: CategoryBreakdownItem[] = liveOverview
    ? liveOverview.expenseBreakdown.map((item, idx) => ({
        label: `${item.code} ${item.name}`,
        amount: item.amount,
        sharePct: item.sharePct,
        colorToken: CHART_COLOR_TOKENS[idx % CHART_COLOR_TOKENS.length]!,
      }))
    : activeDataset.expenseBreakdown;

  const transactions: TransactionRecord[] = liveOverview
    ? liveOverview.recentTransactions.map((tx) => ({
        id: tx.id,
        reference: tx.number,
        date: tx.date.slice(0, 10),
        counterparty: tx.party,
        category: tx.category,
        type:
          tx.kind === "INVOICE" || tx.kind === "CUSTOMER_PAYMENT"
            ? "sale"
            : tx.kind === "BILL" || tx.kind === "SUPPLIER_PAYMENT"
              ? "purchase"
              : "expense",
        amount: tx.amount,
        status: mapTransactionStatus(tx.status),
        paymentMethod: tx.direction === "inflow" ? "Inflow" : "Outflow",
        notes: tx.category,
      }))
    : activeDataset.transactions;

  const activities: ActivityEvent[] = liveOverview
    ? liveOverview.recentActivity.map((act) => ({
        id: act.id,
        title: act.action.replaceAll("_", " "),
        description: `${act.targetType ?? "Record"} (${(act.targetId ?? "").slice(0, 10)})`,
        timestampLabel: act.createdAt.slice(0, 16).replace("T", " "),
        actor: act.actorName,
        category: act.action.includes("PAYMENT")
          ? "payment"
          : act.action.includes("EXPENSE")
            ? "expense"
            : act.action.includes("STOCK")
              ? "inventory"
              : "order",
      }))
    : activeDataset.activities;

  const effectiveCurrency = liveOverview?.company.currency ?? company.currency;
  const effectiveCompanyName = liveOverview?.company.name ?? company.name;
  const effectiveIsEmpty = liveOverview
    ? liveOverview.kpis.totalRevenue === 0 &&
      liveOverview.kpis.cashAndBank === 0 &&
      liveOverview.kpis.inventoryAsset === 0
    : company.isEmptyWorkspace;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${company.industry} · ${company.fiscalQuarter}`}
        title={effectiveCompanyName}
        description={
          hasAccountingAccess
            ? "Executive overview of revenue, operating costs, order flow, and stock valuation."
            : "Operational overview of active orders, catalog SKUs, stock alerts, and recent workspace activity."
        }
        badge={
          <StatusBadge status={liveOverview ? "live_database" : company.dataProvenance} />
        }
        actions={
          <>
            {hasAccountingAccess ? (
              <Link
                href="/expenses"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Receipt className="size-3.5" aria-hidden="true" />
                Log expense
              </Link>
            ) : null}
            {canWriteOperations ? (
              <Link href="/sales/new" className={buttonVariants({ size: "sm" })}>
                <Plus className="size-3.5" aria-hidden="true" />
                New order
              </Link>
            ) : null}
          </>
        }
      />

      <DataProvenanceBanner
        companyName={effectiveCompanyName}
        isEmptyWorkspace={effectiveIsEmpty}
      />

      {hasAccountingAccess ? (
        <>
          <SummaryCards
            summary={summary}
            currency={effectiveCurrency}
            isEmptyWorkspace={effectiveIsEmpty}
          />

          <div className="grid gap-6 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <RevenueTrendsChart trends={trends} currency={effectiveCurrency} />
            </div>
            <div>
              <CategoryBreakdownCard
                items={expenseBreakdown}
                totalExpenses={summary.expenses}
                currency={effectiveCurrency}
              />
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <RecentTransactionsCard
                transactions={transactions}
                currency={effectiveCurrency}
                onQuickCreateOrder={() =>
                  router.push(isLiveWorkspace ? "/sales/new" : "/sales")
                }
              />
            </div>
            <div>
              <ActivityFeedCard activities={activities} />
            </div>
          </div>
        </>
      ) : (
        <>
          <section
            aria-label="Operational business metrics"
            className="grid gap-4 sm:grid-cols-3"
          >
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <ShoppingBag className="size-3.5" aria-hidden="true" />
                  Active Sales Orders
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {liveOverview?.ordersCount ?? 0}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-xs">
                Non-cancelled sales orders in {effectiveCompanyName}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <Package className="size-3.5" aria-hidden="true" />
                  Active Catalog SKUs
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {liveOverview?.totalSkus ?? 0}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-xs">
                Active products available for sales and purchasing
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Low Stock Alerts</CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {liveOverview?.lowStockCount ?? 0}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-xs">
                Warehouse stock balances at or below 5 units
              </CardContent>
            </Card>
          </section>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <LockKeyhole
                    className="text-muted-foreground size-4"
                    aria-hidden="true"
                  />
                  Financial Metrics Restricted
                </CardTitle>
                <CardDescription>
                  Revenue, expense breakdowns, and general ledger summaries require
                  accounting permissions (Manager, Admin, or Owner).
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Link
                  href="/sales"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Open Sales
                </Link>
                <Link
                  href="/purchasing"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Open Purchasing
                </Link>
                <Link
                  href="/inventory"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Open Inventory
                </Link>
              </CardContent>
            </Card>
            <div>
              <ActivityFeedCard activities={activities} />
            </div>
          </div>
        </>
      )}

      <section aria-label="Platform readiness and session">{platformStatusSlot}</section>
    </div>
  );
}

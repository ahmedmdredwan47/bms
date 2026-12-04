"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  DollarSign,
  Package,
  Receipt,
  ShoppingBag,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatNumber, formatSignedPercent } from "@/lib/format";
import type { DashboardSummaryMetrics } from "@/types/dashboard";
import { cn } from "@/lib/utils";

export interface SummaryCardsProps {
  summary: DashboardSummaryMetrics;
  currency?: string;
  isEmptyWorkspace?: boolean;
}

export function SummaryCards({
  summary,
  currency = "USD",
  isEmptyWorkspace = false,
}: SummaryCardsProps) {
  const avgOrderValue =
    summary.orders > 0 ? Math.round(summary.revenue / summary.orders) : 0;

  const cards = [
    {
      id: "revenue",
      label: "Total Revenue",
      value: formatCurrency(summary.revenue, { currency }),
      deltaPct: summary.revenueDeltaPct,
      invertDeltaTone: false,
      icon: DollarSign,
      meta: isEmptyWorkspace
        ? "No invoices settled yet"
        : `Net margin ${summary.netMarginPct.toFixed(1)}%`,
    },
    {
      id: "expenses",
      label: "Operating Expenses",
      value: formatCurrency(summary.expenses, { currency }),
      deltaPct: summary.expensesDeltaPct,
      invertDeltaTone: true,
      icon: Receipt,
      meta: isEmptyWorkspace ? "No expenses logged yet" : "Across active cost centers",
    },
    {
      id: "orders",
      label: "Orders",
      value: formatNumber(summary.orders),
      deltaPct: summary.ordersDeltaPct,
      invertDeltaTone: false,
      icon: ShoppingBag,
      meta: isEmptyWorkspace
        ? "Awaiting first customer order"
        : `Avg. order ${formatCurrency(avgOrderValue, { currency })}`,
    },
    {
      id: "inventory",
      label: "Inventory Value",
      value: formatCurrency(summary.inventoryValue, { currency }),
      deltaPct: null,
      invertDeltaTone: false,
      icon: Package,
      meta: isEmptyWorkspace
        ? "0 active SKUs tracked"
        : `${formatNumber(summary.totalSkus)} active SKUs`,
      alertCount: summary.lowStockCount,
    },
  ];

  return (
    <section aria-label="Key business metrics">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          const hasDelta = card.deltaPct !== null && !isEmptyWorkspace;
          const isPositive = (card.deltaPct ?? 0) >= 0;
          const isFavorable = card.invertDeltaTone ? !isPositive : isPositive;

          return (
            <Card key={card.id} className="gap-3 py-4">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-0">
                <CardTitle className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  {card.label}
                </CardTitle>
                <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg border">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
              </CardHeader>

              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-heading text-foreground text-2xl font-semibold tracking-tight tabular-nums">
                    {card.value}
                  </span>

                  {hasDelta && card.deltaPct !== null ? (
                    <Badge
                      variant="outline"
                      className={cn(
                        "h-5 gap-0.5 rounded-md px-1.5 text-[11px] font-medium tabular-nums",
                        isFavorable
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                      )}
                    >
                      {isPositive ? (
                        <ArrowUpRight className="size-3" aria-hidden="true" />
                      ) : (
                        <ArrowDownRight className="size-3" aria-hidden="true" />
                      )}
                      {formatSignedPercent(card.deltaPct)}
                    </Badge>
                  ) : null}

                  {card.alertCount && card.alertCount > 0 ? (
                    <Badge
                      variant="outline"
                      className="h-5 rounded-md border-amber-500/25 bg-amber-500/10 px-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300"
                    >
                      {card.alertCount} low stock
                    </Badge>
                  ) : null}
                </div>

                <p className="text-muted-foreground text-xs">{card.meta}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

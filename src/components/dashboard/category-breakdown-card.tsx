"use client";

import { PieChart } from "lucide-react";
import { EmptyState } from "@/components/shared/state-views";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/format";
import type { CategoryBreakdownItem } from "@/types/dashboard";

export interface CategoryBreakdownCardProps {
  items: CategoryBreakdownItem[];
  totalExpenses: number;
  currency?: string;
}

export function CategoryBreakdownCard({
  items,
  totalExpenses,
  currency = "USD",
}: CategoryBreakdownCardProps) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PieChart className="text-muted-foreground size-4" aria-hidden="true" />
            <CardTitle>Expense Allocation</CardTitle>
          </div>
          <span className="text-muted-foreground text-xs font-medium tabular-nums">
            {formatCurrency(totalExpenses, { currency })}
          </span>
        </div>
        <CardDescription>
          Cost distribution across major operational categories.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-4">
        {items.length === 0 ? (
          <EmptyState
            compact
            icon={<PieChart className="size-5" aria-hidden="true" />}
            title="No expense breakdown"
            description="Category allocations appear once operating costs are recorded."
          />
        ) : (
          <>
            <div className="bg-muted flex h-2.5 w-full overflow-hidden rounded-full">
              {items.map((item) => (
                <div
                  key={item.label}
                  style={{
                    width: `${item.sharePct}%`,
                    backgroundColor: item.colorToken,
                  }}
                  title={`${item.label}: ${item.sharePct.toFixed(1)}%`}
                />
              ))}
            </div>

            <ul className="space-y-3">
              {items.map((item) => (
                <li key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 font-medium">
                      <span
                        aria-hidden="true"
                        className="size-2.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: item.colorToken }}
                      />
                      <span>{item.label}</span>
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      <strong className="text-foreground font-medium">
                        {formatCurrency(item.amount, { currency })}
                      </strong>{" "}
                      ({item.sharePct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${item.sharePct}%`,
                        backgroundColor: item.colorToken,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

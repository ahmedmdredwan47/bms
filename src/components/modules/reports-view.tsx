"use client";

import { CategoryBreakdownCard } from "@/components/dashboard/category-breakdown-card";
import { RevenueTrendsChart } from "@/components/dashboard/revenue-trends-chart";
import { useCompany } from "@/components/layout/company-context";
import { DataProvenanceBanner } from "@/components/shared/data-provenance-banner";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatNumber } from "@/lib/format";
import {
  FinancialReportsView,
  type FinancialReportsBundle,
} from "@/components/modules/accounting/financial-reports-view";
import type { TrendPoint } from "@/types/dashboard";

export function ReportsView({
  liveBundle,
}: {
  liveBundle?: FinancialReportsBundle;
} = {}) {
  if (liveBundle) {
    return (
      <FinancialReportsView initialBundle={liveBundle} showAccountingSubnav={false} />
    );
  }
  return <ReportsPreviewFallback />;
}

function ReportsPreviewFallback() {
  const { activeDataset } = useCompany();
  const { company, summary, trends, expenseBreakdown } = activeDataset;
  const monthlyRows = trends["12m"];

  const columns: DataTableColumn<TrendPoint>[] = [
    {
      key: "period",
      header: "Period",
      cell: (row) => <span className="font-medium">{row.periodDetail}</span>,
    },
    {
      key: "orders",
      header: "Orders",
      align: "right",
      sortable: true,
      sortValue: (row) => row.orders,
      cell: (row) => <span>{formatNumber(row.orders)}</span>,
    },
    {
      key: "revenue",
      header: "Revenue",
      align: "right",
      sortable: true,
      sortValue: (row) => row.revenue,
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.revenue, { currency: company.currency })}
        </span>
      ),
    },
    {
      key: "expenses",
      header: "Expenses",
      align: "right",
      sortable: true,
      sortValue: (row) => row.expenses,
      cell: (row) => (
        <span className="text-muted-foreground tabular-nums">
          {formatCurrency(row.expenses, { currency: company.currency })}
        </span>
      ),
    },
    {
      key: "net",
      header: "Net margin",
      align: "right",
      sortable: true,
      sortValue: (row) => row.revenue - row.expenses,
      cell: (row) => {
        const net = row.revenue - row.expenses;
        return (
          <span className="font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
            {formatCurrency(net, { currency: company.currency })}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${company.name} · Analytics`}
        title="Financial Reports"
        description="Monthly profit-and-loss comparison and cost-center breakdown for visual preview."
        badge={<StatusBadge status="sample_preview" />}
      />

      <DataProvenanceBanner
        companyName={company.name}
        isEmptyWorkspace={company.isEmptyWorkspace}
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <RevenueTrendsChart trends={trends} currency={company.currency} />
        </div>
        <div>
          <CategoryBreakdownCard
            items={expenseBreakdown}
            totalExpenses={summary.expenses}
            currency={company.currency}
          />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Monthly Performance Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            data={monthlyRows}
            getRowKey={(row) => row.periodDetail}
            caption="Monthly financial summary"
            emptyState={{
              title: "No report periods available",
              description:
                "Switch to an active sample company to inspect 12-month performance reporting.",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

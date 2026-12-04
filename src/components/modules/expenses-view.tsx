"use client";

import * as React from "react";
import { Receipt } from "lucide-react";
import { useCompany } from "@/components/layout/company-context";
import { DataProvenanceBanner } from "@/components/shared/data-provenance-banner";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatShortDate } from "@/lib/format";
import {
  ExpensesLiveView,
  type LiveExpensesData,
} from "@/components/modules/accounting/expenses-live-view";
import type { ExpenseRecord } from "@/types/dashboard";

export function ExpensesView({
  liveData,
  canPost = false,
}: {
  liveData?: LiveExpensesData;
  canPost?: boolean;
} = {}) {
  if (liveData) {
    return <ExpensesLiveView initialData={liveData} canPost={canPost} />;
  }
  return <ExpensesPreviewFallback />;
}

function ExpensesPreviewFallback() {
  const { activeDataset } = useCompany();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");

  const { company, expenses } = activeDataset;
  const activeFilterCount = (search.trim() ? 1 : 0) + (statusFilter !== "all" ? 1 : 0);

  const filteredExpenses = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return expenses.filter((expense) => {
      if (statusFilter !== "all" && expense.status !== statusFilter) return false;
      if (!query) return true;
      return (
        expense.reference.toLowerCase().includes(query) ||
        expense.vendor.toLowerCase().includes(query) ||
        expense.category.toLowerCase().includes(query)
      );
    });
  }, [expenses, search, statusFilter]);

  function resetFilters() {
    setSearch("");
    setStatusFilter("all");
  }

  const columns: DataTableColumn<ExpenseRecord>[] = [
    {
      key: "reference",
      header: "Reference",
      sortable: true,
      sortValue: (row) => row.reference,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.reference}</div>
          <div className="text-muted-foreground text-xs">{formatShortDate(row.date)}</div>
        </div>
      ),
    },
    {
      key: "vendor",
      header: "Vendor",
      sortable: true,
      sortValue: (row) => row.vendor,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-foreground font-medium">{row.vendor}</div>
          <div className="text-muted-foreground max-w-xs truncate text-xs">
            {row.notes}
          </div>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      cell: (row) => <Badge variant="outline">{row.category}</Badge>,
    },
    {
      key: "submittedBy",
      header: "Submitted by",
      cell: (row) => <span className="text-muted-foreground">{row.submittedBy}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      sortable: true,
      sortValue: (row) => row.amount,
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.amount, { currency: company.currency })}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${company.name} · Operations`}
        title="Expenses"
        description="Track vendor bills, cost-center approvals, and operating spend in preview mode."
        badge={<StatusBadge status="sample_preview" />}
      />

      <DataProvenanceBanner
        companyName={company.name}
        isEmptyWorkspace={company.isEmptyWorkspace}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Expense Ledger</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {filteredExpenses.length} expenses shown
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search reference, vendor, or category..."
            searchAriaLabel="Search expenses"
            activeFilterCount={activeFilterCount}
            onReset={resetFilters}
            filters={[
              {
                id: "exp-status",
                label: "Approval status",
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { value: "all", label: "All statuses" },
                  { value: "approved", label: "Approved" },
                  { value: "pending", label: "Pending" },
                  { value: "reimbursed", label: "Reimbursed" },
                  { value: "rejected", label: "Rejected" },
                ],
              },
            ]}
          />

          <DataTable
            columns={columns}
            data={filteredExpenses}
            getRowKey={(row) => row.id}
            caption="Expenses table"
            emptyState={
              expenses.length === 0
                ? {
                    icon: <Receipt className="size-5" aria-hidden="true" />,
                    title: "No expenses recorded",
                    description: "Connect a live company workspace to record expenses.",
                  }
                : {
                    title: "No matching expenses",
                    description: "Adjust your search or approval status filters.",
                    action: (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={resetFilters}
                      >
                        Reset filters
                      </Button>
                    ),
                  }
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}

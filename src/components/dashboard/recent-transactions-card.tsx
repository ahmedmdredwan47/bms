"use client";

import * as React from "react";
import { ArrowDownLeft, ArrowUpRight, FileText } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { FormDialog } from "@/components/shared/form-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency, formatShortDate } from "@/lib/format";
import type { TransactionRecord } from "@/types/dashboard";

export interface RecentTransactionsCardProps {
  transactions: TransactionRecord[];
  currency?: string;
  onQuickCreateOrder?: () => void;
}

const TYPE_LABELS: Record<TransactionRecord["type"], string> = {
  sale: "Sale",
  expense: "Expense",
  purchase: "Purchase",
  refund: "Refund",
};

export function RecentTransactionsCard({
  transactions,
  currency = "USD",
  onQuickCreateOrder,
}: RecentTransactionsCardProps) {
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [selectedTxn, setSelectedTxn] = React.useState<TransactionRecord | null>(null);

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (typeFilter !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0);

  const filteredTransactions = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return transactions.filter((txn) => {
      if (typeFilter !== "all" && txn.type !== typeFilter) return false;
      if (statusFilter !== "all" && txn.status !== statusFilter) return false;
      if (!query) return true;
      return (
        txn.reference.toLowerCase().includes(query) ||
        txn.counterparty.toLowerCase().includes(query) ||
        txn.category.toLowerCase().includes(query)
      );
    });
  }, [search, statusFilter, transactions, typeFilter]);

  function resetFilters() {
    setSearch("");
    setTypeFilter("all");
    setStatusFilter("all");
  }

  const columns: DataTableColumn<TransactionRecord>[] = [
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
      key: "counterparty",
      header: "Counterparty",
      sortable: true,
      sortValue: (row) => row.counterparty,
      cell: (row) => (
        <div className="min-w-36 space-y-0.5">
          <div className="text-foreground font-medium">{row.counterparty}</div>
          <div className="text-muted-foreground text-xs">{row.category}</div>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      cell: (row) => (
        <Badge variant="outline" className="gap-1 font-normal">
          {row.type === "sale" ? (
            <ArrowDownLeft
              className="size-3 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          ) : (
            <ArrowUpRight
              className="size-3 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
          )}
          {TYPE_LABELS[row.type]}
        </Badge>
      ),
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
      cell: (row) => {
        const isInflow = row.type === "sale";
        return (
          <span
            className={
              isInflow
                ? "font-medium text-emerald-700 tabular-nums dark:text-emerald-400"
                : "text-foreground font-medium tabular-nums"
            }
          >
            {isInflow ? "+" : "-"}
            {formatCurrency(row.amount, { currency })}
          </span>
        );
      },
    },
  ];

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Recent Transactions</CardTitle>
            <CardDescription>
              Select any ledger entry to inspect payment details and notes.
            </CardDescription>
          </div>
          <span className="text-muted-foreground text-xs tabular-nums">
            Showing {filteredTransactions.length} of {transactions.length} entries
          </span>
        </CardHeader>

        <CardContent className="space-y-4">
          <FilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search reference, customer, or vendor..."
            searchAriaLabel="Search transactions"
            activeFilterCount={activeFilterCount}
            onReset={resetFilters}
            filters={[
              {
                id: "txn-type",
                label: "Filter by type",
                value: typeFilter,
                onChange: setTypeFilter,
                options: [
                  { value: "all", label: "All types" },
                  { value: "sale", label: "Sales" },
                  { value: "expense", label: "Expenses" },
                  { value: "purchase", label: "Purchases" },
                  { value: "refund", label: "Refunds" },
                ],
              },
              {
                id: "txn-status",
                label: "Filter by status",
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { value: "all", label: "All statuses" },
                  { value: "paid", label: "Paid" },
                  { value: "pending", label: "Pending" },
                  { value: "processing", label: "Processing" },
                  { value: "overdue", label: "Overdue" },
                ],
              },
            ]}
          />

          <DataTable
            columns={columns}
            data={filteredTransactions}
            getRowKey={(row) => row.id}
            onRowClick={(row) => setSelectedTxn(row)}
            caption="Recent business transactions"
            emptyState={
              transactions.length === 0
                ? {
                    icon: <FileText className="size-5" aria-hidden="true" />,
                    title: "No transactions recorded yet",
                    description:
                      "Create a sample order or log an expense to populate this workspace ledger.",
                    action: onQuickCreateOrder ? (
                      <Button type="button" size="sm" onClick={onQuickCreateOrder}>
                        Create sample order
                      </Button>
                    ) : undefined,
                  }
                : {
                    title: "No matching transactions",
                    description:
                      "No transactions matched your active search or status filters.",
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

      <FormDialog
        open={Boolean(selectedTxn)}
        onOpenChange={(open) => {
          if (!open) setSelectedTxn(null);
        }}
        title={selectedTxn ? selectedTxn.reference : "Transaction details"}
        description={
          selectedTxn
            ? `${TYPE_LABELS[selectedTxn.type]} entry · ${formatShortDate(selectedTxn.date)}`
            : undefined
        }
        footer={
          <Button type="button" variant="outline" onClick={() => setSelectedTxn(null)}>
            Close
          </Button>
        }
      >
        {selectedTxn ? (
          <dl className="bg-muted/25 grid grid-cols-2 gap-3 rounded-lg border p-3.5 text-xs">
            <div>
              <dt className="text-muted-foreground">Counterparty</dt>
              <dd className="text-foreground mt-0.5 font-medium">
                {selectedTxn.counterparty}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="mt-1">
                <StatusBadge status={selectedTxn.status} />
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Amount</dt>
              <dd className="text-foreground mt-0.5 font-semibold tabular-nums">
                {formatCurrency(selectedTxn.amount, { currency, decimals: 2 })}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Payment method</dt>
              <dd className="text-foreground mt-0.5 font-medium">
                {selectedTxn.paymentMethod}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-muted-foreground">Category</dt>
              <dd className="text-foreground mt-0.5 font-medium">
                {selectedTxn.category}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-muted-foreground">Notes</dt>
              <dd className="text-foreground mt-0.5 leading-relaxed">
                {selectedTxn.notes}
              </dd>
            </div>
          </dl>
        ) : null}
      </FormDialog>
    </>
  );
}

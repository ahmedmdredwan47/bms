"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Plus } from "lucide-react";
import { SalesSubnav } from "@/components/modules/commercial/commercial-subnav";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { StatusBadge, type BusinessStatus } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useListQueryNavigation } from "@/hooks/use-list-query-navigation";
import { formatCurrency, formatNumber, formatShortDate } from "@/lib/format";
import type { PaginationMetaDTO } from "@/services/master-data.shared";
import type { SalesInvoiceRowDTO } from "@/services/sales.service";

export interface SalesInvoicesViewProps {
  companyName: string;
  companyCurrency: string;
  items: SalesInvoiceRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    openCount: number;
    overdueCount: number;
    paidCount: number;
    totalInvoiced: number;
    totalCollected: number;
    totalOutstanding: number;
  };
  currentFilters: {
    search: string;
    status: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canApprove: boolean;
}

export function SalesInvoicesView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  currentFilters,
  canApprove,
}: SalesInvoicesViewProps) {
  const router = useRouter();
  const {
    isPending,
    searchInput,
    setSearchInput,
    navigateWithUpdates,
    handleSortChange,
    handlePageChange,
    handlePageSizeChange,
    resetAllFilters,
  } = useListQueryNavigation({
    defaultSortBy: "issueDate",
    defaultSortDir: "desc",
  });

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) + (currentFilters.status !== "ALL" ? 1 : 0);

  const columns: DataTableColumn<SalesInvoiceRowDTO>[] = [
    {
      key: "invoiceNumber",
      header: "Invoice #",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.invoiceNumber}</div>
          <div className="text-muted-foreground text-xs">
            Issued {formatShortDate(row.issueDate)}
          </div>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-foreground font-medium">{row.customerName}</div>
          <div className="text-muted-foreground text-xs">
            {row.salesOrderNumber ? `Order ${row.salesOrderNumber}` : row.branchName}
          </div>
        </div>
      ),
    },
    {
      key: "dueDate",
      header: "Due Date",
      sortable: true,
      cell: (row) => (
        <span className="text-muted-foreground text-xs tabular-nums">
          {row.dueDate ? formatShortDate(row.dueDate) : "Due on receipt"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      cell: (row) => (
        <StatusBadge
          status={
            row.isOverdue ? "overdue" : (row.status.toLowerCase() as BusinessStatus)
          }
        />
      ),
    },
    {
      key: "totalAmount",
      header: "Total",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="tabular-nums">
          {formatCurrency(row.totalAmount, { currency: row.currency, decimals: 2 })}
        </span>
      ),
    },
    {
      key: "balanceDue",
      header: "Balance Due",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="font-semibold tabular-nums">
          {row.status === "VOID"
            ? "—"
            : formatCurrency(row.balanceDue, { currency: row.currency, decimals: 2 })}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Sales`}
        title="Sales Invoices"
        description="Track issued customer invoices, outstanding receivables, partial payments, and print/export documents."
        badge={<StatusBadge status="live_database" />}
        actions={
          canApprove ? (
            <Link href="/sales/invoices/new" className={buttonVariants({ size: "sm" })}>
              <Plus className="size-3.5" aria-hidden="true" />
              Direct invoice
            </Link>
          ) : null
        }
      />

      <SalesSubnav />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Active Invoices</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.total)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.openCount} open · {summary.paidCount} paid
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Total Invoiced</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatCurrency(summary.totalInvoiced, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
            <p className="text-muted-foreground text-[11px]">Excludes voided</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Collected</p>
            <p className="font-heading text-xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
              {formatCurrency(summary.totalCollected, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
            <p className="text-muted-foreground text-[11px]">Recorded payments</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Outstanding Receivable
            </p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatCurrency(summary.totalOutstanding, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.overdueCount} overdue
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Invoice Register</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} invoices
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search invoice #, order #, or customer..."
            searchAriaLabel="Search sales invoices"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "inv-status-filter",
                label: "Status",
                value: currentFilters.status,
                onChange: (val) =>
                  navigateWithUpdates({ status: val === "ALL" ? null : val }),
                options: [
                  { value: "ALL", label: "All statuses" },
                  { value: "OPEN", label: "Open (Unpaid / Partial)" },
                  { value: "OVERDUE", label: "Overdue" },
                  { value: "ISSUED", label: "Issued" },
                  { value: "PARTIAL", label: "Partial" },
                  { value: "PAID", label: "Paid" },
                  { value: "VOID", label: "Void" },
                ],
              },
            ]}
          />

          <DataTable
            columns={columns}
            data={items}
            getRowKey={(row) => row.id}
            onRowClick={(row) => router.push(`/sales/invoices/${row.id}`)}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Sales invoices table"
            emptyState={{
              icon: <FileSpreadsheet className="size-5" aria-hidden="true" />,
              title: "No invoices found",
              description:
                activeFilterCount > 0
                  ? "No invoices match the current filter."
                  : "Approve a sales order and convert it to an invoice, or issue a direct invoice.",
              action:
                activeFilterCount > 0 ? (
                  <Button variant="outline" size="sm" onClick={resetAllFilters}>
                    Reset filters
                  </Button>
                ) : undefined,
            }}
          />

          {pagination.total > 0 ? (
            <PaginationBar
              page={pagination.page}
              pageSize={pagination.pageSize}
              total={pagination.total}
              totalPages={pagination.totalPages}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
              itemLabel="invoices"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

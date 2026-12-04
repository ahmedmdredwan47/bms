"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Receipt } from "lucide-react";
import { PurchasingSubnav } from "@/components/modules/commercial/commercial-subnav";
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
import type { SupplierBillRowDTO } from "@/services/purchasing.service";

export interface SupplierBillsViewProps {
  companyName: string;
  companyCurrency: string;
  items: SupplierBillRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    openCount: number;
    overdueCount: number;
    paidCount: number;
    totalBilled: number;
    totalPaid: number;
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

export function SupplierBillsView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  currentFilters,
  canApprove,
}: SupplierBillsViewProps) {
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
    defaultSortBy: "billDate",
    defaultSortDir: "desc",
  });

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) + (currentFilters.status !== "ALL" ? 1 : 0);

  const columns: DataTableColumn<SupplierBillRowDTO>[] = [
    {
      key: "billNumber",
      header: "Bill #",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.billNumber}</div>
          <div className="text-muted-foreground text-xs">
            {formatShortDate(row.billDate)}
          </div>
        </div>
      ),
    },
    {
      key: "supplier",
      header: "Supplier & PO",
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-foreground font-medium">{row.supplierName}</div>
          <div className="text-muted-foreground text-xs">
            {row.poNumber ? `PO ${row.poNumber}` : row.branchName}
            {row.vendorInvoiceNumber ? ` · Vendor # ${row.vendorInvoiceNumber}` : ""}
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
        eyebrow={`${companyName} · Purchasing`}
        title="Supplier Bills"
        description="Manage vendor bills, accounts payable balances, and supplier disbursements."
        badge={<StatusBadge status="live_database" />}
        actions={
          canApprove ? (
            <Link href="/purchasing/bills/new" className={buttonVariants({ size: "sm" })}>
              <Plus className="size-3.5" aria-hidden="true" />
              Direct supplier bill
            </Link>
          ) : null
        }
      />

      <PurchasingSubnav />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Active Bills</p>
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
            <p className="text-muted-foreground text-xs font-medium">Total Billed</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatCurrency(summary.totalBilled, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Paid</p>
            <p className="font-heading text-xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
              {formatCurrency(summary.totalPaid, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Outstanding Payable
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
          <CardTitle className="text-base">Accounts Payable Register</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} bills
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search bill #, vendor invoice #, PO #, or supplier..."
            searchAriaLabel="Search supplier bills"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "bill-status-filter",
                label: "Status",
                value: currentFilters.status,
                onChange: (val) =>
                  navigateWithUpdates({ status: val === "ALL" ? null : val }),
                options: [
                  { value: "ALL", label: "All statuses" },
                  { value: "OPEN", label: "Open (Posted / Partial)" },
                  { value: "OVERDUE", label: "Overdue" },
                  { value: "POSTED", label: "Posted" },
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
            onRowClick={(row) => router.push(`/purchasing/bills/${row.id}`)}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Supplier bills table"
            emptyState={{
              icon: <Receipt className="size-5" aria-hidden="true" />,
              title: "No supplier bills found",
              description:
                activeFilterCount > 0
                  ? "No bills match the current search or status filter."
                  : "Generate a supplier bill from a received purchase order or create a direct bill.",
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
              itemLabel="bills"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, ShoppingBag } from "lucide-react";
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
import type { SalesOrderRowDTO } from "@/services/sales.service";

export interface SalesOrdersViewProps {
  companyName: string;
  companyCurrency: string;
  items: SalesOrderRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    draft: number;
    approved: number;
    invoiced: number;
    cancelled: number;
    approvedPipelineValue: number;
    invoicedTotalValue: number;
  };
  currentFilters: {
    search: string;
    status: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canWrite: boolean;
}

export function SalesOrdersView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  currentFilters,
  canWrite,
}: SalesOrdersViewProps) {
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
    defaultSortBy: "orderDate",
    defaultSortDir: "desc",
  });

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) + (currentFilters.status !== "ALL" ? 1 : 0);

  const columns: DataTableColumn<SalesOrderRowDTO>[] = [
    {
      key: "orderNumber",
      header: "Order #",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.orderNumber}</div>
          <div className="text-muted-foreground text-xs">
            {formatShortDate(row.orderDate)}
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
            {row.customerCode ?? "No code"} · {row.branchName}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      cell: (row) => <StatusBadge status={row.status.toLowerCase() as BusinessStatus} />,
    },
    {
      key: "invoice",
      header: "Invoice / Quote",
      cell: (row) => (
        <div className="space-y-0.5 text-xs">
          {row.activeInvoiceId && row.activeInvoiceNumber ? (
            <Link
              href={`/sales/invoices/${row.activeInvoiceId}`}
              onClick={(e) => e.stopPropagation()}
              className="text-primary font-mono font-medium underline-offset-4 hover:underline"
            >
              {row.activeInvoiceNumber}
            </Link>
          ) : (
            <span className="text-muted-foreground">Not invoiced</span>
          )}
          {row.quotationNumber ? (
            <div className="text-muted-foreground font-mono text-[11px]">
              From {row.quotationNumber}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "totalAmount",
      header: "Total",
      align: "right",
      sortable: true,
      cell: (row) => (
        <div className="text-right">
          <div className="font-medium tabular-nums">
            {formatCurrency(row.totalAmount, { currency: row.currency, decimals: 2 })}
          </div>
          <div className="text-muted-foreground text-[11px]">
            {formatNumber(row.itemCount)} lines
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Sales`}
        title="Sales Orders"
        description="Manage customer sales orders, approvals, stock-backed invoicing, and payment status."
        badge={<StatusBadge status="live_database" />}
        actions={
          canWrite ? (
            <div className="flex flex-wrap gap-2">
              <Link
                href="/sales/quotations/new"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Plus className="size-3.5" aria-hidden="true" />
                New quotation
              </Link>
              <Link href="/sales/new" className={buttonVariants({ size: "sm" })}>
                <Plus className="size-3.5" aria-hidden="true" />
                New sales order
              </Link>
            </div>
          ) : null
        }
      />

      <SalesSubnav />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Total Orders</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.total)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.draft} draft · {summary.cancelled} cancelled
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Approved (Ready to Invoice)
            </p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.approved)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {formatCurrency(summary.approvedPipelineValue, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Invoiced Orders</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.invoiced)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              Stock deducted &amp; billed
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Invoiced Volume</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatCurrency(summary.invoicedTotalValue, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
            <p className="text-muted-foreground text-[11px]">Confirmed order total</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Sales Order Ledger</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} matching orders
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search order # or customer..."
            searchAriaLabel="Search sales orders"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "so-status-filter",
                label: "Status",
                value: currentFilters.status,
                onChange: (val) =>
                  navigateWithUpdates({ status: val === "ALL" ? null : val }),
                options: [
                  { value: "ALL", label: "All statuses" },
                  { value: "DRAFT", label: "Draft" },
                  { value: "APPROVED", label: "Approved" },
                  { value: "INVOICED", label: "Invoiced" },
                  { value: "CANCELLED", label: "Cancelled" },
                ],
              },
            ]}
          />

          <DataTable
            columns={columns}
            data={items}
            getRowKey={(row) => row.id}
            onRowClick={(row) => router.push(`/sales/orders/${row.id}`)}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Sales orders table"
            emptyState={{
              icon: <ShoppingBag className="size-5" aria-hidden="true" />,
              title: "No sales orders found",
              description:
                activeFilterCount > 0
                  ? "No sales orders match your current search or filter."
                  : "Create a sales order or convert an accepted quotation to begin fulfillment.",
              action:
                activeFilterCount > 0 ? (
                  <Button variant="outline" size="sm" onClick={resetAllFilters}>
                    Reset filters
                  </Button>
                ) : canWrite ? (
                  <Link href="/sales/new" className={buttonVariants({ size: "sm" })}>
                    Create sales order
                  </Link>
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
              itemLabel="orders"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

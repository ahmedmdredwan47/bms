"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Truck } from "lucide-react";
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
import type { PurchaseOrderRowDTO } from "@/services/purchasing.service";

export interface PurchaseOrdersViewProps {
  companyName: string;
  companyCurrency: string;
  items: PurchaseOrderRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    draft: number;
    openOrders: number;
    receivedOrders: number;
    billedOrPaid: number;
    totalSpend: number;
  };
  currentFilters: {
    search: string;
    status: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canWrite: boolean;
}

export function PurchaseOrdersView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  currentFilters,
  canWrite,
}: PurchaseOrdersViewProps) {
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

  const columns: DataTableColumn<PurchaseOrderRowDTO>[] = [
    {
      key: "poNumber",
      header: "PO #",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.poNumber}</div>
          <div className="text-muted-foreground text-xs">
            {formatShortDate(row.orderDate)}
          </div>
        </div>
      ),
    },
    {
      key: "supplier",
      header: "Supplier & Warehouse",
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-foreground font-medium">{row.supplierName}</div>
          <div className="text-muted-foreground text-xs">
            {row.branchName} ({row.branchCode})
          </div>
        </div>
      ),
    },
    {
      key: "progress",
      header: "Receipt / Billing",
      cell: (row) => (
        <div className="text-muted-foreground space-y-0.5 text-xs tabular-nums">
          <div>
            Received: {formatNumber(row.totalReceivedUnits)} /{" "}
            {formatNumber(row.totalOrderedUnits)}
          </div>
          <div>
            Billed: {formatNumber(row.totalBilledUnits)} /{" "}
            {formatNumber(row.totalOrderedUnits)}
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
      key: "totalAmount",
      header: "Total",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.totalAmount, { currency: row.currency, decimals: 2 })}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Purchasing`}
        title="Purchase Orders"
        description="Create supplier purchase orders, receive goods into warehouse stock, and generate vendor bills."
        badge={<StatusBadge status="live_database" />}
        actions={
          canWrite ? (
            <Link href="/purchasing/new" className={buttonVariants({ size: "sm" })}>
              <Plus className="size-3.5" aria-hidden="true" />
              New purchase order
            </Link>
          ) : null
        }
      />

      <PurchasingSubnav />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Active POs</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.total)}
            </p>
            <p className="text-muted-foreground text-[11px]">{summary.draft} draft</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Awaiting Receipt</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.openOrders)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              Ordered &amp; partial receipts
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Received / Billed</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.receivedOrders + summary.billedOrPaid)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.billedOrPaid} billed or paid
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Total Spend</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatCurrency(summary.totalSpend, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
            <p className="text-muted-foreground text-[11px]">Excludes cancelled POs</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Purchase Order Ledger</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} purchase orders
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search PO # or supplier..."
            searchAriaLabel="Search purchase orders"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "po-status-filter",
                label: "Status",
                value: currentFilters.status,
                onChange: (val) =>
                  navigateWithUpdates({ status: val === "ALL" ? null : val }),
                options: [
                  { value: "ALL", label: "All statuses" },
                  { value: "DRAFT", label: "Draft" },
                  { value: "ORDERED", label: "Ordered" },
                  { value: "PARTIALLY_RECEIVED", label: "Part. Received" },
                  { value: "RECEIVED", label: "Received" },
                  { value: "BILLED", label: "Billed" },
                  { value: "PAID", label: "Paid" },
                  { value: "CANCELLED", label: "Cancelled" },
                ],
              },
            ]}
          />

          <DataTable
            columns={columns}
            data={items}
            getRowKey={(row) => row.id}
            onRowClick={(row) => router.push(`/purchasing/orders/${row.id}`)}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Purchase orders table"
            emptyState={{
              icon: <Truck className="size-5" aria-hidden="true" />,
              title: "No purchase orders found",
              description:
                activeFilterCount > 0
                  ? "No purchase orders match the current filter."
                  : "Create a purchase order to replenish warehouse stock from suppliers.",
              action:
                activeFilterCount > 0 ? (
                  <Button variant="outline" size="sm" onClick={resetAllFilters}>
                    Reset filters
                  </Button>
                ) : canWrite ? (
                  <Link href="/purchasing/new" className={buttonVariants({ size: "sm" })}>
                    Create purchase order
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
              itemLabel="purchase orders"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

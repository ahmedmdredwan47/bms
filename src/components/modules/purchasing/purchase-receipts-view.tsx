"use client";

import * as React from "react";
import Link from "next/link";
import { PackageCheck } from "lucide-react";
import { PurchasingSubnav } from "@/components/modules/commercial/commercial-subnav";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useListQueryNavigation } from "@/hooks/use-list-query-navigation";
import { formatCurrency, formatNumber, formatShortDate } from "@/lib/format";
import type { PaginationMetaDTO } from "@/services/master-data.shared";
import type { PurchaseReceiptRowDTO } from "@/services/purchasing.service";

export interface PurchaseReceiptsViewProps {
  companyName: string;
  companyCurrency: string;
  items: PurchaseReceiptRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalReceipts: number;
    totalUnitsReceived: number;
    totalCostReceived: number;
  };
  currentFilters: {
    search: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
}

export function PurchaseReceiptsView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  currentFilters,
}: PurchaseReceiptsViewProps) {
  const {
    isPending,
    searchInput,
    setSearchInput,
    handleSortChange,
    handlePageChange,
    handlePageSizeChange,
    resetAllFilters,
  } = useListQueryNavigation({
    defaultSortBy: "receivedAt",
    defaultSortDir: "desc",
  });

  const columns: DataTableColumn<PurchaseReceiptRowDTO>[] = [
    {
      key: "receiptNumber",
      header: "Receipt #",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.receiptNumber}</div>
          <div className="text-muted-foreground text-xs">
            {formatShortDate(row.receivedAt)}
          </div>
        </div>
      ),
    },
    {
      key: "poNumber",
      header: "Purchase Order",
      cell: (row) => (
        <Link
          href={`/purchasing/orders/${row.purchaseOrderId}`}
          className="text-primary font-mono text-xs font-medium underline-offset-4 hover:underline"
        >
          {row.poNumber}
        </Link>
      ),
    },
    {
      key: "supplier",
      header: "Supplier",
      cell: (row) => (
        <Link
          href={`/suppliers/${row.supplierId}`}
          className="text-foreground hover:text-primary font-medium underline-offset-4 hover:underline"
        >
          {row.supplierName}
        </Link>
      ),
    },
    {
      key: "warehouse",
      header: "Warehouse",
      cell: (row) => (
        <span className="text-xs">
          {row.warehouseName} ({row.warehouseCode})
        </span>
      ),
    },
    {
      key: "units",
      header: "Qty Received",
      align: "right",
      cell: (row) => (
        <span className="tabular-nums">{formatNumber(row.totalQuantityReceived)}</span>
      ),
    },
    {
      key: "totalCost",
      header: "Received Value",
      align: "right",
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.totalCost, { currency: companyCurrency, decimals: 2 })}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Purchasing`}
        title="Goods Receipts"
        description="Audited inbound warehouse receipts linked to purchase orders and inventory movements."
        badge={<StatusBadge status="live_database" />}
      />

      <PurchasingSubnav />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Total Receipts</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.totalReceipts)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Units Received</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.totalUnitsReceived)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Received Value</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatCurrency(summary.totalCostReceived, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Goods Receipt Ledger</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} receipts
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search receipt #, PO #, supplier, or warehouse..."
            searchAriaLabel="Search goods receipts"
            activeFilterCount={currentFilters.search ? 1 : 0}
            onReset={resetAllFilters}
          />

          <DataTable
            columns={columns}
            data={items}
            getRowKey={(row) => row.id}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Goods receipts table"
            emptyState={{
              icon: <PackageCheck className="size-5" aria-hidden="true" />,
              title: "No goods receipts recorded",
              description: currentFilters.search
                ? "No receipts match your search query."
                : "Receive goods on an ordered purchase order to record warehouse receipts.",
              action: currentFilters.search ? (
                <Button variant="outline" size="sm" onClick={resetAllFilters}>
                  Reset search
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
              itemLabel="receipts"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

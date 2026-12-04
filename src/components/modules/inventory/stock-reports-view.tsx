"use client";

import * as React from "react";
import { BarChart3, Download } from "lucide-react";
import { InventorySubnav } from "@/components/modules/inventory/inventory-subnav";
import { MovementTypeBadge } from "@/components/modules/inventory/movement-type-badge";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useListQueryNavigation } from "@/hooks/use-list-query-navigation";
import { formatCurrency, formatNumber, formatQuantity } from "@/lib/format";
import type {
  InventoryMetadataDTO,
  StockMovementReportDTO,
  StockReportProductRowDTO,
} from "@/services/inventory.service";

export interface StockReportsViewProps {
  companyName: string;
  companyCurrency: string;
  report: StockMovementReportDTO;
  metadata: InventoryMetadataDTO;
  alertCount: number;
  currentFilters: {
    search: string;
    warehouseId: string;
    dateFrom: string;
    dateTo: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
}

export function StockReportsView({
  companyName,
  companyCurrency,
  report,
  metadata,
  alertCount,
  currentFilters,
}: StockReportsViewProps) {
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
    defaultSortBy: "closingValue",
    defaultSortDir: "desc",
  });

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) +
    (currentFilters.warehouseId !== "ALL" ? 1 : 0) +
    (currentFilters.dateFrom ? 1 : 0) +
    (currentFilters.dateTo ? 1 : 0);

  const exportParams = new URLSearchParams({ format: "csv" });
  if (currentFilters.warehouseId !== "ALL") {
    exportParams.set("warehouseId", currentFilters.warehouseId);
  }
  if (currentFilters.dateFrom) exportParams.set("dateFrom", currentFilters.dateFrom);
  if (currentFilters.dateTo) exportParams.set("dateTo", currentFilters.dateTo);
  if (currentFilters.search) exportParams.set("search", currentFilters.search);

  const columns: DataTableColumn<StockReportProductRowDTO>[] = [
    {
      key: "sku",
      header: "SKU / Product",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.sku}</div>
          <div className="text-foreground font-medium">{row.productName}</div>
          <div className="text-muted-foreground text-xs">
            {row.categoryName || "Uncategorized"}
          </div>
        </div>
      ),
    },
    {
      key: "openingQty",
      header: "Opening Qty",
      align: "right",
      cell: (row) => (
        <span className="text-muted-foreground tabular-nums">
          {formatQuantity(row.openingQty, row.unitCode)}
        </span>
      ),
    },
    {
      key: "inboundQty",
      header: "Inbound",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="text-emerald-700 tabular-nums dark:text-emerald-400">
          +{formatQuantity(row.inboundQty)}
        </span>
      ),
    },
    {
      key: "outboundQty",
      header: "Outbound",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="text-rose-700 tabular-nums dark:text-rose-400">
          -{formatQuantity(row.outboundQty)}
        </span>
      ),
    },
    {
      key: "netChange",
      header: "Net Change",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {row.netChange > 0 ? "+" : ""}
          {formatQuantity(row.netChange)}
        </span>
      ),
    },
    {
      key: "closingQty",
      header: "Closing Qty",
      align: "right",
      cell: (row) => (
        <span className="font-semibold tabular-nums">
          {formatQuantity(row.closingQty, row.unitCode)}
        </span>
      ),
    },
    {
      key: "closingValue",
      header: "Closing Valuation",
      align: "right",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5 text-right tabular-nums">
          <div className="font-semibold">
            {formatCurrency(row.closingValue, {
              currency: companyCurrency,
              decimals: 2,
            })}
          </div>
          <div className="text-muted-foreground text-[11px]">
            Avg{" "}
            {formatCurrency(row.averageCost, {
              currency: companyCurrency,
              decimals: 2,
            })}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Inventory Analytics`}
        title="Stock Movement & Valuation Reports"
        description="Audit-ready roll-forward movement report, inbound/outbound throughput by type, and warehouse valuation summary."
        badge={<StatusBadge status="live_database" />}
        actions={
          <a
            href={`/api/inventory/reports?${exportParams.toString()}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download className="size-3.5" aria-hidden="true" />
            Export CSV
          </a>
        }
      />

      <InventorySubnav alertCount={alertCount} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Current Inventory Value
            </p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatCurrency(report.summary.currentInventoryValue, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {formatQuantity(report.summary.currentUnitsOnHand)} total units on hand
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Period Inbound Volume
            </p>
            <p className="font-heading text-xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              +{formatQuantity(report.summary.totalInboundQty)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {formatCurrency(report.summary.totalInboundValue, {
                currency: companyCurrency,
                decimals: 2,
              })}{" "}
              value received
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Period Outbound Volume
            </p>
            <p className="font-heading text-xl font-semibold text-rose-700 tabular-nums dark:text-rose-400">
              -{formatQuantity(report.summary.totalOutboundQty)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {formatCurrency(report.summary.totalOutboundValue, {
                currency: companyCurrency,
                decimals: 2,
              })}{" "}
              value issued
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Total Ledger Movements
            </p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatNumber(report.summary.totalMovements)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              Net qty: {report.summary.netQtyChange > 0 ? "+" : ""}
              {formatQuantity(report.summary.netQtyChange)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Movements by Type</CardTitle>
            <CardDescription>
              Activity breakdown across opening balances, adjustments, and transfers.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {report.movementBreakdown.length === 0 ? (
              <p className="text-muted-foreground text-xs">
                No movements recorded in the selected date window.
              </p>
            ) : (
              report.movementBreakdown.map((entry) => (
                <div
                  key={entry.movementType}
                  className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <MovementTypeBadge type={entry.movementType} />
                    <span className="text-muted-foreground tabular-nums">
                      {entry.count} txn(s)
                    </span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="font-medium">
                      {formatQuantity(entry.totalQuantity)} units
                    </span>
                    <span className="text-muted-foreground ml-2">
                      (
                      {formatCurrency(entry.totalCost, {
                        currency: companyCurrency,
                        decimals: 2,
                      })}
                      )
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Valuation by Warehouse</CardTitle>
            <CardDescription>
              Current stock value and SKU distribution per authorized warehouse.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {report.warehouseBreakdown.length === 0 ? (
              <p className="text-muted-foreground text-xs">
                No accessible warehouse locations found.
              </p>
            ) : (
              report.warehouseBreakdown.map((wh) => (
                <div
                  key={wh.id}
                  className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono">
                      {wh.code}
                    </Badge>
                    <div>
                      <p className="font-medium">{wh.name}</p>
                      <p className="text-muted-foreground text-[11px]">
                        {wh.skuCount} SKUs · {formatQuantity(wh.totalUnitsOnHand)} units
                      </p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-semibold">
                      {formatCurrency(wh.totalValuation, {
                        currency: companyCurrency,
                        decimals: 2,
                      })}
                    </p>
                    {wh.lowStockCount + wh.outOfStockCount > 0 ? (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300">
                        {wh.lowStockCount + wh.outOfStockCount} alert(s)
                      </p>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">
            Product Stock Roll-Forward &amp; Valuation
          </CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {report.pagination.total} products
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search SKU, product name, or category..."
            searchAriaLabel="Search stock report"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "rep-warehouse-filter",
                label: "Warehouse",
                value: currentFilters.warehouseId,
                onChange: (value) =>
                  navigateWithUpdates({
                    warehouseId: value === "ALL" ? null : value,
                  }),
                options: [
                  { value: "ALL", label: "All accessible warehouses" },
                  ...metadata.warehouses.map((wh) => ({
                    value: wh.id,
                    label: `${wh.name} (${wh.code})`,
                  })),
                ],
              },
            ]}
            endSlot={
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  aria-label="Report date from"
                  value={currentFilters.dateFrom}
                  onChange={(e) =>
                    navigateWithUpdates({ dateFrom: e.target.value || null })
                  }
                  className="h-9 w-36 text-xs"
                />
                <Input
                  type="date"
                  aria-label="Report date to"
                  value={currentFilters.dateTo}
                  onChange={(e) =>
                    navigateWithUpdates({ dateTo: e.target.value || null })
                  }
                  className="h-9 w-36 text-xs"
                />
              </div>
            }
          />

          <DataTable
            columns={columns}
            data={report.items}
            getRowKey={(row) => row.productId}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Stock movement and valuation report table"
            emptyState={{
              icon: <BarChart3 className="size-5" aria-hidden="true" />,
              title: "No stock report rows available",
              description:
                "Record opening stock or adjust filters to view product movement roll-forwards.",
            }}
          />

          {report.pagination.total > 0 ? (
            <PaginationBar
              page={report.pagination.page}
              pageSize={report.pagination.pageSize}
              total={report.pagination.total}
              totalPages={report.pagination.totalPages}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
              itemLabel="products"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

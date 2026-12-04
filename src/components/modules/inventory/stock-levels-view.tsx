"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  Eye,
  History,
  MoreHorizontal,
  Package,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { InventorySubnav } from "@/components/modules/inventory/inventory-subnav";
import { StockAdjustmentDialog } from "@/components/modules/inventory/stock-adjustment-dialog";
import { StockTransferDialog } from "@/components/modules/inventory/stock-transfer-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { StatusBadge, type BusinessStatus } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useListQueryNavigation } from "@/hooks/use-list-query-navigation";
import {
  formatCurrency,
  formatDateTimeUtc,
  formatNumber,
  formatQuantity,
} from "@/lib/format";
import type {
  InventoryMetadataDTO,
  StockBalanceRowDTO,
  StockHealthStatus,
  StockSummaryMetricsDTO,
} from "@/services/inventory.service";
import type { PaginationMetaDTO } from "@/services/master-data.shared";
import type { StockAdjustmentTypeValue } from "@/validation/inventory.schema";

function mapHealthToBadge(status: StockHealthStatus): BusinessStatus {
  switch (status) {
    case "NEGATIVE":
      return "negative_stock";
    case "OUT_OF_STOCK":
      return "out_of_stock";
    case "LOW_STOCK":
      return "low_stock";
    case "IN_STOCK":
    default:
      return "in_stock";
  }
}

export interface StockLevelsViewProps {
  companyName: string;
  companyCurrency: string;
  items: StockBalanceRowDTO[];
  pagination: PaginationMetaDTO;
  summary: StockSummaryMetricsDTO;
  allowNegativeStock: boolean;
  metadata: InventoryMetadataDTO;
  alertCount: number;
  currentFilters: {
    search: string;
    warehouseId: string;
    categoryId: string;
    stockStatus: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canAdjustInventory: boolean;
  canTransferInventory: boolean;
}

export function StockLevelsView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  allowNegativeStock,
  metadata,
  alertCount,
  currentFilters,
  canAdjustInventory,
  canTransferInventory,
}: StockLevelsViewProps) {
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
    defaultSortBy: "productName",
    defaultSortDir: "asc",
  });

  const [adjustmentOpen, setAdjustmentOpen] = React.useState(false);
  const [adjustmentInitial, setAdjustmentInitial] = React.useState<{
    adjustmentType?: StockAdjustmentTypeValue;
    warehouseId?: string;
    productId?: string;
  }>({});
  const [transferOpen, setTransferOpen] = React.useState(false);
  const [transferInitial, setTransferInitial] = React.useState<{
    sourceWarehouseId?: string;
    productId?: string;
  }>({});

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) +
    (currentFilters.warehouseId !== "ALL" ? 1 : 0) +
    (currentFilters.categoryId !== "ALL" ? 1 : 0) +
    (currentFilters.stockStatus !== "ALL" ? 1 : 0);

  function openAdjustment(preset?: {
    adjustmentType?: StockAdjustmentTypeValue;
    warehouseId?: string;
    productId?: string;
  }) {
    setAdjustmentInitial(preset ?? {});
    setAdjustmentOpen(true);
  }

  function openTransfer(preset?: { sourceWarehouseId?: string; productId?: string }) {
    setTransferInitial(preset ?? {});
    setTransferOpen(true);
  }

  const columns: DataTableColumn<StockBalanceRowDTO>[] = [
    {
      key: "sku",
      header: "SKU / Product",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-medium">{row.sku}</span>
            {row.productStatus === "INACTIVE" ? (
              <Badge variant="outline" className="h-4 px-1 text-[10px]">
                Inactive
              </Badge>
            ) : null}
          </div>
          <div className="text-foreground font-medium">{row.productName}</div>
          <div className="text-muted-foreground text-xs">
            {row.categoryName || "Uncategorized"}
          </div>
        </div>
      ),
    },
    {
      key: "warehouseName",
      header: "Warehouse",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-foreground text-xs font-medium">{row.warehouseName}</div>
          <div className="text-muted-foreground font-mono text-[11px]">
            {row.warehouseCode}
          </div>
        </div>
      ),
    },
    {
      key: "quantityOnHand",
      header: "On Hand",
      align: "right",
      sortable: true,
      cell: (row) => {
        const threshold = Math.max(row.reorderPoint, row.minStockLevel);
        return (
          <div className="space-y-0.5 text-right">
            <div className="font-semibold tabular-nums">
              {formatQuantity(row.quantityOnHand, row.unitCode)}
            </div>
            <div className="text-muted-foreground text-[11px] tabular-nums">
              Reorder ≤ {formatNumber(threshold)}
            </div>
          </div>
        );
      },
    },
    {
      key: "averageCost",
      header: "Avg Cost",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="text-muted-foreground tabular-nums">
          {formatCurrency(row.averageCost, {
            currency: companyCurrency,
            decimals: 2,
          })}
        </span>
      ),
    },
    {
      key: "totalValue",
      header: "Valuation",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.totalValue, {
            currency: companyCurrency,
            decimals: 2,
          })}
        </span>
      ),
    },
    {
      key: "stockStatus",
      header: "Status",
      cell: (row) => <StatusBadge status={mapHealthToBadge(row.stockStatus)} />,
    },
    {
      key: "lastMovementAt",
      header: "Last Movement",
      sortable: true,
      cell: (row) => (
        <span className="text-muted-foreground text-xs tabular-nums">
          {row.lastMovementAt ? formatDateTimeUtc(row.lastMovementAt) : "—"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div
          className="flex justify-end"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Stock actions for ${row.sku} at ${row.warehouseCode}`}
                />
              }
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {canAdjustInventory ? (
                <DropdownMenuItem
                  onClick={() =>
                    openAdjustment({
                      adjustmentType: "INCREASE",
                      warehouseId: row.warehouseId,
                      productId: row.productId,
                    })
                  }
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  Adjust stock
                </DropdownMenuItem>
              ) : null}
              {canTransferInventory && metadata.warehouses.length >= 2 ? (
                <DropdownMenuItem
                  onClick={() =>
                    openTransfer({
                      sourceWarehouseId: row.warehouseId,
                      productId: row.productId,
                    })
                  }
                >
                  <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                  Transfer stock
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() =>
                  router.push(
                    `/inventory/movements?productId=${encodeURIComponent(row.productId)}&warehouseId=${encodeURIComponent(row.warehouseId)}`
                  )
                }
              >
                <History className="size-3.5" aria-hidden="true" />
                Movement history
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push(`/products/${row.productId}`)}>
                <Eye className="size-3.5" aria-hidden="true" />
                View product
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Inventory Control`}
        title="Inventory & Warehouses"
        description="Track live multi-warehouse stock balances, moving-average valuations, adjustments, and inter-branch transfers."
        badge={<StatusBadge status="live_database" />}
        actions={
          canAdjustInventory || canTransferInventory ? (
            <div className="flex flex-wrap items-center gap-2">
              {canAdjustInventory ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openAdjustment({ adjustmentType: "OPENING_STOCK" })}
                    disabled={
                      metadata.warehouses.length === 0 || metadata.products.length === 0
                    }
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Opening Stock
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openAdjustment({ adjustmentType: "INCREASE" })}
                    disabled={
                      metadata.warehouses.length === 0 || metadata.products.length === 0
                    }
                  >
                    <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                    Stock Adjustment
                  </Button>
                </>
              ) : null}
              {canTransferInventory ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openTransfer()}
                  disabled={
                    metadata.warehouses.length < 2 || metadata.products.length === 0
                  }
                >
                  <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                  Transfer Stock
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />

      <InventorySubnav alertCount={alertCount} />

      {summary.uninitializedTrackedProducts > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/25 bg-sky-500/5 px-4 py-3 text-xs">
          <div className="space-y-0.5">
            <p className="text-foreground font-medium">
              {summary.uninitializedTrackedProducts} tracked product
              {summary.uninitializedTrackedProducts === 1 ? "" : "s"} ha
              {summary.uninitializedTrackedProducts === 1 ? "s" : "ve"} no opening stock
              in your accessible warehouses yet.
            </p>
            <p className="text-muted-foreground">
              Record opening stock balances with unit cost and reason to start tracking
              valuation and alerts.
            </p>
          </div>
          {canAdjustInventory && metadata.warehouses.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => openAdjustment({ adjustmentType: "OPENING_STOCK" })}
            >
              Set Opening Stock
            </Button>
          ) : null}
        </div>
      ) : null}

      {alertCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <span>
              <strong>{alertCount}</strong> low-stock or out-of-stock replenishment alert
              {alertCount === 1 ? "" : "s"} across your authorized warehouses.
            </span>
          </div>
          <Link
            href="/inventory/alerts"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Review alerts
          </Link>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Inventory Valuation
            </p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatCurrency(summary.totalValuation, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.distinctSkusInStock} stocked SKUs across warehouses
            </p>
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Units On Hand</p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatQuantity(summary.totalUnitsOnHand)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.totalBalanceRows} warehouse SKU balance records
            </p>
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Low &amp; Out of Stock
            </p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatNumber(
                summary.lowStockCount +
                  summary.outOfStockCount +
                  summary.negativeStockCount
              )}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.lowStockCount} low · {summary.outOfStockCount} out
              {summary.negativeStockCount > 0
                ? ` · ${summary.negativeStockCount} negative`
                : ""}
            </p>
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Negative Stock Policy
            </p>
            <p className="font-heading text-foreground text-xl font-semibold">
              {allowNegativeStock ? "Allowed" : "Blocked"}
            </p>
            <p className="text-muted-foreground text-[11px]">
              Controlled in{" "}
              <Link
                href="/inventory/warehouses"
                className="text-primary underline-offset-4 hover:underline"
              >
                Warehouses &amp; Settings
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">
            Current Warehouse Stock &amp; Valuation
          </CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} stock records
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search SKU, barcode, product, category, or warehouse..."
            searchAriaLabel="Search inventory stock"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "stock-warehouse-filter",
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
              {
                id: "stock-category-filter",
                label: "Category",
                value: currentFilters.categoryId,
                onChange: (value) =>
                  navigateWithUpdates({
                    categoryId: value === "ALL" ? null : value,
                  }),
                options: [
                  { value: "ALL", label: "All categories" },
                  ...metadata.categories.map((cat) => ({
                    value: cat.id,
                    label: cat.name,
                  })),
                ],
              },
              {
                id: "stock-health-filter",
                label: "Stock status",
                value: currentFilters.stockStatus,
                onChange: (value) =>
                  navigateWithUpdates({
                    stockStatus: value === "ALL" ? null : value,
                  }),
                options: [
                  { value: "ALL", label: "All stock levels" },
                  { value: "IN_STOCK", label: "In stock" },
                  { value: "LOW_STOCK", label: "Low stock" },
                  { value: "OUT_OF_STOCK", label: "Out of stock" },
                  { value: "NEGATIVE", label: "Negative" },
                ],
              },
            ]}
          />

          <DataTable
            columns={columns}
            data={items}
            getRowKey={(row) => row.id}
            onRowClick={(row) => router.push(`/products/${row.productId}`)}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Current warehouse stock levels and valuations"
            emptyState={
              summary.totalBalanceRows === 0
                ? {
                    icon: <Package className="size-5" aria-hidden="true" />,
                    title: "No warehouse stock recorded yet",
                    description:
                      "Record opening stock for your tracked products to establish warehouse quantities and valuations.",
                    action: canAdjustInventory ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          openAdjustment({ adjustmentType: "OPENING_STOCK" })
                        }
                        disabled={
                          metadata.warehouses.length === 0 ||
                          metadata.products.length === 0
                        }
                      >
                        Record Opening Stock
                      </Button>
                    ) : undefined,
                  }
                : {
                    title: "No matching stock balances",
                    description:
                      "Try clearing or adjusting your warehouse, category, or status filters.",
                    action: (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={resetAllFilters}
                      >
                        Reset filters
                      </Button>
                    ),
                  }
            }
          />

          {pagination.total > 0 ? (
            <PaginationBar
              page={pagination.page}
              pageSize={pagination.pageSize}
              total={pagination.total}
              totalPages={pagination.totalPages}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
              itemLabel="stock records"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>

      {canAdjustInventory ? (
        <StockAdjustmentDialog
          open={adjustmentOpen}
          onOpenChange={setAdjustmentOpen}
          companyCurrency={companyCurrency}
          metadata={metadata}
          initialValues={adjustmentInitial}
        />
      ) : null}

      {canTransferInventory ? (
        <StockTransferDialog
          open={transferOpen}
          onOpenChange={setTransferOpen}
          metadata={metadata}
          initialSourceWarehouseId={transferInitial.sourceWarehouseId}
          initialProductId={transferInitial.productId}
        />
      ) : null}
    </div>
  );
}

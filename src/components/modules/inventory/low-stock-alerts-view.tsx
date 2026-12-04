"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Plus } from "lucide-react";
import { InventorySubnav } from "@/components/modules/inventory/inventory-subnav";
import { StockAdjustmentDialog } from "@/components/modules/inventory/stock-adjustment-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { StatusBadge, type BusinessStatus } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useListQueryNavigation } from "@/hooks/use-list-query-navigation";
import { formatCurrency, formatNumber, formatQuantity } from "@/lib/format";
import type {
  InventoryMetadataDTO,
  LowStockAlertRowDTO,
} from "@/services/inventory.service";
import type { PaginationMetaDTO } from "@/services/master-data.shared";
import type { StockAdjustmentTypeValue } from "@/validation/inventory.schema";

function mapSeverityBadge(
  severity: "LOW_STOCK" | "OUT_OF_STOCK" | "NEGATIVE"
): BusinessStatus {
  if (severity === "NEGATIVE") return "negative_stock";
  if (severity === "OUT_OF_STOCK") return "out_of_stock";
  return "low_stock";
}

export interface LowStockAlertsViewProps {
  companyName: string;
  companyCurrency: string;
  items: LowStockAlertRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalAlerts: number;
    lowStockAlerts: number;
    outOfStockAlerts: number;
    negativeStockAlerts: number;
    estimatedTotalReplenishmentCost: number;
  };
  metadata: InventoryMetadataDTO;
  currentFilters: {
    search: string;
    warehouseId: string;
    severity: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canAdjustInventory: boolean;
}

export function LowStockAlertsView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  metadata,
  currentFilters,
  canAdjustInventory,
}: LowStockAlertsViewProps) {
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
    defaultSortBy: "shortage",
    defaultSortDir: "desc",
  });

  const [adjustOpen, setAdjustOpen] = React.useState(false);
  const [adjustPreset, setAdjustPreset] = React.useState<{
    adjustmentType?: StockAdjustmentTypeValue;
    warehouseId?: string;
    productId?: string;
    reason?: string;
  }>({});

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) +
    (currentFilters.warehouseId !== "ALL" ? 1 : 0) +
    (currentFilters.severity !== "ALL" ? 1 : 0);

  const columns: DataTableColumn<LowStockAlertRowDTO>[] = [
    {
      key: "sku",
      header: "Product",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.sku}</div>
          <Link
            href={`/products/${row.productId}`}
            className="text-foreground hover:text-primary font-medium underline-offset-4 hover:underline"
          >
            {row.productName}
          </Link>
          <div className="text-muted-foreground text-xs">
            {row.preferredSupplierName ? (
              <>
                Supplier:{" "}
                <Link
                  href={`/suppliers/${row.preferredSupplierId}`}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {row.preferredSupplierName}
                </Link>
              </>
            ) : (
              row.categoryName || "No preferred supplier"
            )}
          </div>
        </div>
      ),
    },
    {
      key: "warehouse",
      header: "Warehouse",
      cell: (row) =>
        row.warehouseName ? (
          <div className="space-y-0.5">
            <div className="text-xs font-medium">{row.warehouseName}</div>
            <div className="text-muted-foreground font-mono text-[11px]">
              {row.warehouseCode}
            </div>
          </div>
        ) : (
          <Badge variant="outline" className="text-[11px]">
            Not initialized
          </Badge>
        ),
    },
    {
      key: "quantityOnHand",
      header: "On Hand / Threshold",
      align: "right",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5 text-right tabular-nums">
          <div className="font-semibold">
            {formatQuantity(row.quantityOnHand, row.unitCode)}
          </div>
          <div className="text-muted-foreground text-[11px]">
            Reorder ≤ {formatNumber(Math.max(row.reorderPoint, row.minStockLevel))}
          </div>
        </div>
      ),
    },
    {
      key: "shortage",
      header: "Shortage",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="font-medium text-amber-700 tabular-nums dark:text-amber-300">
          {formatQuantity(row.shortageQty, row.unitCode)}
        </span>
      ),
    },
    {
      key: "suggested",
      header: "Suggested Reorder",
      align: "right",
      cell: (row) => (
        <div className="space-y-0.5 text-right tabular-nums">
          <div className="font-medium">
            {formatQuantity(row.suggestedOrderQty, row.unitCode)}
          </div>
          <div className="text-muted-foreground text-[11px]">
            Est.{" "}
            {formatCurrency(row.estimatedReplenishmentCost, {
              currency: companyCurrency,
              decimals: 2,
            })}
          </div>
        </div>
      ),
    },
    {
      key: "severity",
      header: "Alert Level",
      cell: (row) => <StatusBadge status={mapSeverityBadge(row.severity)} />,
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      cell: (row) =>
        canAdjustInventory ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              setAdjustPreset({
                adjustmentType: row.isUninitialized ? "OPENING_STOCK" : "INCREASE",
                warehouseId: row.warehouseId ?? metadata.warehouses[0]?.id,
                productId: row.productId,
                reason: row.isUninitialized
                  ? "Initial warehouse opening stock count"
                  : "Low-stock replenishment stock-in",
              });
              setAdjustOpen(true);
            }}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            {row.isUninitialized ? "Initialize" : "Restock"}
          </Button>
        ) : (
          <span className="text-muted-foreground text-xs">View only</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Replenishment`}
        title="Low-Stock Alerts"
        description="Products at or below reorder points and minimum stock thresholds across authorized warehouses."
        badge={<StatusBadge status="live_database" />}
      />

      <InventorySubnav alertCount={summary.totalAlerts} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Total Alerts</p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatNumber(summary.totalAlerts)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Low Stock</p>
            <p className="font-heading text-xl font-semibold text-amber-700 tabular-nums dark:text-amber-300">
              {formatNumber(summary.lowStockAlerts)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Out of Stock / Negative
            </p>
            <p className="font-heading text-xl font-semibold text-rose-700 tabular-nums dark:text-rose-400">
              {formatNumber(summary.outOfStockAlerts + summary.negativeStockAlerts)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Est. Replenishment Cost
            </p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatCurrency(summary.estimatedTotalReplenishmentCost, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="size-4 text-amber-600" aria-hidden="true" />
            Replenishment Watchlist
          </CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} alert(s)
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search SKU, product, warehouse, or supplier..."
            searchAriaLabel="Search low-stock alerts"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "alert-warehouse-filter",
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
                id: "alert-severity-filter",
                label: "Severity",
                value: currentFilters.severity,
                onChange: (value) =>
                  navigateWithUpdates({
                    severity: value === "ALL" ? null : value,
                  }),
                options: [
                  { value: "ALL", label: "All alert levels" },
                  { value: "LOW_STOCK", label: "Low stock" },
                  { value: "OUT_OF_STOCK", label: "Out of stock" },
                  { value: "NEGATIVE", label: "Negative balance" },
                ],
              },
            ]}
          />

          <DataTable
            columns={columns}
            data={items}
            getRowKey={(row) => row.alertKey}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Low-stock replenishment alerts table"
            emptyState={{
              icon: (
                <CheckCircle2 className="size-5 text-emerald-600" aria-hidden="true" />
              ),
              title: "All tracked stock levels are healthy",
              description:
                activeFilterCount > 0
                  ? "No low-stock alerts match your active filters."
                  : "Every tracked product is currently above its reorder and minimum stock thresholds.",
              action:
                activeFilterCount > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={resetAllFilters}
                  >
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
              itemLabel="alerts"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>

      {canAdjustInventory ? (
        <StockAdjustmentDialog
          open={adjustOpen}
          onOpenChange={setAdjustOpen}
          companyCurrency={companyCurrency}
          metadata={metadata}
          initialValues={adjustPreset}
        />
      ) : null}
    </div>
  );
}

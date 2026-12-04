"use client";

import * as React from "react";
import Link from "next/link";
import { History, Plus, SlidersHorizontal } from "lucide-react";
import { InventorySubnav } from "@/components/modules/inventory/inventory-subnav";
import { MovementTypeBadge } from "@/components/modules/inventory/movement-type-badge";
import { StockAdjustmentDialog } from "@/components/modules/inventory/stock-adjustment-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useListQueryNavigation } from "@/hooks/use-list-query-navigation";
import {
  formatCurrency,
  formatDateTimeUtc,
  formatNumber,
  formatQuantity,
} from "@/lib/format";
import type {
  InventoryMetadataDTO,
  StockMovementRowDTO,
  StockMovementSummaryDTO,
} from "@/services/inventory.service";
import type { PaginationMetaDTO } from "@/services/master-data.shared";

export interface StockMovementsViewProps {
  companyName: string;
  companyCurrency: string;
  items: StockMovementRowDTO[];
  pagination: PaginationMetaDTO;
  summary: StockMovementSummaryDTO;
  metadata: InventoryMetadataDTO;
  alertCount: number;
  currentFilters: {
    search: string;
    warehouseId: string;
    productId: string;
    movementType: string;
    dateFrom: string;
    dateTo: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canAdjustInventory: boolean;
}

export function StockMovementsView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  metadata,
  alertCount,
  currentFilters,
  canAdjustInventory,
}: StockMovementsViewProps) {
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
    defaultSortBy: "occurredAt",
    defaultSortDir: "desc",
  });

  const [adjustmentOpen, setAdjustmentOpen] = React.useState(false);

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) +
    (currentFilters.warehouseId !== "ALL" ? 1 : 0) +
    (currentFilters.productId !== "ALL" ? 1 : 0) +
    (currentFilters.movementType !== "ALL" ? 1 : 0) +
    (currentFilters.dateFrom ? 1 : 0) +
    (currentFilters.dateTo ? 1 : 0);

  const columns: DataTableColumn<StockMovementRowDTO>[] = [
    {
      key: "occurredAt",
      header: "Timestamp (UTC)",
      sortable: true,
      cell: (row) => (
        <span className="text-muted-foreground text-xs tabular-nums">
          {formatDateTimeUtc(row.occurredAt)}
        </span>
      ),
    },
    {
      key: "movementType",
      header: "Type & Ref",
      sortable: true,
      cell: (row) => (
        <div className="space-y-1">
          <MovementTypeBadge type={row.movementType} />
          <div className="text-muted-foreground font-mono text-[11px]">
            {row.referenceNumber}
          </div>
        </div>
      ),
    },
    {
      key: "product",
      header: "Product",
      cell: (row) => (
        <div className="space-y-0.5">
          <Link
            href={`/products/${row.productId}`}
            className="text-foreground hover:text-primary font-medium underline-offset-4 hover:underline"
          >
            {row.productName}
          </Link>
          <div className="text-muted-foreground font-mono text-[11px]">{row.sku}</div>
        </div>
      ),
    },
    {
      key: "warehouse",
      header: "Warehouse",
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-xs font-medium">{row.warehouseName}</div>
          <div className="text-muted-foreground font-mono text-[11px]">
            {row.warehouseCode}
          </div>
        </div>
      ),
    },
    {
      key: "quantityDelta",
      header: "Qty Change",
      align: "right",
      sortable: true,
      cell: (row) => {
        const isPositive = row.quantityDelta > 0;
        return (
          <div className="space-y-0.5 text-right tabular-nums">
            <div
              className={
                isPositive
                  ? "font-semibold text-emerald-700 dark:text-emerald-400"
                  : "font-semibold text-rose-700 dark:text-rose-400"
              }
            >
              {isPositive ? "+" : ""}
              {formatQuantity(row.quantityDelta, row.unitCode)}
            </div>
            <div className="text-muted-foreground text-[11px]">
              {formatQuantity(row.quantityBefore)} → {formatQuantity(row.quantityAfter)}
            </div>
          </div>
        );
      },
    },
    {
      key: "totalCost",
      header: "Value Impact",
      align: "right",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5 text-right tabular-nums">
          <div className="font-medium">
            {formatCurrency(row.totalCost, {
              currency: companyCurrency,
              decimals: 2,
            })}
          </div>
          <div className="text-muted-foreground text-[11px]">
            @{formatCurrency(row.unitCost, { currency: companyCurrency, decimals: 2 })}
          </div>
        </div>
      ),
    },
    {
      key: "reason",
      header: "Reason & User",
      cell: (row) => (
        <div className="max-w-64 space-y-0.5">
          <p className="text-foreground truncate text-xs font-medium" title={row.reason}>
            {row.reason}
          </p>
          <p className="text-muted-foreground truncate text-[11px]">
            {row.actorName || row.actorEmail || "System"}
          </p>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Inventory Ledger`}
        title="Stock Movement History"
        description="Immutable audit log of every opening balance, adjustment, and warehouse transfer across authorized locations."
        badge={<StatusBadge status="live_database" />}
        actions={
          canAdjustInventory ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => setAdjustmentOpen(true)}
                disabled={
                  metadata.warehouses.length === 0 || metadata.products.length === 0
                }
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                New Adjustment
              </Button>
            </div>
          ) : null
        }
      />

      <InventorySubnav alertCount={alertCount} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Matching Movements
            </p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatNumber(summary.totalMovements)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Inbound Units</p>
            <p className="font-heading text-xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              +{formatQuantity(summary.totalInboundUnits)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.inboundMovements} inbound entries
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Outbound Units</p>
            <p className="font-heading text-xl font-semibold text-rose-700 tabular-nums dark:text-rose-400">
              -{formatQuantity(summary.totalOutboundUnits)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.outboundMovements} outbound entries
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Net Change</p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatQuantity(summary.totalInboundUnits - summary.totalOutboundUnits)}
            </p>
            <p className="text-muted-foreground text-[11px]">Across filtered scope</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Audit Movement Ledger</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} entries
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search reference, SKU, product, reason, or user..."
            searchAriaLabel="Search stock movements"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "mov-warehouse-filter",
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
                id: "mov-type-filter",
                label: "Movement type",
                value: currentFilters.movementType,
                onChange: (value) =>
                  navigateWithUpdates({
                    movementType: value === "ALL" ? null : value,
                  }),
                options: [
                  { value: "ALL", label: "All movement types" },
                  { value: "OPENING_STOCK", label: "Opening Stock" },
                  { value: "ADJUSTMENT_IN", label: "Adjustment (+)" },
                  { value: "ADJUSTMENT_OUT", label: "Adjustment (-)" },
                  { value: "TRANSFER_IN", label: "Transfer In" },
                  { value: "TRANSFER_OUT", label: "Transfer Out" },
                ],
              },
              {
                id: "mov-product-filter",
                label: "Product",
                value: currentFilters.productId,
                onChange: (value) =>
                  navigateWithUpdates({
                    productId: value === "ALL" ? null : value,
                  }),
                options: [
                  { value: "ALL", label: "All products" },
                  ...metadata.products.map((p) => ({
                    value: p.id,
                    label: `${p.sku} — ${p.name}`,
                  })),
                ],
              },
            ]}
            endSlot={
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  aria-label="Date from"
                  value={currentFilters.dateFrom}
                  onChange={(e) =>
                    navigateWithUpdates({ dateFrom: e.target.value || null })
                  }
                  className="h-9 w-36 text-xs"
                />
                <Input
                  type="date"
                  aria-label="Date to"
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
            data={items}
            getRowKey={(row) => row.id}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Stock movement history table"
            emptyState={{
              icon: <History className="size-5" aria-hidden="true" />,
              title: "No stock movements found",
              description:
                activeFilterCount > 0
                  ? "Adjust your filters or date range to view matching ledger records."
                  : "Record opening stock or an adjustment to generate your first stock movement entry.",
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
                ) : canAdjustInventory ? (
                  <Button type="button" size="sm" onClick={() => setAdjustmentOpen(true)}>
                    <Plus className="size-3.5" aria-hidden="true" />
                    Record Opening Stock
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
              itemLabel="movements"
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
        />
      ) : null}
    </div>
  );
}

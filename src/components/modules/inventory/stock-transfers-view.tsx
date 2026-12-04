"use client";

import * as React from "react";
import { ArrowLeftRight, ArrowRight, Plus } from "lucide-react";
import { InventorySubnav } from "@/components/modules/inventory/inventory-subnav";
import { StockTransferDialog } from "@/components/modules/inventory/stock-transfer-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useListQueryNavigation } from "@/hooks/use-list-query-navigation";
import {
  formatCurrency,
  formatDateTimeUtc,
  formatNumber,
  formatQuantity,
} from "@/lib/format";
import type {
  InventoryMetadataDTO,
  StockTransferRowDTO,
} from "@/services/inventory.service";
import type { PaginationMetaDTO } from "@/services/master-data.shared";

export interface StockTransfersViewProps {
  companyName: string;
  companyCurrency: string;
  items: StockTransferRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalTransfers: number;
    totalUnitsTransferred: number;
    totalValueTransferred: number;
  };
  metadata: InventoryMetadataDTO;
  alertCount: number;
  currentFilters: {
    search: string;
    warehouseId: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canTransferInventory: boolean;
}

export function StockTransfersView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  metadata,
  alertCount,
  currentFilters,
  canTransferInventory,
}: StockTransfersViewProps) {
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
    defaultSortBy: "transferredAt",
    defaultSortDir: "desc",
  });

  const [transferOpen, setTransferOpen] = React.useState(false);

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) + (currentFilters.warehouseId !== "ALL" ? 1 : 0);

  const columns: DataTableColumn<StockTransferRowDTO>[] = [
    {
      key: "transferredAt",
      header: "Date (UTC)",
      sortable: true,
      cell: (row) => (
        <span className="text-muted-foreground text-xs tabular-nums">
          {formatDateTimeUtc(row.transferredAt)}
        </span>
      ),
    },
    {
      key: "referenceNumber",
      header: "Reference",
      sortable: true,
      cell: (row) => (
        <div className="space-y-1">
          <div className="font-mono text-xs font-medium">{row.referenceNumber}</div>
          <StatusBadge status={row.status === "COMPLETED" ? "completed" : "cancelled"} />
        </div>
      ),
    },
    {
      key: "route",
      header: "Warehouse Route",
      cell: (row) => (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <Badge variant="outline" className="font-mono">
            {row.sourceWarehouseCode}
          </Badge>
          <span className="text-muted-foreground">{row.sourceWarehouseName}</span>
          <ArrowRight className="text-muted-foreground size-3.5" aria-hidden="true" />
          <Badge variant="outline" className="font-mono">
            {row.destinationWarehouseCode}
          </Badge>
          <span className="text-foreground font-medium">
            {row.destinationWarehouseName}
          </span>
        </div>
      ),
    },
    {
      key: "items",
      header: "Transferred SKUs",
      cell: (row) => (
        <div className="space-y-0.5 text-xs">
          {row.items.slice(0, 3).map((item) => (
            <div key={item.id} className="flex items-center gap-1.5">
              <span className="font-mono text-[11px]">{item.sku}</span>
              <span className="text-muted-foreground tabular-nums">
                × {formatQuantity(item.quantity, item.unitCode)}
              </span>
            </div>
          ))}
          {row.items.length > 3 ? (
            <span className="text-muted-foreground text-[11px]">
              +{row.items.length - 3} more line(s)
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "totalValue",
      header: "Value",
      align: "right",
      cell: (row) => (
        <div className="space-y-0.5 text-right tabular-nums">
          <div className="font-medium">
            {formatCurrency(row.totalValue, {
              currency: companyCurrency,
              decimals: 2,
            })}
          </div>
          <div className="text-muted-foreground text-[11px]">
            {formatQuantity(row.totalQuantity)} units
          </div>
        </div>
      ),
    },
    {
      key: "reason",
      header: "Reason & User",
      cell: (row) => (
        <div className="max-w-56 space-y-0.5">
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
        eyebrow={`${companyName} · Inter-Branch Logistics`}
        title="Warehouse Stock Transfers"
        description="Atomic stock transfers between company warehouses with paired outbound/inbound ledger movements and preserved cost basis."
        badge={<StatusBadge status="live_database" />}
        actions={
          canTransferInventory ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setTransferOpen(true)}
              disabled={metadata.warehouses.length < 2 || metadata.products.length === 0}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              New Transfer
            </Button>
          ) : null
        }
      />

      <InventorySubnav alertCount={alertCount} />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Completed Transfers
            </p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatNumber(summary.totalTransfers)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Total Units Moved</p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatQuantity(summary.totalUnitsTransferred)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Total Value Transferred
            </p>
            <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
              {formatCurrency(summary.totalValueTransferred, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Transfer History</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} transfers
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search transfer ref, SKU, product, warehouse, or reason..."
            searchAriaLabel="Search stock transfers"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "trf-warehouse-filter",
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
          />

          <DataTable
            columns={columns}
            data={items}
            getRowKey={(row) => row.id}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Warehouse stock transfers table"
            emptyState={{
              icon: <ArrowLeftRight className="size-5" aria-hidden="true" />,
              title: "No stock transfers found",
              description:
                metadata.warehouses.length < 2
                  ? "Create a second active warehouse branch to transfer stock between locations."
                  : "Transfer inventory between warehouses to rebalance stock levels.",
              action:
                canTransferInventory && metadata.warehouses.length >= 2 ? (
                  <Button type="button" size="sm" onClick={() => setTransferOpen(true)}>
                    New Transfer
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
              itemLabel="transfers"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>

      {canTransferInventory ? (
        <StockTransferDialog
          open={transferOpen}
          onOpenChange={setTransferOpen}
          metadata={metadata}
        />
      ) : null}
    </div>
  );
}

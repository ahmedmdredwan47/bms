"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Boxes, Edit3, Eye, MoreHorizontal } from "lucide-react";
import { ArchiveConfirmDialog } from "@/components/shared/archive-confirm-dialog";
import type { DataTableColumn } from "@/components/shared/data-table";
import { EntityListShell } from "@/components/shared/entity-list-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useListQueryNavigation } from "@/hooks/use-list-query-navigation";
import { formatCurrency, formatNumber } from "@/lib/format";
import type { PaginationMetaDTO } from "@/services/master-data.shared";
import type {
  ProductCategoryDTO,
  ProductListItemDTO,
  ProductSummaryCounts,
} from "@/services/product.service";

export interface ProductListViewProps {
  companyName: string;
  companyCurrency: string;
  items: ProductListItemDTO[];
  categories: ProductCategoryDTO[];
  pagination: PaginationMetaDTO;
  summary: ProductSummaryCounts;
  currentFilters: {
    search: string;
    status: string;
    categoryId: string;
    trackInventory: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canWrite: boolean;
  canArchive: boolean;
}

export function ProductListView({
  companyName,
  companyCurrency,
  items,
  categories,
  pagination,
  summary,
  currentFilters,
  canWrite,
  canArchive,
}: ProductListViewProps) {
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
    defaultSortBy: "createdAt",
    defaultSortDir: "desc",
    defaultStatus: "non_archived",
  });

  const [archiveTarget, setArchiveTarget] = React.useState<ProductListItemDTO | null>(
    null
  );

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) +
    (currentFilters.status !== "non_archived" ? 1 : 0) +
    (currentFilters.categoryId !== "ALL" ? 1 : 0) +
    (currentFilters.trackInventory !== "ALL" ? 1 : 0);

  async function handleArchiveConfirm() {
    if (!archiveTarget) return;
    const isArchived = archiveTarget.status === "ARCHIVED";
    const response = await fetch(`/api/products/${archiveTarget.id}/archive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: !isArchived }),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || "Unable to update product archive status.");
    }
    router.refresh();
  }

  const columns: DataTableColumn<ProductListItemDTO>[] = [
    {
      key: "sku",
      header: "SKU / Barcode",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.sku}</div>
          <div className="text-muted-foreground font-mono text-[11px]">
            {row.barcode || "No barcode"}
          </div>
        </div>
      ),
    },
    {
      key: "name",
      header: "Product",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-foreground font-medium">{row.name}</div>
          <div className="text-muted-foreground text-xs">
            {row.categoryName || "Uncategorized"}
            {row.unitCode ? ` · ${row.unitCode}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "purchasePrice",
      header: "Purchase Price",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="text-muted-foreground tabular-nums">
          {formatCurrency(row.purchasePrice, { currency: companyCurrency, decimals: 2 })}
        </span>
      ),
    },
    {
      key: "sellingPrice",
      header: "Selling Price",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.sellingPrice, { currency: companyCurrency, decimals: 2 })}
        </span>
      ),
    },
    {
      key: "taxRate",
      header: "Tax Rate",
      align: "right",
      sortable: true,
      cell: (row) => <span className="tabular-nums">{row.taxRate.toFixed(2)}%</span>,
    },
    {
      key: "tracking",
      header: "Stock Tracking",
      cell: (row) =>
        row.trackInventory ? (
          <div className="space-y-0.5 text-xs">
            <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">
              Tracked
            </Badge>
            <div className="text-muted-foreground tabular-nums">
              Reorder at {formatNumber(row.reorderPoint)}
            </div>
          </div>
        ) : (
          <Badge
            variant="outline"
            className="text-muted-foreground h-5 px-1.5 text-[11px]"
          >
            Non-stock
          </Badge>
        ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      cell: (row) => (
        <StatusBadge
          status={row.status.toLowerCase() as "active" | "inactive" | "archived"}
        />
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div
          className="flex justify-end"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Actions for ${row.name}`}
                />
              }
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={() => router.push(`/products/${row.id}`)}>
                <Eye className="size-3.5" aria-hidden="true" />
                View details
              </DropdownMenuItem>
              {canWrite && row.status !== "ARCHIVED" ? (
                <DropdownMenuItem onClick={() => router.push(`/products/${row.id}/edit`)}>
                  <Edit3 className="size-3.5" aria-hidden="true" />
                  Edit product
                </DropdownMenuItem>
              ) : null}
              {canArchive ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant={row.status === "ARCHIVED" ? "default" : "destructive"}
                    onClick={() => setArchiveTarget(row)}
                  >
                    {row.status === "ARCHIVED" ? (
                      <>
                        <ArchiveRestore className="size-3.5" aria-hidden="true" />
                        Restore
                      </>
                    ) : (
                      <>
                        <Archive className="size-3.5" aria-hidden="true" />
                        Archive
                      </>
                    )}
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  return (
    <>
      <EntityListShell
        eyebrow={`${companyName} · Products`}
        title="Products"
        description="Manage product SKUs, barcodes, categories, units, pricing, tax rates, and stock tracking rules."
        createHref="/products/new"
        createLabel="New product"
        canCreate={canWrite}
        summaryStats={[
          { label: "Total Products", value: formatNumber(summary.total) },
          { label: "Active", value: formatNumber(summary.active) },
          { label: "Stock Tracked", value: formatNumber(summary.trackedCount) },
          { label: "Archived", value: formatNumber(summary.archived) },
        ]}
        cardTitle="Product Catalog"
        itemLabel="products"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search SKU, barcode, product name, or category..."
        searchAriaLabel="Search products"
        filters={[
          {
            id: "product-status-filter",
            label: "Status",
            value: currentFilters.status,
            onChange: (value) =>
              navigateWithUpdates({
                status: value === "non_archived" ? null : value,
              }),
            options: [
              { value: "non_archived", label: "Current (Not Archived)" },
              { value: "ACTIVE", label: "Active only" },
              { value: "INACTIVE", label: "Inactive only" },
              { value: "ARCHIVED", label: "Archived" },
              { value: "ALL", label: "All statuses" },
            ],
          },
          {
            id: "product-category-filter",
            label: "Category",
            value: currentFilters.categoryId,
            onChange: (value) =>
              navigateWithUpdates({
                categoryId: value === "ALL" ? null : value,
              }),
            options: [
              { value: "ALL", label: "All categories" },
              ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
            ],
          },
          {
            id: "product-tracking-filter",
            label: "Stock tracking",
            value: currentFilters.trackInventory,
            onChange: (value) =>
              navigateWithUpdates({
                trackInventory: value === "ALL" ? null : value,
              }),
            options: [
              { value: "ALL", label: "All tracking modes" },
              { value: "true", label: "Inventory tracked" },
              { value: "false", label: "Non-stock / service" },
            ],
          },
        ]}
        activeFilterCount={activeFilterCount}
        onResetFilters={resetAllFilters}
        columns={columns}
        rows={items}
        getRowKey={(row) => row.id}
        onRowClick={(row) => router.push(`/products/${row.id}`)}
        sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
        onSortChange={handleSortChange}
        pagination={pagination}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
        isLoading={isPending}
        caption="Products catalog table"
        emptyState={
          summary.total === 0
            ? {
                icon: <Boxes className="size-5" aria-hidden="true" />,
                title: "No products in catalog",
                description:
                  "Create your first product SKU with pricing, tax rate, and stock tracking settings.",
                action: canWrite ? (
                  <Link href="/products/new" className={buttonVariants({ size: "sm" })}>
                    Create first product
                  </Link>
                ) : undefined,
              }
            : {
                title: "No matching products",
                description:
                  "Adjust your search term, category, or tracking filter to view matching SKUs.",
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

      <ArchiveConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => {
          if (!open) setArchiveTarget(null);
        }}
        entityLabel="Product"
        recordName={archiveTarget ? `${archiveTarget.sku} — ${archiveTarget.name}` : ""}
        isCurrentlyArchived={archiveTarget?.status === "ARCHIVED"}
        onConfirm={handleArchiveConfirm}
      />
    </>
  );
}

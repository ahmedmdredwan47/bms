"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Edit3, Eye, MoreHorizontal, Truck } from "lucide-react";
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
import { formatNumber } from "@/lib/format";
import type { PaginationMetaDTO } from "@/services/master-data.shared";
import type {
  SupplierListItemDTO,
  SupplierSummaryCounts,
} from "@/services/supplier.service";

export interface SupplierListViewProps {
  companyName: string;
  items: SupplierListItemDTO[];
  pagination: PaginationMetaDTO;
  summary: SupplierSummaryCounts;
  currentFilters: {
    search: string;
    status: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canWrite: boolean;
  canArchive: boolean;
}

export function SupplierListView({
  companyName,
  items,
  pagination,
  summary,
  currentFilters,
  canWrite,
  canArchive,
}: SupplierListViewProps) {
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

  const [archiveTarget, setArchiveTarget] = React.useState<SupplierListItemDTO | null>(
    null
  );

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) + (currentFilters.status !== "non_archived" ? 1 : 0);

  async function handleArchiveConfirm() {
    if (!archiveTarget) return;
    const isArchived = archiveTarget.status === "ARCHIVED";
    const response = await fetch(`/api/suppliers/${archiveTarget.id}/archive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: !isArchived }),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || "Unable to update supplier archive status.");
    }
    router.refresh();
  }

  const columns: DataTableColumn<SupplierListItemDTO>[] = [
    {
      key: "name",
      header: "Supplier",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-foreground font-medium">{row.name}</div>
          <div className="text-muted-foreground text-xs">
            {row.contactName || row.email || "No account representative"}
          </div>
        </div>
      ),
    },
    {
      key: "code",
      header: "Code",
      sortable: true,
      cell: (row) =>
        row.code ? (
          <span className="font-mono text-xs">{row.code}</span>
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        ),
    },
    {
      key: "contact",
      header: "Contact",
      cell: (row) => (
        <div className="space-y-0.5 text-xs">
          <div className="text-foreground">{row.email || "—"}</div>
          <div className="text-muted-foreground">{row.phone || "No phone"}</div>
        </div>
      ),
    },
    {
      key: "leadTimeDays",
      header: "Terms & Lead Time",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5 text-xs">
          <div className="text-foreground">{row.paymentTerms || "Standard terms"}</div>
          <div className="text-muted-foreground">
            {row.leadTimeDays !== null ? `${row.leadTimeDays} days lead time` : "—"}
          </div>
        </div>
      ),
    },
    {
      key: "location",
      header: "Primary Location",
      cell: (row) => (
        <div className="space-y-0.5 text-xs">
          <div className="text-foreground">
            {row.primaryCity
              ? [row.primaryCity, row.primaryCountry].filter(Boolean).join(", ")
              : "No address"}
          </div>
          <div className="text-muted-foreground">
            {row.addressCount} {row.addressCount === 1 ? "address" : "addresses"}
          </div>
        </div>
      ),
    },
    {
      key: "purchases",
      header: "Purchases",
      align: "right",
      cell: (row) => (
        <Badge variant="outline" className="font-normal tabular-nums">
          {formatNumber(row.purchaseCount)} POs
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
              <DropdownMenuItem onClick={() => router.push(`/suppliers/${row.id}`)}>
                <Eye className="size-3.5" aria-hidden="true" />
                View details
              </DropdownMenuItem>
              {canWrite && row.status !== "ARCHIVED" ? (
                <DropdownMenuItem
                  onClick={() => router.push(`/suppliers/${row.id}/edit`)}
                >
                  <Edit3 className="size-3.5" aria-hidden="true" />
                  Edit supplier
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
        eyebrow={`${companyName} · Suppliers`}
        title="Suppliers"
        description="Manage vendor contacts, payment terms, addresses, supplied SKUs, and purchase history."
        createHref="/suppliers/new"
        createLabel="New supplier"
        canCreate={canWrite}
        summaryStats={[
          { label: "Total Suppliers", value: formatNumber(summary.total) },
          { label: "Active", value: formatNumber(summary.active) },
          { label: "Inactive", value: formatNumber(summary.inactive) },
          { label: "Archived", value: formatNumber(summary.archived) },
        ]}
        cardTitle="Supplier Directory"
        itemLabel="suppliers"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search supplier name, code, contact, email, or phone..."
        searchAriaLabel="Search suppliers"
        filters={[
          {
            id: "supplier-status-filter",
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
        ]}
        activeFilterCount={activeFilterCount}
        onResetFilters={resetAllFilters}
        columns={columns}
        rows={items}
        getRowKey={(row) => row.id}
        onRowClick={(row) => router.push(`/suppliers/${row.id}`)}
        sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
        onSortChange={handleSortChange}
        pagination={pagination}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
        isLoading={isPending}
        caption="Suppliers directory table"
        emptyState={
          summary.total === 0
            ? {
                icon: <Truck className="size-5" aria-hidden="true" />,
                title: "No suppliers yet",
                description:
                  "Add your first supplier to track vendor contacts, addresses, and procurement history.",
                action: canWrite ? (
                  <Link href="/suppliers/new" className={buttonVariants({ size: "sm" })}>
                    Create first supplier
                  </Link>
                ) : undefined,
              }
            : {
                title: "No matching suppliers",
                description:
                  "Adjust your search query or status filter to see matching vendors.",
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
        entityLabel="Supplier"
        recordName={archiveTarget?.name ?? ""}
        isCurrentlyArchived={archiveTarget?.status === "ARCHIVED"}
        onConfirm={handleArchiveConfirm}
      />
    </>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Edit3, Eye, MoreHorizontal, Users } from "lucide-react";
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
import type {
  CustomerListItemDTO,
  CustomerSummaryCounts,
} from "@/services/customer.service";
import type { PaginationMetaDTO } from "@/services/master-data.shared";

export interface CustomerListViewProps {
  companyName: string;
  items: CustomerListItemDTO[];
  pagination: PaginationMetaDTO;
  summary: CustomerSummaryCounts;
  currentFilters: {
    search: string;
    status: string;
    type: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canWrite: boolean;
  canArchive: boolean;
}

export function CustomerListView({
  companyName,
  items,
  pagination,
  summary,
  currentFilters,
  canWrite,
  canArchive,
}: CustomerListViewProps) {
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

  const [archiveTarget, setArchiveTarget] = React.useState<CustomerListItemDTO | null>(
    null
  );

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) +
    (currentFilters.status !== "non_archived" ? 1 : 0) +
    (currentFilters.type !== "ALL" ? 1 : 0);

  async function handleArchiveConfirm() {
    if (!archiveTarget) return;
    const isArchived = archiveTarget.status === "ARCHIVED";
    const response = await fetch(`/api/customers/${archiveTarget.id}/archive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: !isArchived }),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || "Unable to update customer archive status.");
    }
    router.refresh();
  }

  const columns: DataTableColumn<CustomerListItemDTO>[] = [
    {
      key: "name",
      header: "Customer",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-foreground font-medium">{row.name}</div>
          <div className="text-muted-foreground text-xs">
            {row.contactName || row.email || "No primary contact"}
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
      key: "type",
      header: "Type",
      sortable: true,
      cell: (row) => (
        <StatusBadge status={row.type === "BUSINESS" ? "business" : "individual"} />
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
      key: "transactions",
      header: "History",
      align: "right",
      cell: (row) => (
        <Badge variant="outline" className="font-normal tabular-nums">
          {formatNumber(row.transactionCount)} txns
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
              <DropdownMenuItem onClick={() => router.push(`/customers/${row.id}`)}>
                <Eye className="size-3.5" aria-hidden="true" />
                View details
              </DropdownMenuItem>
              {canWrite && row.status !== "ARCHIVED" ? (
                <DropdownMenuItem
                  onClick={() => router.push(`/customers/${row.id}/edit`)}
                >
                  <Edit3 className="size-3.5" aria-hidden="true" />
                  Edit customer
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
        eyebrow={`${companyName} · Customers`}
        title="Customers"
        description="Manage customer accounts, contact details, addresses, internal notes, and ledger history."
        createHref="/customers/new"
        createLabel="New customer"
        canCreate={canWrite}
        summaryStats={[
          { label: "Total Customers", value: formatNumber(summary.total) },
          { label: "Active", value: formatNumber(summary.active) },
          { label: "Inactive", value: formatNumber(summary.inactive) },
          { label: "Archived", value: formatNumber(summary.archived) },
        ]}
        cardTitle="Customer Directory"
        itemLabel="customers"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search name, code, contact, email, or phone..."
        searchAriaLabel="Search customers"
        filters={[
          {
            id: "customer-status-filter",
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
            id: "customer-type-filter",
            label: "Customer type",
            value: currentFilters.type,
            onChange: (value) =>
              navigateWithUpdates({
                type: value === "ALL" ? null : value,
              }),
            options: [
              { value: "ALL", label: "All types" },
              { value: "BUSINESS", label: "Business" },
              { value: "INDIVIDUAL", label: "Individual" },
            ],
          },
        ]}
        activeFilterCount={activeFilterCount}
        onResetFilters={resetAllFilters}
        columns={columns}
        rows={items}
        getRowKey={(row) => row.id}
        onRowClick={(row) => router.push(`/customers/${row.id}`)}
        sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
        onSortChange={handleSortChange}
        pagination={pagination}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
        isLoading={isPending}
        caption="Customers directory table"
        emptyState={
          summary.total === 0
            ? {
                icon: <Users className="size-5" aria-hidden="true" />,
                title: "No customers yet",
                description:
                  "Create your first customer record to store contacts, addresses, and account notes.",
                action: canWrite ? (
                  <Link href="/customers/new" className={buttonVariants({ size: "sm" })}>
                    Create first customer
                  </Link>
                ) : undefined,
              }
            : {
                title: "No matching customers",
                description:
                  "Adjust your search term, status filter, or type filter to see matching accounts.",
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
        entityLabel="Customer"
        recordName={archiveTarget?.name ?? ""}
        isCurrentlyArchived={archiveTarget?.status === "ARCHIVED"}
        onConfirm={handleArchiveConfirm}
      />
    </>
  );
}

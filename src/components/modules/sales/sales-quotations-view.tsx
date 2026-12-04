"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Plus } from "lucide-react";
import { SalesSubnav } from "@/components/modules/commercial/commercial-subnav";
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
import type { SalesQuotationRowDTO } from "@/services/sales.service";

export interface SalesQuotationsViewProps {
  companyName: string;
  companyCurrency: string;
  items: SalesQuotationRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    total: number;
    draft: number;
    sent: number;
    accepted: number;
    converted: number;
    totalQuotedValue: number;
  };
  currentFilters: {
    search: string;
    status: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
  canWrite: boolean;
}

export function SalesQuotationsView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  currentFilters,
  canWrite,
}: SalesQuotationsViewProps) {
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
    defaultSortBy: "quoteDate",
    defaultSortDir: "desc",
  });

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) + (currentFilters.status !== "ALL" ? 1 : 0);

  const columns: DataTableColumn<SalesQuotationRowDTO>[] = [
    {
      key: "quotationNumber",
      header: "Quotation #",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.quotationNumber}</div>
          <div className="text-muted-foreground text-xs">
            {formatShortDate(row.quoteDate)}
          </div>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="text-foreground font-medium">{row.customerName}</div>
          <div className="text-muted-foreground text-xs">{row.branchName}</div>
        </div>
      ),
    },
    {
      key: "validUntil",
      header: "Valid Until",
      cell: (row) => (
        <span className="text-muted-foreground text-xs tabular-nums">
          {row.validUntil ? formatShortDate(row.validUntil) : "—"}
        </span>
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
        eyebrow={`${companyName} · Sales`}
        title="Sales Quotations"
        description="Draft customer proposals with discounts and taxes, then convert accepted quotes into sales orders."
        badge={<StatusBadge status="live_database" />}
        actions={
          canWrite ? (
            <Link href="/sales/quotations/new" className={buttonVariants({ size: "sm" })}>
              <Plus className="size-3.5" aria-hidden="true" />
              New quotation
            </Link>
          ) : null
        }
      />

      <SalesSubnav />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Active Quotes</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.total)}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {summary.draft} draft · {summary.sent} sent
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Accepted</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.accepted)}
            </p>
            <p className="text-muted-foreground text-[11px]">Ready to convert</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Converted</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.converted)}
            </p>
            <p className="text-muted-foreground text-[11px]">Linked to sales orders</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Quoted Value</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatCurrency(summary.totalQuotedValue, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
            <p className="text-muted-foreground text-[11px]">
              Excludes declined/cancelled
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Quotation Directory</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} quotes
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search quotation # or customer..."
            searchAriaLabel="Search quotations"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "quote-status-filter",
                label: "Status",
                value: currentFilters.status,
                onChange: (val) =>
                  navigateWithUpdates({ status: val === "ALL" ? null : val }),
                options: [
                  { value: "ALL", label: "All statuses" },
                  { value: "DRAFT", label: "Draft" },
                  { value: "SENT", label: "Sent" },
                  { value: "ACCEPTED", label: "Accepted" },
                  { value: "CONVERTED", label: "Converted" },
                  { value: "DECLINED", label: "Declined" },
                  { value: "EXPIRED", label: "Expired" },
                  { value: "CANCELLED", label: "Cancelled" },
                ],
              },
            ]}
          />

          <DataTable
            columns={columns}
            data={items}
            getRowKey={(row) => row.id}
            onRowClick={(row) => router.push(`/sales/quotations/${row.id}`)}
            sort={{ key: currentFilters.sortBy, direction: currentFilters.sortDir }}
            onSortChange={handleSortChange}
            isLoading={isPending}
            caption="Sales quotations table"
            emptyState={{
              icon: <FileText className="size-5" aria-hidden="true" />,
              title: "No quotations found",
              description:
                activeFilterCount > 0
                  ? "Try clearing your search or status filter."
                  : "Create a sales quotation to send pricing proposals to customers.",
              action:
                activeFilterCount > 0 ? (
                  <Button variant="outline" size="sm" onClick={resetAllFilters}>
                    Reset filters
                  </Button>
                ) : canWrite ? (
                  <Link
                    href="/sales/quotations/new"
                    className={buttonVariants({ size: "sm" })}
                  >
                    Create quotation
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
              itemLabel="quotations"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

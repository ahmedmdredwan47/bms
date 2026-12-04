"use client";

import * as React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar, type FilterSelectConfig } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { PaginationMetaDTO } from "@/services/master-data.shared";

export interface SummaryStatCard {
  label: string;
  value: string | number;
  hint?: string;
}

export interface EntityListShellProps<T> {
  eyebrow: string;
  title: string;
  description: string;
  createHref?: string;
  createLabel?: string;
  canCreate?: boolean;
  summaryStats?: SummaryStatCard[];
  cardTitle: string;
  itemLabel: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  searchAriaLabel: string;
  filters: FilterSelectConfig[];
  activeFilterCount: number;
  onResetFilters: () => void;
  sortOptions?: Array<{ value: string; label: string }>;
  currentSortValue?: string;
  onSortSelectChange?: (value: string) => void;
  columns: DataTableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  sort: { key: string; direction: "asc" | "desc" } | null;
  onSortChange: (nextSort: { key: string; direction: "asc" | "desc" } | null) => void;
  pagination: PaginationMetaDTO;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextPageSize: number) => void;
  isLoading?: boolean;
  error?: string | null;
  emptyState: {
    title: string;
    description: string;
    action?: React.ReactNode;
    icon?: React.ReactNode;
  };
  caption: string;
}

export function EntityListShell<T>({
  eyebrow,
  title,
  description,
  createHref,
  createLabel,
  canCreate = false,
  summaryStats,
  cardTitle,
  itemLabel,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  filters,
  activeFilterCount,
  onResetFilters,
  columns,
  rows,
  getRowKey,
  onRowClick,
  sort,
  onSortChange,
  pagination,
  onPageChange,
  onPageSizeChange,
  isLoading = false,
  error = null,
  emptyState,
  caption,
}: EntityListShellProps<T>) {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        badge={<StatusBadge status="live_database" />}
        actions={
          canCreate && createHref && createLabel ? (
            <Link href={createHref} className={buttonVariants({ size: "sm" })}>
              <Plus className="size-3.5" aria-hidden="true" />
              {createLabel}
            </Link>
          ) : null
        }
      />

      {summaryStats && summaryStats.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {summaryStats.map((stat) => (
            <Card key={stat.label} className="py-4">
              <CardContent className="space-y-1 px-4 py-0">
                <p className="text-muted-foreground text-xs font-medium">{stat.label}</p>
                <p className="font-heading text-foreground text-xl font-semibold tabular-nums">
                  {stat.value}
                </p>
                {stat.hint ? (
                  <p className="text-muted-foreground text-[11px]">{stat.hint}</p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">{cardTitle}</CardTitle>
          <span
            className={cn(
              "text-muted-foreground text-xs tabular-nums",
              isLoading && "opacity-60"
            )}
          >
            {pagination.total} total {itemLabel}
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchValue}
            onSearchChange={onSearchChange}
            searchPlaceholder={searchPlaceholder}
            searchAriaLabel={searchAriaLabel}
            filters={filters}
            activeFilterCount={activeFilterCount}
            onReset={onResetFilters}
          />

          <DataTable
            columns={columns}
            data={rows}
            getRowKey={getRowKey}
            onRowClick={onRowClick}
            sort={sort}
            onSortChange={onSortChange}
            isLoading={isLoading}
            error={error}
            emptyState={emptyState}
            caption={caption}
          />

          {pagination.total > 0 ? (
            <PaginationBar
              page={pagination.page}
              pageSize={pagination.pageSize}
              total={pagination.total}
              totalPages={pagination.totalPages}
              onPageChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
              itemLabel={itemLabel}
              disabled={isLoading}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

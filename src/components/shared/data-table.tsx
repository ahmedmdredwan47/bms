"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/shared/state-views";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  headerClassName?: string;
  cellClassName?: string;
  cell: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: readonly T[];
  getRowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyState?: {
    title: string;
    description: string;
    action?: React.ReactNode;
    icon?: React.ReactNode;
  };
  caption?: string;
  initialSort?: {
    key: string;
    direction: "asc" | "desc";
  };
  sort?: {
    key: string;
    direction: "asc" | "desc";
  } | null;
  onSortChange?: (nextSort: { key: string; direction: "asc" | "desc" } | null) => void;
  className?: string;
}

export function DataTable<T>({
  columns,
  data,
  getRowKey,
  onRowClick,
  isLoading = false,
  error = null,
  onRetry,
  emptyState,
  caption,
  initialSort,
  sort,
  onSortChange,
  className,
}: DataTableProps<T>) {
  const [internalSortState, setInternalSortState] = React.useState<{
    key: string;
    direction: "asc" | "desc";
  } | null>(initialSort ?? null);

  const isControlledSort = typeof onSortChange === "function";
  const sortState = isControlledSort ? (sort ?? null) : internalSortState;

  const sortedData = React.useMemo(() => {
    if (isControlledSort || !sortState) {
      return data;
    }

    const activeColumn = columns.find((column) => column.key === sortState.key);
    if (!activeColumn?.sortValue) {
      return data;
    }

    const getVal = activeColumn.sortValue;
    return [...data].sort((a, b) => {
      const first = getVal(a);
      const second = getVal(b);
      let comparison = 0;

      if (typeof first === "number" && typeof second === "number") {
        comparison = first - second;
      } else {
        comparison = String(first).localeCompare(String(second));
      }

      return sortState.direction === "asc" ? comparison : -comparison;
    });
  }, [columns, data, isControlledSort, sortState]);

  function toggleSort(columnKey: string) {
    const computeNext = (
      prev: { key: string; direction: "asc" | "desc" } | null
    ): { key: string; direction: "asc" | "desc" } | null => {
      if (!prev || prev.key !== columnKey) {
        return { key: columnKey, direction: "desc" };
      }
      if (prev.direction === "desc") {
        return { key: columnKey, direction: "asc" };
      }
      return null;
    };

    if (onSortChange) {
      onSortChange(computeNext(sortState));
      return;
    }
    setInternalSortState(computeNext);
  }

  if (isLoading) {
    return <TableSkeleton rows={5} />;
  }

  if (error) {
    return <ErrorState description={error} onRetry={onRetry} />;
  }

  if (sortedData.length === 0) {
    return (
      <EmptyState
        icon={emptyState?.icon}
        title={emptyState?.title ?? "No records found"}
        description={
          emptyState?.description ??
          "Try adjusting your search or filters to view matching entries."
        }
        action={emptyState?.action}
      />
    );
  }

  return (
    <div className={cn("bg-card overflow-hidden rounded-lg border", className)}>
      <Table>
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <TableHeader className="bg-muted/40">
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => {
              const isSorted = sortState?.key === column.key;
              const sortDirection = isSorted ? sortState.direction : undefined;
              const isRight = column.align === "right";

              return (
                <TableHead
                  key={column.key}
                  aria-sort={
                    isSorted
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                  className={cn(
                    "text-muted-foreground h-10 px-3 text-xs font-medium",
                    isRight && "text-right",
                    column.headerClassName
                  )}
                >
                  {column.sortable && (column.sortValue || isControlledSort) ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(column.key)}
                      className={cn(
                        "hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-1 rounded-sm py-1 outline-none focus-visible:ring-2",
                        isRight && "ml-auto flex-row-reverse"
                      )}
                    >
                      <span>{column.header}</span>
                      {isSorted ? (
                        sortDirection === "asc" ? (
                          <ArrowUp className="size-3.5" aria-hidden="true" />
                        ) : (
                          <ArrowDown className="size-3.5" aria-hidden="true" />
                        )
                      ) : (
                        <ArrowUpDown
                          className="text-muted-foreground/60 size-3.5"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sortedData.map((row) => {
            const rowKey = getRowKey(row);
            return (
              <TableRow
                key={rowKey}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
                className={cn(
                  onRowClick &&
                    "focus-visible:bg-muted/60 cursor-pointer focus-visible:outline-none"
                )}
              >
                {columns.map((column) => (
                  <TableCell
                    key={column.key}
                    className={cn(
                      "px-3 py-2.5 text-sm",
                      column.align === "right" && "text-right tabular-nums",
                      column.cellClassName
                    )}
                  >
                    {column.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

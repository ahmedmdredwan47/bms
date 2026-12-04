"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextPageSize: number) => void;
  pageSizeOptions?: readonly number[];
  itemLabel?: string;
  disabled?: boolean;
  className?: string;
}

export function PaginationBar({
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50],
  itemLabel = "records",
  disabled = false,
  className,
}: PaginationBarProps) {
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  const pageSizeItems = React.useMemo(
    () =>
      Object.fromEntries(pageSizeOptions.map((size) => [String(size), `${size} / page`])),
    [pageSizeOptions]
  );

  const visiblePages = React.useMemo(() => {
    const pages: number[] = [];
    const maxButtons = 5;
    let first = Math.max(1, page - 2);
    const last = Math.min(totalPages, first + maxButtons - 1);
    if (last - first + 1 < maxButtons) {
      first = Math.max(1, last - maxButtons + 1);
    }
    for (let current = first; current <= last; current += 1) {
      pages.push(current);
    }
    return pages;
  }, [page, totalPages]);

  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-t pt-4 text-xs sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-muted-foreground tabular-nums">
          {total === 0
            ? `No ${itemLabel} found`
            : `Showing ${start}–${end} of ${total} ${itemLabel}`}
        </span>
        {onPageSizeChange ? (
          <Select
            value={String(pageSize)}
            items={pageSizeItems}
            onValueChange={(next) => {
              if (typeof next === "string") {
                const parsed = Number(next);
                if (Number.isInteger(parsed) && parsed > 0) {
                  onPageSizeChange(parsed);
                }
              }
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="Rows per page"
              disabled={disabled}
              className="w-28"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start">
              {pageSizeOptions.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size} / page
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>

      <nav
        aria-label="Pagination"
        className="flex flex-wrap items-center gap-1 self-end sm:self-auto"
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Previous</span>
        </Button>

        {visiblePages.map((pageNumber) => (
          <Button
            key={pageNumber}
            type="button"
            variant={pageNumber === page ? "default" : "ghost"}
            size="sm"
            disabled={disabled}
            aria-label={`Page ${pageNumber}`}
            aria-current={pageNumber === page ? "page" : undefined}
            onClick={() => onPageChange(pageNumber)}
            className="min-w-7 px-2 tabular-nums"
          >
            {pageNumber}
          </Button>
        ))}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Button>
      </nav>
    </div>
  );
}

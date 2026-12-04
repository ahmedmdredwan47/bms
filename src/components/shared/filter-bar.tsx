"use client";

import * as React from "react";
import { RotateCcw, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface FilterSelectOption {
  value: string;
  label: string;
}

export interface FilterSelectConfig {
  id: string;
  label: string;
  value: string;
  options: FilterSelectOption[];
  onChange: (value: string) => void;
  className?: string;
}

export interface FilterBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  filters?: FilterSelectConfig[];
  onReset?: () => void;
  activeFilterCount?: number;
  endSlot?: React.ReactNode;
  className?: string;
}

export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search records...",
  searchAriaLabel = "Search records",
  filters = [],
  onReset,
  activeFilterCount = 0,
  endSlot,
  className,
}: FilterBarProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
          />
          <Input
            type="search"
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchAriaLabel}
            className="pr-8 pl-8"
          />
          {searchValue ? (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 outline-none focus-visible:ring-2"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        {filters.map((filter) => {
          const itemsRecord = Object.fromEntries(
            filter.options.map((option) => [option.value, option.label])
          );
          return (
            <Select
              key={filter.id}
              value={filter.value}
              items={itemsRecord}
              onValueChange={(nextValue) => {
                if (typeof nextValue === "string") {
                  filter.onChange(nextValue);
                }
              }}
            >
              <SelectTrigger
                aria-label={filter.label}
                className={cn("min-w-34", filter.className)}
              >
                <SelectValue placeholder={filter.label} />
              </SelectTrigger>
              <SelectContent align="start">
                {filter.options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        })}

        {onReset && activeFilterCount > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReset}
            className="text-muted-foreground hover:text-foreground gap-1.5"
          >
            <RotateCcw className="size-3.5" />
            <span>Reset</span>
            <Badge variant="secondary" className="h-4 px-1.5 text-[11px]">
              {activeFilterCount}
            </Badge>
          </Button>
        ) : null}
      </div>

      {endSlot ? <div className="flex shrink-0 items-center gap-2">{endSlot}</div> : null}
    </div>
  );
}

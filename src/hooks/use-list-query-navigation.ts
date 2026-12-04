"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export interface UseListQueryNavigationOptions {
  defaultSortBy: string;
  defaultSortDir?: "asc" | "desc";
  defaultStatus?: string;
  defaultPageSize?: number;
}

export function useListQueryNavigation(options: UseListQueryNavigationOptions) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = React.useTransition();

  const currentSearch = searchParams.get("search") ?? "";
  const [searchDraftState, setSearchDraftState] = React.useState<{
    urlValue: string;
    draft: string;
  }>({
    urlValue: currentSearch,
    draft: currentSearch,
  });

  const searchInput =
    searchDraftState.urlValue === currentSearch ? searchDraftState.draft : currentSearch;

  const setSearchInput = React.useCallback(
    (nextDraft: string) => {
      setSearchDraftState({ urlValue: currentSearch, draft: nextDraft });
    },
    [currentSearch]
  );

  const navigateWithUpdates = React.useCallback(
    (updates: Record<string, string | null | undefined>, resetPage = true) => {
      const params = new URLSearchParams(searchParams.toString());

      for (const [key, value] of Object.entries(updates)) {
        if (value === undefined || value === null || value === "") {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      }

      if (resetPage && !("page" in updates)) {
        params.delete("page");
      }

      const qs = params.toString();
      const target = qs ? `${pathname}?${qs}` : pathname;
      startTransition(() => {
        router.push(target);
      });
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    const trimmedInput = searchInput.trim();
    const trimmedCurrent = currentSearch.trim();
    if (trimmedInput === trimmedCurrent) {
      return;
    }

    const timer = window.setTimeout(() => {
      navigateWithUpdates({ search: trimmedInput || null }, true);
    }, 280);

    return () => window.clearTimeout(timer);
  }, [currentSearch, navigateWithUpdates, searchInput]);

  const handleSortChange = React.useCallback(
    (nextSort: { key: string; direction: "asc" | "desc" } | null) => {
      if (!nextSort) {
        navigateWithUpdates({ sortBy: null, sortDir: null }, true);
        return;
      }
      navigateWithUpdates({ sortBy: nextSort.key, sortDir: nextSort.direction }, true);
    },
    [navigateWithUpdates]
  );

  const handlePageChange = React.useCallback(
    (nextPage: number) => {
      navigateWithUpdates({ page: nextPage <= 1 ? null : String(nextPage) }, false);
    },
    [navigateWithUpdates]
  );

  const handlePageSizeChange = React.useCallback(
    (nextPageSize: number) => {
      navigateWithUpdates(
        {
          pageSize:
            nextPageSize === (options.defaultPageSize ?? 10)
              ? null
              : String(nextPageSize),
          page: null,
        },
        false
      );
    },
    [navigateWithUpdates, options.defaultPageSize]
  );

  const resetAllFilters = React.useCallback(() => {
    setSearchDraftState({ urlValue: "", draft: "" });
    startTransition(() => {
      router.push(pathname);
    });
  }, [pathname, router]);

  return {
    isPending,
    searchInput,
    setSearchInput,
    navigateWithUpdates,
    handleSortChange,
    handlePageChange,
    handlePageSizeChange,
    resetAllFilters,
  };
}

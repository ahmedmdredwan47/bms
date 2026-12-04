"use client";

import * as React from "react";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { PurchasingSubnav } from "@/components/modules/commercial/commercial-subnav";
import { PAYMENT_METHOD_LABELS } from "@/components/modules/commercial/record-payment-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useListQueryNavigation } from "@/hooks/use-list-query-navigation";
import { formatCurrency, formatNumber, formatShortDate } from "@/lib/format";
import type { PaginationMetaDTO } from "@/services/master-data.shared";
import type { SupplierPaymentRowDTO } from "@/services/purchasing.service";

export interface SupplierPaymentsViewProps {
  companyName: string;
  companyCurrency: string;
  items: SupplierPaymentRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalPayments: number;
    totalDisbursed: number;
  };
  currentFilters: {
    search: string;
    paymentMethod: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
}

export function SupplierPaymentsView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  currentFilters,
}: SupplierPaymentsViewProps) {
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
    defaultSortBy: "paymentDate",
    defaultSortDir: "desc",
  });

  const activeFilterCount =
    (currentFilters.search ? 1 : 0) + (currentFilters.paymentMethod !== "ALL" ? 1 : 0);

  const columns: DataTableColumn<SupplierPaymentRowDTO>[] = [
    {
      key: "paymentNumber",
      header: "Payment #",
      sortable: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs font-medium">{row.paymentNumber}</div>
          <div className="text-muted-foreground text-xs">
            {formatShortDate(row.paymentDate)}
          </div>
        </div>
      ),
    },
    {
      key: "supplier",
      header: "Supplier",
      cell: (row) => (
        <Link
          href={`/suppliers/${row.supplierId}`}
          className="text-foreground hover:text-primary font-medium underline-offset-4 hover:underline"
        >
          {row.supplierName}
        </Link>
      ),
    },
    {
      key: "bill",
      header: "Bill #",
      cell: (row) => (
        <Link
          href={`/purchasing/bills/${row.supplierBillId}`}
          className="text-primary font-mono text-xs font-medium underline-offset-4 hover:underline"
        >
          {row.billNumber}
        </Link>
      ),
    },
    {
      key: "paymentMethod",
      header: "Method",
      cell: (row) => (
        <Badge variant="outline">{PAYMENT_METHOD_LABELS[row.paymentMethod]}</Badge>
      ),
    },
    {
      key: "referenceNumber",
      header: "Reference",
      cell: (row) => (
        <span className="text-muted-foreground font-mono text-xs">
          {row.referenceNumber ?? "—"}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      sortable: true,
      cell: (row) => (
        <span className="font-semibold tabular-nums">
          {formatCurrency(row.amount, { currency: row.currency, decimals: 2 })}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Purchasing`}
        title="Supplier Payments"
        description="Transaction history of vendor disbursements and settled accounts payable."
        badge={<StatusBadge status="live_database" />}
      />

      <PurchasingSubnav />

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">
              Recorded Disbursements
            </p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.totalPayments)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Total Disbursed</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatCurrency(summary.totalDisbursed, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Disbursement Ledger</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} payments
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search payment #, reference #, bill #, or supplier..."
            searchAriaLabel="Search supplier payments"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "spay-method-filter",
                label: "Method",
                value: currentFilters.paymentMethod,
                onChange: (val) =>
                  navigateWithUpdates({ paymentMethod: val === "ALL" ? null : val }),
                options: [
                  { value: "ALL", label: "All methods" },
                  ...Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({
                    value,
                    label,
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
            caption="Supplier payments ledger"
            emptyState={{
              icon: <ClipboardCheck className="size-5" aria-hidden="true" />,
              title: "No supplier payments recorded",
              description:
                activeFilterCount > 0
                  ? "No payments match your search or method filter."
                  : "Record supplier payments from any posted vendor bill.",
              action:
                activeFilterCount > 0 ? (
                  <Button variant="outline" size="sm" onClick={resetAllFilters}>
                    Reset filters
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
              itemLabel="payments"
              disabled={isPending}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

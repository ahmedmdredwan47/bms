"use client";

import * as React from "react";
import Link from "next/link";
import { Banknote } from "lucide-react";
import { SalesSubnav } from "@/components/modules/commercial/commercial-subnav";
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
import type { CustomerPaymentRowDTO } from "@/services/sales.service";

export interface CustomerPaymentsViewProps {
  companyName: string;
  companyCurrency: string;
  items: CustomerPaymentRowDTO[];
  pagination: PaginationMetaDTO;
  summary: {
    totalPayments: number;
    totalCollected: number;
  };
  currentFilters: {
    search: string;
    paymentMethod: string;
    sortBy: string;
    sortDir: "asc" | "desc";
  };
}

export function CustomerPaymentsView({
  companyName,
  companyCurrency,
  items,
  pagination,
  summary,
  currentFilters,
}: CustomerPaymentsViewProps) {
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

  const columns: DataTableColumn<CustomerPaymentRowDTO>[] = [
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
      key: "customer",
      header: "Customer",
      cell: (row) => (
        <Link
          href={`/customers/${row.customerId}`}
          className="text-foreground hover:text-primary font-medium underline-offset-4 hover:underline"
        >
          {row.customerName}
        </Link>
      ),
    },
    {
      key: "invoice",
      header: "Invoice #",
      cell: (row) => (
        <Link
          href={`/sales/invoices/${row.salesInvoiceId}`}
          className="text-primary font-mono text-xs font-medium underline-offset-4 hover:underline"
        >
          {row.invoiceNumber}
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
        <span className="font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
          {formatCurrency(row.amount, { currency: row.currency, decimals: 2 })}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Sales`}
        title="Customer Payments"
        description="Immutable transaction history of all recorded customer collections and payment methods."
        badge={<StatusBadge status="live_database" />}
      />

      <SalesSubnav />

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Recorded Payments</p>
            <p className="font-heading text-xl font-semibold tabular-nums">
              {formatNumber(summary.totalPayments)}
            </p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="space-y-1 px-4 py-0">
            <p className="text-muted-foreground text-xs font-medium">Total Collected</p>
            <p className="font-heading text-xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
              {formatCurrency(summary.totalCollected, {
                currency: companyCurrency,
                decimals: 2,
              })}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Payment Ledger</CardTitle>
          <span className="text-muted-foreground text-xs tabular-nums">
            {pagination.total} payments
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <FilterBar
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Search payment #, reference #, invoice #, or customer..."
            searchAriaLabel="Search customer payments"
            activeFilterCount={activeFilterCount}
            onReset={resetAllFilters}
            filters={[
              {
                id: "pay-method-filter",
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
            caption="Customer payments ledger"
            emptyState={{
              icon: <Banknote className="size-5" aria-hidden="true" />,
              title: "No customer payments recorded",
              description:
                activeFilterCount > 0
                  ? "No payments match your search or method filter."
                  : "Record payments from any issued sales invoice to see collection history.",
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

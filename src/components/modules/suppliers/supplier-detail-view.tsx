"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, Package } from "lucide-react";
import { ArchiveConfirmDialog } from "@/components/shared/archive-confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import {
  AddressBookCard,
  AuditHistoryCard,
  DetailFieldList,
  EntityDetailShell,
} from "@/components/shared/entity-detail-shell";
import { EmptyState } from "@/components/shared/state-views";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency, formatNumber, formatShortDate } from "@/lib/format";
import type { SupplierDetailDTO, SupplierPurchaseDTO } from "@/services/supplier.service";

export interface SupplierDetailViewProps {
  companyName: string;
  companyCurrency: string;
  supplier: SupplierDetailDTO;
  canWrite: boolean;
  canArchive: boolean;
}

export function SupplierDetailView({
  companyName,
  companyCurrency,
  supplier,
  canWrite,
  canArchive,
}: SupplierDetailViewProps) {
  const router = useRouter();
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const effectiveCurrency = supplier.currency || companyCurrency;
  const isArchived = supplier.status === "ARCHIVED";

  async function handleArchiveConfirm() {
    const response = await fetch(`/api/suppliers/${supplier.id}/archive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: !isArchived }),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || "Failed to update archive state.");
    }
    setNotice({
      type: "success",
      text: isArchived
        ? "Supplier restored to active directory."
        : "Supplier archived successfully.",
    });
    router.refresh();
  }

  const purchaseColumns: DataTableColumn<SupplierPurchaseDTO>[] = [
    {
      key: "reference",
      header: "PO Reference",
      cell: (row) =>
        row.purchaseOrderId ? (
          <Link
            href={`/purchasing/orders/${row.purchaseOrderId}`}
            className="text-primary font-mono text-xs font-medium underline-offset-4 hover:underline"
          >
            {row.reference}
          </Link>
        ) : (
          <span className="font-mono text-xs font-medium">{row.reference}</span>
        ),
    },
    {
      key: "orderDate",
      header: "Order Date",
      cell: (row) => (
        <span className="text-muted-foreground text-xs tabular-nums">
          {formatShortDate(row.orderDate)}
        </span>
      ),
    },
    {
      key: "itemCount",
      header: "Items",
      align: "right",
      cell: (row) => <span className="tabular-nums">{formatNumber(row.itemCount)}</span>,
    },
    {
      key: "totalAmount",
      header: "Total Amount",
      align: "right",
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.totalAmount, { currency: row.currency, decimals: 2 })}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <StatusBadge
          status={
            row.status.toLowerCase() as
              | "draft"
              | "ordered"
              | "partially_received"
              | "received"
              | "billed"
              | "paid"
              | "cancelled"
          }
        />
      ),
    },
  ];

  return (
    <>
      <EntityDetailShell
        backHref="/suppliers"
        backLabel="Back to suppliers"
        eyebrow={`${companyName} · Supplier`}
        title={supplier.name}
        subtitle={
          supplier.contactName
            ? `Account representative: ${supplier.contactName}`
            : supplier.email || "Supplier profile"
        }
        codeBadge={supplier.code}
        status={supplier.status}
        editHref={`/suppliers/${supplier.id}/edit`}
        canWrite={canWrite}
        canArchive={canArchive}
        onOpenArchiveDialog={() => setArchiveOpen(true)}
        notice={notice}
        aside={
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Vendor Metadata</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Assigned branch</span>
                  <span className="text-foreground font-medium">
                    {supplier.branchName || "All branches"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Supplied SKUs</span>
                  <span className="text-foreground font-medium tabular-nums">
                    {formatNumber(supplier.productCount)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Created</span>
                  <span className="text-foreground tabular-nums">
                    {formatShortDate(supplier.createdAt)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Last updated</span>
                  <span className="text-foreground tabular-nums">
                    {formatShortDate(supplier.updatedAt)}
                  </span>
                </div>
                {supplier.archivedAt ? (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Archived on</span>
                    <span className="text-foreground tabular-nums">
                      {formatShortDate(supplier.archivedAt)}
                    </span>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Linked Catalog Products</CardTitle>
                <CardDescription>
                  Products listing this vendor as preferred supplier.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {supplier.suppliedProducts.length === 0 ? (
                  <div className="text-muted-foreground flex items-center gap-2 text-xs">
                    <Package className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>No products linked to this supplier yet.</span>
                  </div>
                ) : (
                  <ul className="space-y-2.5 text-xs">
                    {supplier.suppliedProducts.map((product) => (
                      <li
                        key={product.id}
                        className="flex items-center justify-between gap-2 border-b pb-2 last:border-none last:pb-0"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/products/${product.id}`}
                            className="text-primary block truncate font-medium underline-offset-4 hover:underline"
                          >
                            {product.name}
                          </Link>
                          <span className="text-muted-foreground font-mono text-[11px]">
                            {product.sku}
                          </span>
                        </div>
                        <span className="text-foreground shrink-0 font-medium tabular-nums">
                          {formatCurrency(product.purchasePrice, {
                            currency: effectiveCurrency,
                            decimals: 2,
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <AuditHistoryCard auditLogs={supplier.auditLogs} />
          </>
        }
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contact &amp; Procurement Terms</CardTitle>
            <CardDescription>
              Vendor contact directory, lead times, and settlement terms.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <DetailFieldList
              items={[
                { label: "Supplier Name", value: supplier.name },
                { label: "Account Representative", value: supplier.contactName || "—" },
                { label: "Email", value: supplier.email || "—" },
                { label: "Phone", value: supplier.phone || "—" },
                { label: "Mobile", value: supplier.mobile || "—" },
                {
                  label: "Website",
                  value: supplier.website ? (
                    <a
                      href={supplier.website}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {supplier.website}
                    </a>
                  ) : (
                    "—"
                  ),
                },
                { label: "Tax ID / VAT", value: supplier.taxId || "—" },
                { label: "Payment Terms", value: supplier.paymentTerms || "—" },
                {
                  label: "Standard Lead Time",
                  value:
                    supplier.leadTimeDays !== null
                      ? `${supplier.leadTimeDays} days`
                      : "—",
                },
                { label: "Currency", value: effectiveCurrency },
              ]}
            />

            {supplier.notes ? (
              <div className="bg-muted/30 space-y-1 rounded-lg border p-3 text-xs">
                <p className="text-muted-foreground font-medium">Vendor Notes</p>
                <p className="text-foreground leading-relaxed whitespace-pre-line">
                  {supplier.notes}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <AddressBookCard
          addresses={supplier.addresses}
          emptyDescription="Add headquarters, warehouse, or billing addresses by editing this supplier."
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Purchase History</CardTitle>
            <CardDescription>
              Historical purchase orders and procurement volume for this supplier.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground text-xs">Total Orders</p>
                <p className="font-heading text-lg font-semibold tabular-nums">
                  {formatNumber(supplier.purchaseSummary.totalCount)}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground text-xs">Total Spend</p>
                <p className="font-heading text-lg font-semibold tabular-nums">
                  {formatCurrency(supplier.purchaseSummary.totalSpend, {
                    currency: effectiveCurrency,
                    decimals: 2,
                  })}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground text-xs">Open Orders</p>
                <p className="font-heading text-lg font-semibold tabular-nums">
                  {formatNumber(supplier.purchaseSummary.openOrdersCount)}
                </p>
              </div>
            </div>

            {supplier.purchases.length === 0 ? (
              <EmptyState
                compact
                icon={<ClipboardList className="size-4" aria-hidden="true" />}
                title="No purchase history yet"
                description="Purchase orders and vendor bills will appear here automatically once purchasing transactions are enabled."
              />
            ) : (
              <DataTable
                columns={purchaseColumns}
                data={supplier.purchases}
                getRowKey={(row) => row.id}
                caption="Supplier purchase history"
              />
            )}
          </CardContent>
        </Card>
      </EntityDetailShell>

      <ArchiveConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        entityLabel="Supplier"
        recordName={supplier.name}
        isCurrentlyArchived={isArchived}
        onConfirm={handleArchiveConfirm}
      />
    </>
  );
}

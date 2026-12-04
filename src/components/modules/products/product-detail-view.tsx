"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArchiveConfirmDialog } from "@/components/shared/archive-confirm-dialog";
import {
  AuditHistoryCard,
  DetailFieldList,
  EntityDetailShell,
} from "@/components/shared/entity-detail-shell";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  formatCurrency,
  formatNumber,
  formatQuantity,
  formatShortDate,
} from "@/lib/format";
import type { ProductInventorySnapshotDTO } from "@/services/inventory.service";
import type { ProductDetailDTO } from "@/services/product.service";

export interface ProductDetailViewProps {
  companyName: string;
  companyCurrency: string;
  product: ProductDetailDTO;
  inventorySnapshot?: ProductInventorySnapshotDTO;
  canWrite: boolean;
  canArchive: boolean;
}

export function ProductDetailView({
  companyName,
  companyCurrency,
  product,
  inventorySnapshot,
  canWrite,
  canArchive,
}: ProductDetailViewProps) {
  const router = useRouter();
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const isArchived = product.status === "ARCHIVED";
  const grossMarginAmount = product.sellingPrice - product.purchasePrice;
  const grossMarginPct =
    product.sellingPrice > 0 ? (grossMarginAmount / product.sellingPrice) * 100 : 0;

  async function handleArchiveConfirm() {
    const response = await fetch(`/api/products/${product.id}/archive`, {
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
        ? "Product restored to active catalog."
        : "Product archived successfully.",
    });
    router.refresh();
  }

  return (
    <>
      <EntityDetailShell
        backHref="/products"
        backLabel="Back to products"
        eyebrow={`${companyName} · Product`}
        title={product.name}
        subtitle={product.categoryName || "Uncategorized catalog item"}
        codeBadge={product.sku}
        status={product.status}
        editHref={`/products/${product.id}/edit`}
        canWrite={canWrite}
        canArchive={canArchive}
        onOpenArchiveDialog={() => setArchiveOpen(true)}
        notice={notice}
        aside={
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Catalog Metadata</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">SKU</span>
                  <span className="font-mono font-medium">{product.sku}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Barcode</span>
                  <span className="font-mono">{product.barcode || "—"}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Unit</span>
                  <span className="font-medium">
                    {product.unitName ? `${product.unitName} (${product.unitCode})` : "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Created</span>
                  <span className="tabular-nums">
                    {formatShortDate(product.createdAt)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Last updated</span>
                  <span className="tabular-nums">
                    {formatShortDate(product.updatedAt)}
                  </span>
                </div>
                {product.archivedAt ? (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Archived on</span>
                    <span className="tabular-nums">
                      {formatShortDate(product.archivedAt)}
                    </span>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <AuditHistoryCard auditLogs={product.auditLogs} />
          </>
        }
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Catalog &amp; Pricing Details</CardTitle>
            <CardDescription>
              SKU identity, unit of measure, cost/selling pricing, and tax configuration.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <DetailFieldList
              items={[
                { label: "Product Name", value: product.name },
                { label: "SKU", value: <span className="font-mono">{product.sku}</span> },
                {
                  label: "Barcode / GTIN",
                  value: product.barcode ? (
                    <span className="font-mono">{product.barcode}</span>
                  ) : (
                    "—"
                  ),
                },
                { label: "Category", value: product.categoryName || "Uncategorized" },
                {
                  label: "Unit of Measure",
                  value: product.unitName
                    ? `${product.unitName} (${product.unitCode})`
                    : "—",
                },
                {
                  label: "Preferred Supplier",
                  value:
                    product.preferredSupplierId && product.preferredSupplierName ? (
                      <Link
                        href={`/suppliers/${product.preferredSupplierId}`}
                        className="text-primary underline-offset-4 hover:underline"
                      >
                        {product.preferredSupplierName}
                      </Link>
                    ) : (
                      "—"
                    ),
                },
                {
                  label: "Purchase Price",
                  value: formatCurrency(product.purchasePrice, {
                    currency: companyCurrency,
                    decimals: 2,
                  }),
                },
                {
                  label: "Selling Price",
                  value: formatCurrency(product.sellingPrice, {
                    currency: companyCurrency,
                    decimals: 2,
                  }),
                },
                {
                  label: "Gross Margin",
                  value: `${formatCurrency(grossMarginAmount, {
                    currency: companyCurrency,
                    decimals: 2,
                  })} (${grossMarginPct.toFixed(1)}%)`,
                },
                { label: "Tax Rate", value: `${product.taxRate.toFixed(2)}%` },
              ]}
            />

            {product.description ? (
              <div className="bg-muted/30 space-y-1 rounded-lg border p-3 text-xs">
                <p className="text-muted-foreground font-medium">Description</p>
                <p className="text-foreground leading-relaxed whitespace-pre-line">
                  {product.description}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Stock Tracking Settings</CardTitle>
                <CardDescription>
                  Inventory control parameters configured for this SKU.
                </CardDescription>
              </div>
              <Badge variant={product.trackInventory ? "secondary" : "outline"}>
                {product.trackInventory ? "Inventory Tracked" : "Non-Stock Item"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {product.trackInventory ? (
              <DetailFieldList
                items={[
                  {
                    label: "Backorders Allowed",
                    value: product.allowBackorder ? "Yes (allow negative stock)" : "No",
                  },
                  {
                    label: "Reorder Point",
                    value: `${formatNumber(product.reorderPoint)} ${product.unitCode ?? "units"}`,
                  },
                  {
                    label: "Default Reorder Quantity",
                    value: `${formatNumber(product.reorderQuantity)} ${product.unitCode ?? "units"}`,
                  },
                  {
                    label: "Minimum Stock Level",
                    value: `${formatNumber(product.minStockLevel)} ${product.unitCode ?? "units"}`,
                  },
                  {
                    label: "Maximum Stock Level",
                    value:
                      product.maxStockLevel !== null
                        ? `${formatNumber(product.maxStockLevel)} ${product.unitCode ?? "units"}`
                        : "No maximum cap",
                  },
                ]}
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                Stock tracking is disabled for this product (e.g., a service or
                non-inventoried item).
              </p>
            )}
          </CardContent>
        </Card>

        {product.trackInventory && inventorySnapshot ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Warehouse Stock Balances</CardTitle>
                  <CardDescription>
                    Total on hand:{" "}
                    {formatQuantity(inventorySnapshot.totalOnHand, product.unitCode)} ·
                    Valuation:{" "}
                    {formatCurrency(inventorySnapshot.totalValue, {
                      currency: companyCurrency,
                      decimals: 2,
                    })}
                  </CardDescription>
                </div>
                <Link
                  href={`/inventory/movements?productId=${encodeURIComponent(product.id)}`}
                  className="text-primary text-xs font-medium underline-offset-4 hover:underline"
                >
                  View movements →
                </Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {inventorySnapshot.warehouses.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  No opening stock has been recorded in your authorized warehouses yet.{" "}
                  <Link
                    href="/inventory"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    Go to Inventory
                  </Link>
                </p>
              ) : (
                inventorySnapshot.warehouses.map((wh) => (
                  <div
                    key={wh.warehouseId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-medium">{wh.warehouseName}</span>
                      <span className="text-muted-foreground ml-1.5 font-mono text-[11px]">
                        ({wh.warehouseCode})
                      </span>
                    </div>
                    <div className="text-right tabular-nums">
                      <span className="font-semibold">
                        {formatQuantity(wh.quantityOnHand, product.unitCode)}
                      </span>
                      <span className="text-muted-foreground ml-2">
                        (
                        {formatCurrency(wh.totalValue, {
                          currency: companyCurrency,
                          decimals: 2,
                        })}
                        )
                      </span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        ) : null}
      </EntityDetailShell>

      <ArchiveConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        entityLabel="Product"
        recordName={`${product.sku} — ${product.name}`}
        isCurrentlyArchived={isArchived}
        onConfirm={handleArchiveConfirm}
      />
    </>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Edit3,
  Loader2,
  PackageCheck,
  Receipt,
  XCircle,
} from "lucide-react";
import { PurchasingSubnav } from "@/components/modules/commercial/commercial-subnav";
import { DocumentLinesCard } from "@/components/modules/commercial/document-lines-card";
import {
  AuditHistoryCard,
  DetailFieldList,
} from "@/components/shared/entity-detail-shell";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type BusinessStatus } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency, formatQuantity, formatShortDate } from "@/lib/format";
import type { PurchaseOrderDetailDTO } from "@/services/purchasing.service";

export interface PurchaseOrderDetailViewProps {
  companyName: string;
  purchaseOrder: PurchaseOrderDetailDTO;
  canWrite: boolean;
  canApprove: boolean;
}

export function PurchaseOrderDetailView({
  companyName,
  purchaseOrder,
  canWrite,
  canApprove,
}: PurchaseOrderDetailViewProps) {
  const router = useRouter();
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Receive Goods dialog state
  const [receiveOpen, setReceiveOpen] = React.useState(false);
  const [receiptNumber, setReceiptNumber] = React.useState("");
  const [receivedDate, setReceivedDate] = React.useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [receiveNotes, setReceiveNotes] = React.useState("");
  const [receiveQuantities, setReceiveQuantities] = React.useState<
    Record<string, string>
  >({});

  // Generate Bill dialog state
  const [billOpen, setBillOpen] = React.useState(false);
  const [billNumber, setBillNumber] = React.useState("");
  const [vendorInvoiceNumber, setVendorInvoiceNumber] = React.useState("");
  const [billDate, setBillDate] = React.useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [dueDate, setDueDate] = React.useState("");
  const [billNotes, setBillNotes] = React.useState("");

  // Cancel PO dialog state
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [cancelReason, setCancelReason] = React.useState("");

  const receivableItems = purchaseOrder.items.filter((i) => i.remainingToReceive > 0);
  const billableItems = purchaseOrder.items.filter((i) => i.remainingToBill > 0);

  const canReceive =
    canApprove &&
    (purchaseOrder.status === "ORDERED" ||
      purchaseOrder.status === "PARTIALLY_RECEIVED") &&
    receivableItems.length > 0;
  const canGenerateBill =
    canApprove &&
    (purchaseOrder.status === "PARTIALLY_RECEIVED" ||
      purchaseOrder.status === "RECEIVED" ||
      purchaseOrder.status === "BILLED") &&
    billableItems.length > 0;
  const canCancel =
    canApprove &&
    (purchaseOrder.status === "DRAFT" || purchaseOrder.status === "ORDERED") &&
    purchaseOrder.receiptCount === 0 &&
    purchaseOrder.billCount === 0;

  function openReceiveDialog() {
    const initial: Record<string, string> = {};
    for (const item of receivableItems) {
      initial[item.id] = String(item.remainingToReceive);
    }
    setReceiveQuantities(initial);
    setReceiveOpen(true);
  }

  async function handleIssuePo() {
    setNotice(null);
    setBusyAction("ISSUE");
    try {
      const response = await fetch(`/api/purchasing/orders/${purchaseOrder.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ISSUE" }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNotice({ type: "error", text: payload.error || "Unable to issue PO." });
        return;
      }
      setNotice({
        type: "success",
        text: "Purchase order issued to supplier. Ready to receive goods.",
      });
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while issuing PO." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReceiveSubmit(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);

    const lines = receivableItems
      .map((item) => ({
        purchaseOrderItemId: item.id,
        quantityReceived: Number(receiveQuantities[item.id] ?? 0),
      }))
      .filter((l) => l.quantityReceived > 0);

    if (lines.length === 0) {
      setNotice({
        type: "error",
        text: "Enter a positive received quantity for at least one line.",
      });
      return;
    }

    setBusyAction("RECEIVE");
    try {
      const response = await fetch(`/api/purchasing/orders/${purchaseOrder.id}/receive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiptNumber: receiptNumber.trim() || null,
          receivedAt: receivedDate || null,
          notes: receiveNotes.trim() || null,
          idempotencyKey: `grn-${purchaseOrder.id}-${Date.now()}`,
          items: lines,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNotice({ type: "error", text: payload.error || "Unable to receive goods." });
        return;
      }
      setReceiveOpen(false);
      setReceiptNumber("");
      setReceiveNotes("");
      setNotice({
        type: "success",
        text: "Goods receipt recorded and warehouse inventory updated.",
      });
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while recording receipt." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateBillSubmit(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    setBusyAction("BILL");
    try {
      const response = await fetch(`/api/purchasing/orders/${purchaseOrder.id}/bill`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          billNumber: billNumber.trim() || null,
          vendorInvoiceNumber: vendorInvoiceNumber.trim() || null,
          billDate: billDate || null,
          dueDate: dueDate || null,
          notes: billNotes.trim() || null,
          idempotencyKey: `bill-${purchaseOrder.id}-${Date.now()}`,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        bill?: { id: string };
        error?: string;
      };
      if (!response.ok || !payload.bill) {
        setNotice({
          type: "error",
          text: payload.error || "Unable to generate supplier bill.",
        });
        setBillOpen(false);
        return;
      }
      setBillOpen(false);
      router.push(`/purchasing/bills/${payload.bill.id}`);
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while generating supplier bill." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCancelSubmit(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    setBusyAction("CANCEL");
    try {
      const response = await fetch(`/api/purchasing/orders/${purchaseOrder.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CANCEL",
          cancelReason: cancelReason.trim() || null,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNotice({ type: "error", text: payload.error || "Unable to cancel PO." });
        return;
      }
      setCancelOpen(false);
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while cancelling PO." });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/purchasing"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to purchase orders</span>
        </Link>
      </div>

      <PageHeader
        eyebrow={`${companyName} · Purchase Order`}
        title={purchaseOrder.poNumber}
        description={`Supplier: ${purchaseOrder.supplierName} · Warehouse: ${purchaseOrder.branchName}`}
        badge={
          <StatusBadge status={purchaseOrder.status.toLowerCase() as BusinessStatus} />
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {purchaseOrder.status === "DRAFT" && canWrite ? (
              <Link
                href={`/purchasing/orders/${purchaseOrder.id}/edit`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Edit3 className="size-3.5" aria-hidden="true" />
                Edit draft
              </Link>
            ) : null}

            {purchaseOrder.status === "DRAFT" && canApprove ? (
              <Button
                type="button"
                size="sm"
                onClick={handleIssuePo}
                disabled={Boolean(busyAction)}
              >
                {busyAction === "ISSUE" ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                )}
                Approve &amp; issue PO
              </Button>
            ) : null}

            {canReceive ? (
              <Button
                type="button"
                size="sm"
                onClick={openReceiveDialog}
                disabled={Boolean(busyAction)}
              >
                <PackageCheck className="size-3.5" aria-hidden="true" />
                Receive goods
              </Button>
            ) : null}

            {canGenerateBill ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setBillOpen(true)}
                disabled={Boolean(busyAction)}
              >
                <Receipt className="size-3.5" aria-hidden="true" />
                Generate supplier bill
              </Button>
            ) : null}

            {canCancel ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setCancelOpen(true)}
                disabled={Boolean(busyAction)}
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                Cancel PO
              </Button>
            ) : null}
          </div>
        }
      />

      <PurchasingSubnav />

      {notice ? (
        <div
          role="alert"
          className={
            notice.type === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive rounded-xl border px-4 py-2.5 text-sm"
              : "rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300"
          }
        >
          {notice.text}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Order Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <DetailFieldList
                items={[
                  {
                    label: "Supplier",
                    value: (
                      <Link
                        href={`/suppliers/${purchaseOrder.supplierId}`}
                        className="text-primary font-medium underline-offset-4 hover:underline"
                      >
                        {purchaseOrder.supplierName}
                      </Link>
                    ),
                  },
                  {
                    label: "Receiving Warehouse",
                    value: `${purchaseOrder.branchName} (${purchaseOrder.branchCode})`,
                  },
                  {
                    label: "Order Date",
                    value: formatShortDate(purchaseOrder.orderDate),
                  },
                  {
                    label: "Expected Date",
                    value: purchaseOrder.expectedDate
                      ? formatShortDate(purchaseOrder.expectedDate)
                      : "—",
                  },
                  { label: "Currency", value: purchaseOrder.currency },
                  {
                    label: "Units Received / Ordered",
                    value: `${purchaseOrder.totalReceivedUnits} / ${purchaseOrder.totalOrderedUnits}`,
                  },
                ]}
              />

              {purchaseOrder.notes ? (
                <div className="bg-muted/30 rounded-lg border p-3 text-xs">
                  <span className="text-muted-foreground font-medium">Notes: </span>
                  {purchaseOrder.notes}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <DocumentLinesCard
            title="PO Line Items & Fulfillment"
            unitAmountLabel="Unit Cost"
            currency={purchaseOrder.currency}
            extraHeaderCells={
              <>
                <TableHead className="text-right text-xs">Received</TableHead>
                <TableHead className="text-right text-xs">Billed</TableHead>
              </>
            }
            lines={purchaseOrder.items.map((item) => ({
              ...item,
              quantity: item.orderedQty,
              unitAmount: item.unitCost,
              extraColumns: (
                <>
                  <TableCell className="text-right text-xs tabular-nums">
                    {formatQuantity(item.receivedQty, item.unitCode)}
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">
                    {formatQuantity(item.billedQty, item.unitCode)}
                  </TableCell>
                </>
              ),
            }))}
            subtotal={purchaseOrder.subtotal}
            discountTotal={purchaseOrder.discountTotal}
            taxTotal={purchaseOrder.taxTotal}
            totalAmount={purchaseOrder.totalAmount}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Goods Receipts</CardTitle>
            </CardHeader>
            <CardContent>
              {purchaseOrder.receipts.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  No goods have been received for this purchase order yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="text-xs">Receipt #</TableHead>
                        <TableHead className="text-xs">Received Date</TableHead>
                        <TableHead className="text-xs">Warehouse</TableHead>
                        <TableHead className="text-right text-xs">Units</TableHead>
                        <TableHead className="text-right text-xs">Total Cost</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {purchaseOrder.receipts.map((rec) => (
                        <TableRow key={rec.id}>
                          <TableCell className="font-mono text-xs font-medium">
                            {rec.receiptNumber}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs">
                            {formatShortDate(rec.receivedAt)}
                          </TableCell>
                          <TableCell className="text-xs">
                            {rec.warehouseName} ({rec.warehouseCode})
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {rec.totalQuantityReceived}
                          </TableCell>
                          <TableCell className="text-right font-medium tabular-nums">
                            {formatCurrency(rec.totalCost, {
                              currency: purchaseOrder.currency,
                              decimals: 2,
                            })}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Supplier Bills</CardTitle>
            </CardHeader>
            <CardContent>
              {purchaseOrder.bills.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  No supplier bills generated from this purchase order yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="text-xs">Bill #</TableHead>
                        <TableHead className="text-xs">Bill Date</TableHead>
                        <TableHead className="text-xs">Status</TableHead>
                        <TableHead className="text-right text-xs">Total</TableHead>
                        <TableHead className="text-right text-xs">Balance Due</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {purchaseOrder.bills.map((bill) => (
                        <TableRow key={bill.id}>
                          <TableCell>
                            <Link
                              href={`/purchasing/bills/${bill.id}`}
                              className="text-primary font-mono text-xs font-medium underline-offset-4 hover:underline"
                            >
                              {bill.billNumber}
                            </Link>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs">
                            {formatShortDate(bill.billDate)}
                          </TableCell>
                          <TableCell>
                            <StatusBadge
                              status={bill.status.toLowerCase() as BusinessStatus}
                            />
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatCurrency(bill.totalAmount, {
                              currency: bill.currency,
                              decimals: 2,
                            })}
                          </TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            {formatCurrency(bill.balanceDue, {
                              currency: bill.currency,
                              decimals: 2,
                            })}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <AuditHistoryCard auditLogs={purchaseOrder.auditLogs} />
        </div>
      </div>

      <FormDialog
        open={receiveOpen}
        onOpenChange={setReceiveOpen}
        title={`Receive Goods · ${purchaseOrder.poNumber}`}
        description={`Stock will be received into ${purchaseOrder.branchName} (${purchaseOrder.branchCode}) via the inventory movement ledger.`}
        contentClassName="sm:max-w-xl"
      >
        <form onSubmit={handleReceiveSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="grn-num" label="Receipt #" hint="Auto-generated if blank">
              <Input
                id="grn-num"
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                placeholder="Auto-generated"
              />
            </FormField>
            <FormField id="grn-date" label="Received Date">
              <Input
                id="grn-date"
                type="date"
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
              />
            </FormField>
          </div>

          <div className="space-y-2 rounded-lg border p-3">
            <p className="text-xs font-medium">Quantities to Receive</p>
            {receivableItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 border-b py-2 text-xs last:border-none"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{item.productName}</p>
                  <p className="text-muted-foreground font-mono">
                    {item.productSku} · Remaining:{" "}
                    {formatQuantity(item.remainingToReceive, item.unitCode)}
                  </p>
                </div>
                <Input
                  type="number"
                  min="0"
                  max={item.remainingToReceive}
                  step="0.0001"
                  aria-label={`Receive quantity for ${item.productSku}`}
                  value={receiveQuantities[item.id] ?? ""}
                  onChange={(e) =>
                    setReceiveQuantities((prev) => ({
                      ...prev,
                      [item.id]: e.target.value,
                    }))
                  }
                  className="h-8 w-28 text-right tabular-nums"
                />
              </div>
            ))}
          </div>

          <FormField id="grn-notes" label="Receiving Notes">
            <Textarea
              id="grn-notes"
              rows={2}
              value={receiveNotes}
              onChange={(e) => setReceiveNotes(e.target.value)}
              placeholder="Packing slip reference or inspection note..."
            />
          </FormField>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReceiveOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={Boolean(busyAction)}>
              {busyAction === "RECEIVE" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : null}
              Confirm Receipt &amp; Update Stock
            </Button>
          </div>
        </form>
      </FormDialog>

      <FormDialog
        open={billOpen}
        onOpenChange={setBillOpen}
        title={`Generate Supplier Bill · ${purchaseOrder.poNumber}`}
        description="Creates an immutable vendor bill for all unbilled received quantities."
      >
        <form onSubmit={handleGenerateBillSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="gen-bill-num" label="Bill #" hint="Auto-generated if blank">
              <Input
                id="gen-bill-num"
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                placeholder="Auto-generated"
              />
            </FormField>
            <FormField id="gen-vendor-inv" label="Vendor Invoice #">
              <Input
                id="gen-vendor-inv"
                value={vendorInvoiceNumber}
                onChange={(e) => setVendorInvoiceNumber(e.target.value)}
                placeholder="Supplier ref #"
              />
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="gen-bill-date" label="Bill Date">
              <Input
                id="gen-bill-date"
                type="date"
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
              />
            </FormField>
            <FormField id="gen-due-date" label="Due Date">
              <Input
                id="gen-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </FormField>
          </div>
          <FormField id="gen-bill-notes" label="Notes">
            <Textarea
              id="gen-bill-notes"
              rows={2}
              value={billNotes}
              onChange={(e) => setBillNotes(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setBillOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={Boolean(busyAction)}>
              {busyAction === "BILL" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : null}
              Generate Supplier Bill
            </Button>
          </div>
        </form>
      </FormDialog>

      <FormDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={`Cancel ${purchaseOrder.poNumber}`}
        description="Only purchase orders with no goods receipts or bills can be cancelled."
      >
        <form onSubmit={handleCancelSubmit} className="space-y-4">
          <FormField id="po-cancel-reason" label="Cancellation Reason">
            <Textarea
              id="po-cancel-reason"
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCancelOpen(false)}>
              Keep PO
            </Button>
            <Button type="submit" variant="destructive" disabled={Boolean(busyAction)}>
              Confirm Cancellation
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  CreditCard,
  Download,
  FileText,
  Loader2,
  Printer,
} from "lucide-react";
import { SalesSubnav } from "@/components/modules/commercial/commercial-subnav";
import {
  PAYMENT_METHOD_LABELS,
  RecordPaymentDialog,
} from "@/components/modules/commercial/record-payment-dialog";
import { AuditHistoryCard } from "@/components/shared/entity-detail-shell";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type BusinessStatus } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import type { SalesInvoiceDetailDTO } from "@/services/sales.service";

export interface SalesInvoiceDetailViewProps {
  companyName: string;
  invoice: SalesInvoiceDetailDTO;
  canApprove: boolean;
}

export function SalesInvoiceDetailView({
  companyName,
  invoice,
  canApprove,
}: SalesInvoiceDetailViewProps) {
  const router = useRouter();
  const [paymentDialogOpen, setPaymentDialogOpen] = React.useState(false);
  const [voidDialogOpen, setVoidDialogOpen] = React.useState(false);
  const [voidReason, setVoidReason] = React.useState("");
  const [voiding, setVoiding] = React.useState(false);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const canRecordPayment =
    canApprove &&
    invoice.status !== "VOID" &&
    invoice.status !== "PAID" &&
    invoice.balanceDue > 0;
  const canVoid = canApprove && invoice.status !== "VOID" && invoice.paidAmount === 0;

  async function handleVoidSubmit(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    if (voidReason.trim().length < 3) {
      setNotice({
        type: "error",
        text: "Provide a void reason (at least 3 characters).",
      });
      return;
    }

    setVoiding(true);
    try {
      const response = await fetch(`/api/sales/invoices/${invoice.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNotice({ type: "error", text: payload.error || "Unable to void invoice." });
        return;
      }
      setVoidDialogOpen(false);
      setNotice({
        type: "success",
        text: "Invoice voided and inventory quantities restored.",
      });
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while voiding invoice." });
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <Link
          href="/sales/invoices"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to invoices</span>
        </Link>
      </div>

      <div className="print:hidden">
        <PageHeader
          eyebrow={`${companyName} · Sales Invoice`}
          title={invoice.invoiceNumber}
          description={`Customer: ${invoice.customerNameSnapshot} · Warehouse: ${invoice.branchName}`}
          badge={
            <StatusBadge
              status={
                invoice.isOverdue
                  ? "overdue"
                  : (invoice.status.toLowerCase() as BusinessStatus)
              }
            />
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.print()}
              >
                <Printer className="size-3.5" aria-hidden="true" />
                Print / PDF
              </Button>
              <a
                href={`/api/sales/invoices/${invoice.id}/export?format=csv`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Download className="size-3.5" aria-hidden="true" />
                Export CSV
              </a>
              <a
                href={`/api/sales/invoices/${invoice.id}/export?format=html`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <FileText className="size-3.5" aria-hidden="true" />
                Export HTML
              </a>
              {canRecordPayment ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setPaymentDialogOpen(true)}
                >
                  <CreditCard className="size-3.5" aria-hidden="true" />
                  Record payment
                </Button>
              ) : null}
              {canVoid ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => setVoidDialogOpen(true)}
                >
                  <Ban className="size-3.5" aria-hidden="true" />
                  Void invoice
                </Button>
              ) : null}
            </div>
          }
        />
      </div>

      <SalesSubnav />

      {notice ? (
        <div
          role="alert"
          className={
            notice.type === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive rounded-xl border px-4 py-2.5 text-sm print:hidden"
              : "rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300 print:hidden"
          }
        >
          {notice.text}
        </div>
      ) : null}

      {/* Printable Professional Invoice Document */}
      <Card className="print:border-0 print:shadow-none">
        <CardContent className="space-y-6 p-6 sm:p-8 print:p-0">
          <div className="flex flex-col justify-between gap-6 border-b pb-6 sm:flex-row">
            <div className="space-y-1">
              <h2 className="font-heading text-xl font-bold">
                {invoice.companyNameSnapshot}
              </h2>
              {invoice.companyLegalNameSnapshot ? (
                <p className="text-muted-foreground text-xs">
                  {invoice.companyLegalNameSnapshot}
                </p>
              ) : null}
              {invoice.companyTaxIdSnapshot ? (
                <p className="text-muted-foreground text-xs">
                  Tax ID: {invoice.companyTaxIdSnapshot}
                </p>
              ) : null}
              {invoice.companyAddressSnapshot ? (
                <p className="text-muted-foreground text-xs whitespace-pre-line">
                  {invoice.companyAddressSnapshot}
                </p>
              ) : null}
            </div>

            <div className="space-y-1 sm:text-right">
              <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                Tax Invoice
              </p>
              <p className="font-mono text-lg font-bold">{invoice.invoiceNumber}</p>
              <p className="text-muted-foreground text-xs">
                Issue Date: {formatShortDate(invoice.issueDate)}
              </p>
              {invoice.dueDate ? (
                <p className="text-muted-foreground text-xs">
                  Due Date: {formatShortDate(invoice.dueDate)}
                </p>
              ) : null}
              {invoice.salesOrderId && invoice.salesOrderNumber ? (
                <p className="text-muted-foreground text-xs">
                  Order Ref:{" "}
                  <Link
                    href={`/sales/orders/${invoice.salesOrderId}`}
                    className="text-primary font-mono underline-offset-4 hover:underline print:text-inherit print:no-underline"
                  >
                    {invoice.salesOrderNumber}
                  </Link>
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-1 text-xs">
              <p className="text-muted-foreground font-semibold tracking-wider uppercase">
                Bill To
              </p>
              <p className="text-foreground text-sm font-semibold">
                <Link
                  href={`/customers/${invoice.customerId}`}
                  className="hover:underline print:no-underline"
                >
                  {invoice.customerNameSnapshot}
                </Link>
              </p>
              {invoice.customerEmailSnapshot ? (
                <p className="text-muted-foreground">{invoice.customerEmailSnapshot}</p>
              ) : null}
              {invoice.customerPhoneSnapshot ? (
                <p className="text-muted-foreground">{invoice.customerPhoneSnapshot}</p>
              ) : null}
              {invoice.customerTaxIdSnapshot ? (
                <p className="text-muted-foreground">
                  Tax ID: {invoice.customerTaxIdSnapshot}
                </p>
              ) : null}
              {invoice.billingAddressSnapshot ? (
                <p className="text-muted-foreground pt-1 whitespace-pre-line">
                  {invoice.billingAddressSnapshot}
                </p>
              ) : null}
            </div>

            <div className="space-y-1 text-xs">
              <p className="text-muted-foreground font-semibold tracking-wider uppercase">
                Fulfillment &amp; Shipping
              </p>
              <p className="text-foreground font-medium">
                {invoice.branchName} ({invoice.branchCode})
              </p>
              {invoice.shippingAddressSnapshot ? (
                <p className="text-muted-foreground pt-1 whitespace-pre-line">
                  {invoice.shippingAddressSnapshot}
                </p>
              ) : null}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-10 text-xs">#</TableHead>
                  <TableHead className="text-xs">Item / SKU</TableHead>
                  <TableHead className="text-right text-xs">Qty</TableHead>
                  <TableHead className="text-right text-xs">Unit Price</TableHead>
                  <TableHead className="text-right text-xs">Discount</TableHead>
                  <TableHead className="text-right text-xs">Tax</TableHead>
                  <TableHead className="text-right text-xs">Line Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoice.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="text-muted-foreground text-xs tabular-nums">
                      {item.lineNumber}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{item.productName}</div>
                      <div className="text-muted-foreground font-mono text-[11px]">
                        {item.productSku}
                      </div>
                      {item.description ? (
                        <div className="text-muted-foreground text-xs">
                          {item.description}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatQuantity(item.quantity, item.unitCode)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(item.unitPrice, {
                        currency: invoice.currency,
                        decimals: 2,
                      })}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {item.discountAmount > 0
                        ? `-${formatCurrency(item.discountAmount, {
                            currency: invoice.currency,
                            decimals: 2,
                          })}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {item.taxRate}% (
                      {formatCurrency(item.taxAmount, {
                        currency: invoice.currency,
                        decimals: 2,
                      })}
                      )
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatCurrency(item.lineTotal, {
                        currency: invoice.currency,
                        decimals: 2,
                      })}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div className="space-y-2 text-xs">
              {invoice.notes ? (
                <div>
                  <p className="text-muted-foreground font-semibold">Notes</p>
                  <p className="whitespace-pre-line">{invoice.notes}</p>
                </div>
              ) : null}
              {invoice.terms ? (
                <div>
                  <p className="text-muted-foreground font-semibold">Terms</p>
                  <p className="whitespace-pre-line">{invoice.terms}</p>
                </div>
              ) : null}
              {invoice.voidReason ? (
                <div className="text-destructive">
                  <p className="font-semibold">Void Reason</p>
                  <p>{invoice.voidReason}</p>
                </div>
              ) : null}
            </div>

            <div className="bg-muted/25 w-full space-y-1.5 rounded-xl border p-4 text-xs sm:w-80">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular-nums">
                  {formatCurrency(invoice.subtotal, {
                    currency: invoice.currency,
                    decimals: 2,
                  })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Discounts</span>
                <span className="tabular-nums">
                  -
                  {formatCurrency(invoice.discountTotal, {
                    currency: invoice.currency,
                    decimals: 2,
                  })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tax</span>
                <span className="tabular-nums">
                  {formatCurrency(invoice.taxTotal, {
                    currency: invoice.currency,
                    decimals: 2,
                  })}
                </span>
              </div>
              <div className="flex justify-between border-t pt-2 text-sm font-bold">
                <span>Invoice Total</span>
                <span className="tabular-nums">
                  {formatCurrency(invoice.totalAmount, {
                    currency: invoice.currency,
                    decimals: 2,
                  })}
                </span>
              </div>
              <div className="flex justify-between pt-1">
                <span className="text-muted-foreground">Amount Paid</span>
                <span className="text-emerald-700 tabular-nums dark:text-emerald-300">
                  {formatCurrency(invoice.paidAmount, {
                    currency: invoice.currency,
                    decimals: 2,
                  })}
                </span>
              </div>
              <div className="flex justify-between border-t pt-1.5 text-sm font-bold">
                <span>Balance Due</span>
                <span className="tabular-nums">
                  {invoice.status === "VOID"
                    ? formatCurrency(0, { currency: invoice.currency, decimals: 2 })
                    : formatCurrency(invoice.balanceDue, {
                        currency: invoice.currency,
                        decimals: 2,
                      })}
                </span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Payment History & Inventory Movements (hidden on print) */}
      <div className="grid gap-6 lg:grid-cols-3 print:hidden">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">Recorded Customer Payments</CardTitle>
              {canRecordPayment ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPaymentDialogOpen(true)}
                >
                  <CreditCard className="size-3.5" aria-hidden="true" />
                  Add payment
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {invoice.payments.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  No payments recorded against this invoice yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="text-xs">Payment #</TableHead>
                        <TableHead className="text-xs">Date</TableHead>
                        <TableHead className="text-xs">Method</TableHead>
                        <TableHead className="text-xs">Reference</TableHead>
                        <TableHead className="text-right text-xs">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {invoice.payments.map((pay) => (
                        <TableRow key={pay.id}>
                          <TableCell className="font-mono text-xs font-medium">
                            {pay.paymentNumber}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs">
                            {formatShortDate(pay.paymentDate)}
                          </TableCell>
                          <TableCell className="text-xs">
                            {PAYMENT_METHOD_LABELS[pay.paymentMethod]}
                          </TableCell>
                          <TableCell className="text-muted-foreground font-mono text-xs">
                            {pay.referenceNumber ?? "—"}
                          </TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            {formatCurrency(pay.amount, {
                              currency: pay.currency,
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
              <CardTitle className="text-base">Linked Inventory Movements</CardTitle>
            </CardHeader>
            <CardContent>
              {invoice.stockMovements.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  No stock-tracked items on this invoice.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="text-xs">SKU</TableHead>
                        <TableHead className="text-xs">Product</TableHead>
                        <TableHead className="text-xs">Warehouse</TableHead>
                        <TableHead className="text-right text-xs">Delta</TableHead>
                        <TableHead className="text-right text-xs">Cost</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {invoice.stockMovements.map((mov) => (
                        <TableRow key={mov.id}>
                          <TableCell className="font-mono text-xs">{mov.sku}</TableCell>
                          <TableCell className="text-xs">{mov.productName}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {mov.warehouseCode}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {mov.quantityDelta > 0
                              ? `+${mov.quantityDelta}`
                              : mov.quantityDelta}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatCurrency(mov.totalCost, {
                              currency: invoice.currency,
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

        <div>
          <AuditHistoryCard auditLogs={invoice.auditLogs} />
        </div>
      </div>

      <RecordPaymentDialog
        open={paymentDialogOpen}
        onOpenChange={setPaymentDialogOpen}
        title={`Record Payment for ${invoice.invoiceNumber}`}
        description={`Customer: ${invoice.customerNameSnapshot}. Total cannot exceed outstanding balance.`}
        endpoint={`/api/sales/invoices/${invoice.id}/payments`}
        currency={invoice.currency}
        balanceDue={invoice.balanceDue}
      />

      <FormDialog
        open={voidDialogOpen}
        onOpenChange={setVoidDialogOpen}
        title={`Void ${invoice.invoiceNumber}`}
        description="Voiding reverses inventory deductions and locks this invoice permanently."
      >
        <form onSubmit={handleVoidSubmit} className="space-y-4">
          <FormField id="void-inv-reason" label="Void Reason" required>
            <Textarea
              id="void-inv-reason"
              rows={2}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Explain why this invoice is being voided..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setVoidDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={voiding}>
              {voiding ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              Confirm Void
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ban, CreditCard, Loader2 } from "lucide-react";
import { PurchasingSubnav } from "@/components/modules/commercial/commercial-subnav";
import { DocumentLinesCard } from "@/components/modules/commercial/document-lines-card";
import {
  PAYMENT_METHOD_LABELS,
  RecordPaymentDialog,
} from "@/components/modules/commercial/record-payment-dialog";
import {
  AuditHistoryCard,
  DetailFieldList,
} from "@/components/shared/entity-detail-shell";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type BusinessStatus } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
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
import { formatCurrency, formatShortDate } from "@/lib/format";
import type { SupplierBillDetailDTO } from "@/services/purchasing.service";

export interface SupplierBillDetailViewProps {
  companyName: string;
  bill: SupplierBillDetailDTO;
  canApprove: boolean;
}

export function SupplierBillDetailView({
  companyName,
  bill,
  canApprove,
}: SupplierBillDetailViewProps) {
  const router = useRouter();
  const [paymentOpen, setPaymentOpen] = React.useState(false);
  const [voidOpen, setVoidOpen] = React.useState(false);
  const [voidReason, setVoidReason] = React.useState("");
  const [voiding, setVoiding] = React.useState(false);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const canPay =
    canApprove && bill.status !== "VOID" && bill.status !== "PAID" && bill.balanceDue > 0;
  const canVoid = canApprove && bill.status !== "VOID" && bill.paidAmount === 0;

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
      const response = await fetch(`/api/purchasing/bills/${bill.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNotice({ type: "error", text: payload.error || "Unable to void bill." });
        return;
      }
      setVoidOpen(false);
      setNotice({ type: "success", text: "Supplier bill voided successfully." });
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while voiding bill." });
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/purchasing/bills"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to supplier bills</span>
        </Link>
      </div>

      <PageHeader
        eyebrow={`${companyName} · Supplier Bill`}
        title={bill.billNumber}
        description={`Supplier: ${bill.supplierNameSnapshot} · Branch: ${bill.branchName}`}
        badge={
          <StatusBadge
            status={
              bill.isOverdue ? "overdue" : (bill.status.toLowerCase() as BusinessStatus)
            }
          />
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canPay ? (
              <Button type="button" size="sm" onClick={() => setPaymentOpen(true)}>
                <CreditCard className="size-3.5" aria-hidden="true" />
                Record supplier payment
              </Button>
            ) : null}
            {canVoid ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setVoidOpen(true)}
              >
                <Ban className="size-3.5" aria-hidden="true" />
                Void bill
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
              <CardTitle className="text-base">Bill Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <DetailFieldList
                items={[
                  {
                    label: "Supplier",
                    value: (
                      <Link
                        href={`/suppliers/${bill.supplierId}`}
                        className="text-primary font-medium underline-offset-4 hover:underline"
                      >
                        {bill.supplierNameSnapshot}
                      </Link>
                    ),
                  },
                  {
                    label: "Linked Purchase Order",
                    value:
                      bill.purchaseOrderId && bill.poNumber ? (
                        <Link
                          href={`/purchasing/orders/${bill.purchaseOrderId}`}
                          className="text-primary font-mono underline-offset-4 hover:underline"
                        >
                          {bill.poNumber}
                        </Link>
                      ) : (
                        "Direct supplier bill"
                      ),
                  },
                  { label: "Bill Date", value: formatShortDate(bill.billDate) },
                  {
                    label: "Due Date",
                    value: bill.dueDate
                      ? formatShortDate(bill.dueDate)
                      : "Due on receipt",
                  },
                  {
                    label: "Vendor Invoice #",
                    value: bill.vendorInvoiceNumber ?? "—",
                  },
                  { label: "Currency", value: bill.currency },
                ]}
              />

              {bill.notes ? (
                <div className="bg-muted/30 rounded-lg border p-3 text-xs">
                  <span className="text-muted-foreground font-medium">Notes: </span>
                  {bill.notes}
                </div>
              ) : null}
              {bill.voidReason ? (
                <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border p-3 text-xs">
                  <strong>Void Reason:</strong> {bill.voidReason}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <DocumentLinesCard
            title="Billed Line Items & Balance"
            unitAmountLabel="Unit Cost"
            currency={bill.currency}
            lines={bill.items.map((item) => ({
              ...item,
              unitAmount: item.unitCost,
            }))}
            subtotal={bill.subtotal}
            discountTotal={bill.discountTotal}
            taxTotal={bill.taxTotal}
            totalAmount={bill.totalAmount}
            paidAmount={bill.paidAmount}
            balanceDue={bill.status === "VOID" ? 0 : bill.balanceDue}
          />

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">Supplier Payments</CardTitle>
              {canPay ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPaymentOpen(true)}
                >
                  <CreditCard className="size-3.5" aria-hidden="true" />
                  Add payment
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {bill.payments.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  No payments have been recorded against this supplier bill yet.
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
                      {bill.payments.map((pay) => (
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
        </div>

        <div>
          <AuditHistoryCard auditLogs={bill.auditLogs} />
        </div>
      </div>

      <RecordPaymentDialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        title={`Pay Supplier Bill · ${bill.billNumber}`}
        description={`Supplier: ${bill.supplierNameSnapshot}. Total payments cannot exceed remaining balance.`}
        endpoint={`/api/purchasing/bills/${bill.id}/payments`}
        currency={bill.currency}
        balanceDue={bill.balanceDue}
        submitLabel="Record supplier payment"
      />

      <FormDialog
        open={voidOpen}
        onOpenChange={setVoidOpen}
        title={`Void ${bill.billNumber}`}
        description="Voiding permanently cancels this bill and releases billed quantities on the linked PO."
      >
        <form onSubmit={handleVoidSubmit} className="space-y-4">
          <FormField id="void-bill-reason" label="Void Reason" required>
            <Textarea
              id="void-bill-reason"
              rows={2}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVoidOpen(false)}>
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

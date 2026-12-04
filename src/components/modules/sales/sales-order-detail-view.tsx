"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Loader2,
  XCircle,
} from "lucide-react";
import { SalesSubnav } from "@/components/modules/commercial/commercial-subnav";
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
import { Textarea } from "@/components/ui/textarea";
import { formatShortDate } from "@/lib/format";
import type { SalesOrderDetailDTO } from "@/services/sales.service";

export interface SalesOrderDetailViewProps {
  companyName: string;
  order: SalesOrderDetailDTO;
  canWrite: boolean;
  canApprove: boolean;
}

export function SalesOrderDetailView({
  companyName,
  order,
  canWrite,
  canApprove,
}: SalesOrderDetailViewProps) {
  const router = useRouter();
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [invoiceDialogOpen, setInvoiceDialogOpen] = React.useState(false);
  const [invoiceNumber, setInvoiceNumber] = React.useState("");
  const [issueDate, setIssueDate] = React.useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [dueDate, setDueDate] = React.useState("");
  const [invoiceNotes, setInvoiceNotes] = React.useState(order.notes ?? "");

  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);
  const [cancelReason, setCancelReason] = React.useState("");

  async function handleApprove() {
    setNotice(null);
    setBusyAction("APPROVE");
    try {
      const response = await fetch(`/api/sales/orders/${order.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "APPROVE" }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNotice({ type: "error", text: payload.error || "Unable to approve order." });
        return;
      }
      setNotice({
        type: "success",
        text: "Sales order approved. It is now locked and ready to convert into an invoice.",
      });
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while approving sales order." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCancelSubmit(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    setBusyAction("CANCEL");
    try {
      const response = await fetch(`/api/sales/orders/${order.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CANCEL",
          cancelReason: cancelReason.trim() || null,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNotice({ type: "error", text: payload.error || "Unable to cancel order." });
        return;
      }
      setCancelDialogOpen(false);
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while cancelling order." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConvertToInvoice(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    setBusyAction("INVOICE");
    try {
      const response = await fetch(`/api/sales/orders/${order.id}/invoice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceNumber: invoiceNumber.trim() || null,
          issueDate: issueDate || null,
          dueDate: dueDate || null,
          notes: invoiceNotes.trim() || null,
          idempotencyKey: `inv-so-${order.id}`,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        invoice?: { id: string };
        error?: string;
      };
      if (!response.ok || !payload.invoice) {
        setNotice({
          type: "error",
          text: payload.error || "Unable to convert order into invoice.",
        });
        setInvoiceDialogOpen(false);
        return;
      }

      setInvoiceDialogOpen(false);
      router.push(`/sales/invoices/${payload.invoice.id}`);
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while creating invoice." });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/sales"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to sales orders</span>
        </Link>
      </div>

      <PageHeader
        eyebrow={`${companyName} · Sales Order`}
        title={order.orderNumber}
        description={`Customer: ${order.customerName} · Warehouse: ${order.branchName}`}
        badge={<StatusBadge status={order.status.toLowerCase() as BusinessStatus} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {order.status === "DRAFT" && canWrite ? (
              <Link
                href={`/sales/orders/${order.id}/edit`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Edit3 className="size-3.5" aria-hidden="true" />
                Edit draft
              </Link>
            ) : null}

            {order.status === "DRAFT" && canApprove ? (
              <Button
                type="button"
                size="sm"
                onClick={handleApprove}
                disabled={Boolean(busyAction)}
              >
                {busyAction === "APPROVE" ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                )}
                Approve order
              </Button>
            ) : null}

            {order.status === "APPROVED" && canApprove ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setInvoiceDialogOpen(true)}
                disabled={Boolean(busyAction)}
              >
                <FileSpreadsheet className="size-3.5" aria-hidden="true" />
                Convert to invoice
              </Button>
            ) : null}

            {order.activeInvoiceId && order.activeInvoiceNumber ? (
              <Link
                href={`/sales/invoices/${order.activeInvoiceId}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <FileSpreadsheet className="size-3.5" aria-hidden="true" />
                View {order.activeInvoiceNumber}
              </Link>
            ) : null}

            {(order.status === "DRAFT" || order.status === "APPROVED") && canApprove ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setCancelDialogOpen(true)}
                disabled={Boolean(busyAction)}
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                Cancel order
              </Button>
            ) : null}
          </div>
        }
      />

      <SalesSubnav />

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
                    label: "Customer",
                    value: (
                      <Link
                        href={`/customers/${order.customerId}`}
                        className="text-primary font-medium underline-offset-4 hover:underline"
                      >
                        {order.customerName}
                      </Link>
                    ),
                  },
                  {
                    label: "Fulfillment Warehouse",
                    value: `${order.branchName} (${order.branchCode})`,
                  },
                  { label: "Order Date", value: formatShortDate(order.orderDate) },
                  {
                    label: "Expected Delivery",
                    value: order.expectedDeliveryDate
                      ? formatShortDate(order.expectedDeliveryDate)
                      : "—",
                  },
                  {
                    label: "Source Quotation",
                    value:
                      order.quotationId && order.quotationNumber ? (
                        <Link
                          href={`/sales/quotations/${order.quotationId}`}
                          className="text-primary font-mono underline-offset-4 hover:underline"
                        >
                          {order.quotationNumber}
                        </Link>
                      ) : (
                        "Direct order"
                      ),
                  },
                  { label: "Currency", value: order.currency },
                ]}
              />

              {order.notes ? (
                <div className="bg-muted/30 rounded-lg border p-3 text-xs">
                  <span className="text-muted-foreground font-medium">Notes: </span>
                  {order.notes}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <DocumentLinesCard
            currency={order.currency}
            lines={order.items.map((item) => ({
              ...item,
              unitAmount: item.unitPrice,
            }))}
            subtotal={order.subtotal}
            discountTotal={order.discountTotal}
            taxTotal={order.taxTotal}
            totalAmount={order.totalAmount}
          />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Workflow Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Created by</span>
                <span>{order.createdByName ?? "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Approved by</span>
                <span>{order.approvedByName ?? "Pending approval"}</span>
              </div>
              {order.approvedAt ? (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Approved on</span>
                  <span>{formatShortDate(order.approvedAt)}</span>
                </div>
              ) : null}
              {order.invoicedAt ? (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Invoiced on</span>
                  <span>{formatShortDate(order.invoicedAt)}</span>
                </div>
              ) : null}
              {order.cancelledAt ? (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Cancelled on</span>
                  <span>{formatShortDate(order.cancelledAt)}</span>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <AuditHistoryCard auditLogs={order.auditLogs} />
        </div>
      </div>

      <FormDialog
        open={invoiceDialogOpen}
        onOpenChange={setInvoiceDialogOpen}
        title="Convert Order to Sales Invoice"
        description="Issuing this invoice atomically deducts warehouse stock and locks historical totals."
      >
        <form onSubmit={handleConvertToInvoice} className="space-y-4">
          <FormField
            id="conv-inv-num"
            label="Invoice Number"
            hint="Leave blank to auto-generate"
          >
            <Input
              id="conv-inv-num"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Auto-generated"
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="conv-issue-date" label="Issue Date">
              <Input
                id="conv-issue-date"
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
              />
            </FormField>
            <FormField id="conv-due-date" label="Due Date">
              <Input
                id="conv-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </FormField>
          </div>
          <FormField id="conv-inv-notes" label="Invoice Notes">
            <Textarea
              id="conv-inv-notes"
              rows={2}
              value={invoiceNotes}
              onChange={(e) => setInvoiceNotes(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setInvoiceDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={Boolean(busyAction)}>
              {busyAction === "INVOICE" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : null}
              Issue Invoice &amp; Deduct Stock
            </Button>
          </div>
        </form>
      </FormDialog>

      <FormDialog
        open={cancelDialogOpen}
        onOpenChange={setCancelDialogOpen}
        title="Cancel Sales Order"
        description="Cancelled orders cannot be converted to invoices."
      >
        <form onSubmit={handleCancelSubmit} className="space-y-4">
          <FormField id="cancel-reason" label="Cancellation Reason">
            <Textarea
              id="cancel-reason"
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Optional reason for cancellation..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelDialogOpen(false)}
            >
              Keep order
            </Button>
            <Button type="submit" variant="destructive" disabled={Boolean(busyAction)}>
              Confirm cancellation
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}

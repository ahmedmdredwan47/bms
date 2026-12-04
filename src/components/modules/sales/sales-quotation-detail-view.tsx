"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRightCircle,
  CheckCircle2,
  Edit3,
  Loader2,
  Send,
  XCircle,
} from "lucide-react";
import { SalesSubnav } from "@/components/modules/commercial/commercial-subnav";
import { DocumentLinesCard } from "@/components/modules/commercial/document-lines-card";
import {
  AuditHistoryCard,
  DetailFieldList,
} from "@/components/shared/entity-detail-shell";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type BusinessStatus } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatShortDate } from "@/lib/format";
import type { SalesQuotationDetailDTO } from "@/services/sales.service";

export interface SalesQuotationDetailViewProps {
  companyName: string;
  quotation: SalesQuotationDetailDTO;
  canWrite: boolean;
  canApprove: boolean;
}

export function SalesQuotationDetailView({
  companyName,
  quotation,
  canWrite,
  canApprove,
}: SalesQuotationDetailViewProps) {
  const router = useRouter();
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const canConvert =
    canWrite &&
    (quotation.status === "DRAFT" ||
      quotation.status === "SENT" ||
      quotation.status === "ACCEPTED");

  async function handleTransition(action: "SEND" | "ACCEPT" | "DECLINE" | "CANCEL") {
    setNotice(null);
    setBusyAction(action);
    try {
      const response = await fetch(`/api/sales/quotations/${quotation.id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNotice({
          type: "error",
          text: payload.error || "Unable to update quotation.",
        });
        return;
      }
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while updating quotation." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConvertToOrder() {
    setNotice(null);
    setBusyAction("CONVERT");
    try {
      const response = await fetch(`/api/sales/quotations/${quotation.id}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey: `so-from-${quotation.id}` }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        order?: { id: string };
        error?: string;
      };
      if (!response.ok || !payload.order) {
        setNotice({
          type: "error",
          text: payload.error || "Unable to convert quotation into sales order.",
        });
        return;
      }
      router.push(`/sales/orders/${payload.order.id}`);
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Network error while converting quotation." });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/sales/quotations"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to quotations</span>
        </Link>
      </div>

      <PageHeader
        eyebrow={`${companyName} · Sales Quotation`}
        title={quotation.quotationNumber}
        description={`Customer: ${quotation.customerName} · Branch: ${quotation.branchName}`}
        badge={<StatusBadge status={quotation.status.toLowerCase() as BusinessStatus} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {quotation.status === "DRAFT" && canWrite ? (
              <>
                <Link
                  href={`/sales/quotations/${quotation.id}/edit`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Edit3 className="size-3.5" aria-hidden="true" />
                  Edit draft
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleTransition("SEND")}
                  disabled={Boolean(busyAction)}
                >
                  <Send className="size-3.5" aria-hidden="true" />
                  Mark sent
                </Button>
              </>
            ) : null}

            {(quotation.status === "DRAFT" || quotation.status === "SENT") &&
            canApprove ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleTransition("ACCEPT")}
                  disabled={Boolean(busyAction)}
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  Accept
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleTransition("DECLINE")}
                  disabled={Boolean(busyAction)}
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  Decline
                </Button>
              </>
            ) : null}

            {canConvert ? (
              <Button
                type="button"
                size="sm"
                onClick={handleConvertToOrder}
                disabled={Boolean(busyAction)}
              >
                {busyAction === "CONVERT" ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowRightCircle className="size-3.5" aria-hidden="true" />
                )}
                Convert to sales order
              </Button>
            ) : null}

            {quotation.convertedOrderId && quotation.convertedOrderNumber ? (
              <Link
                href={`/sales/orders/${quotation.convertedOrderId}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                View {quotation.convertedOrderNumber}
              </Link>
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
              <CardTitle className="text-base">Quotation Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <DetailFieldList
                items={[
                  {
                    label: "Customer",
                    value: (
                      <Link
                        href={`/customers/${quotation.customerId}`}
                        className="text-primary font-medium underline-offset-4 hover:underline"
                      >
                        {quotation.customerName}
                      </Link>
                    ),
                  },
                  {
                    label: "Warehouse / Branch",
                    value: `${quotation.branchName} (${quotation.branchCode})`,
                  },
                  { label: "Quote Date", value: formatShortDate(quotation.quoteDate) },
                  {
                    label: "Valid Until",
                    value: quotation.validUntil
                      ? formatShortDate(quotation.validUntil)
                      : "—",
                  },
                  { label: "Currency", value: quotation.currency },
                  { label: "Created By", value: quotation.createdByName ?? "—" },
                ]}
              />
              {quotation.notes ? (
                <div className="bg-muted/30 rounded-lg border p-3 text-xs">
                  <span className="text-muted-foreground font-medium">Notes: </span>
                  {quotation.notes}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <DocumentLinesCard
            currency={quotation.currency}
            lines={quotation.items.map((item) => ({
              ...item,
              unitAmount: item.unitPrice,
            }))}
            subtotal={quotation.subtotal}
            discountTotal={quotation.discountTotal}
            taxTotal={quotation.taxTotal}
            totalAmount={quotation.totalAmount}
          />
        </div>

        <div className="space-y-6">
          <AuditHistoryCard auditLogs={quotation.auditLogs} />
        </div>
      </div>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquarePlus, ReceiptText } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency, formatNumber, formatShortDate } from "@/lib/format";
import type {
  CustomerDetailDTO,
  CustomerNoteDTO,
  CustomerTransactionDTO,
} from "@/services/customer.service";

export interface CustomerDetailViewProps {
  companyName: string;
  companyCurrency: string;
  customer: CustomerDetailDTO;
  canWrite: boolean;
  canArchive: boolean;
}

export function CustomerDetailView({
  companyName,
  companyCurrency,
  customer,
  canWrite,
  canArchive,
}: CustomerDetailViewProps) {
  const router = useRouter();
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [notesState, setNotesState] = React.useState<{
    source: CustomerNoteDTO[];
    items: CustomerNoteDTO[];
  }>({
    source: customer.customerNotes,
    items: customer.customerNotes,
  });
  const notes =
    notesState.source === customer.customerNotes
      ? notesState.items
      : customer.customerNotes;
  const [noteDraft, setNoteDraft] = React.useState("");
  const [noteError, setNoteError] = React.useState<string | null>(null);
  const [savingNote, setSavingNote] = React.useState(false);

  const effectiveCurrency = customer.currency || companyCurrency;
  const isArchived = customer.status === "ARCHIVED";

  async function handleArchiveConfirm() {
    const response = await fetch(`/api/customers/${customer.id}/archive`, {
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
        ? "Customer restored to active directory."
        : "Customer archived successfully.",
    });
    router.refresh();
  }

  async function handleAddNote(event: React.FormEvent) {
    event.preventDefault();
    setNoteError(null);
    const trimmed = noteDraft.trim();
    if (trimmed.length < 2) {
      setNoteError("Please enter at least 2 characters for the note.");
      return;
    }

    setSavingNote(true);
    try {
      const response = await fetch(`/api/customers/${customer.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: trimmed }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        note?: CustomerNoteDTO;
        error?: string;
      };
      if (!response.ok || !payload.note) {
        setNoteError(payload.error || "Unable to save customer note.");
        return;
      }

      setNotesState({
        source: customer.customerNotes,
        items: [payload.note, ...notes],
      });
      setNoteDraft("");
      router.refresh();
    } catch {
      setNoteError("Network error while saving note.");
    } finally {
      setSavingNote(false);
    }
  }

  const transactionColumns: DataTableColumn<CustomerTransactionDTO>[] = [
    {
      key: "reference",
      header: "Reference",
      cell: (row) =>
        row.salesInvoiceId ? (
          <Link
            href={`/sales/invoices/${row.salesInvoiceId}`}
            className="text-primary font-mono text-xs font-medium underline-offset-4 hover:underline"
          >
            {row.reference}
          </Link>
        ) : (
          <span className="font-mono text-xs font-medium">{row.reference}</span>
        ),
    },
    {
      key: "type",
      header: "Type",
      cell: (row) => (
        <StatusBadge
          status={
            row.type.toLowerCase() as "invoice" | "payment" | "credit_note" | "refund"
          }
        />
      ),
    },
    {
      key: "transactionDate",
      header: "Date",
      cell: (row) => (
        <span className="text-muted-foreground text-xs tabular-nums">
          {formatShortDate(row.transactionDate)}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.amount, { currency: row.currency, decimals: 2 })}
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
              "paid" | "pending" | "partial" | "overdue" | "void"
          }
        />
      ),
    },
  ];

  return (
    <>
      <EntityDetailShell
        backHref="/customers"
        backLabel="Back to customers"
        eyebrow={`${companyName} · Customer`}
        title={customer.name}
        subtitle={
          customer.contactName
            ? `Primary contact: ${customer.contactName}`
            : customer.email || "Customer account profile"
        }
        codeBadge={customer.code}
        status={customer.status}
        editHref={`/customers/${customer.id}/edit`}
        canWrite={canWrite}
        canArchive={canArchive}
        onOpenArchiveDialog={() => setArchiveOpen(true)}
        notice={notice}
        aside={
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Account Metadata</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Type</span>
                  <StatusBadge
                    status={customer.type === "BUSINESS" ? "business" : "individual"}
                  />
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Assigned branch</span>
                  <span className="text-foreground font-medium">
                    {customer.branchName || "All branches"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Created</span>
                  <span className="text-foreground tabular-nums">
                    {formatShortDate(customer.createdAt)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Last updated</span>
                  <span className="text-foreground tabular-nums">
                    {formatShortDate(customer.updatedAt)}
                  </span>
                </div>
                {customer.archivedAt ? (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Archived on</span>
                    <span className="text-foreground tabular-nums">
                      {formatShortDate(customer.archivedAt)}
                    </span>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <AuditHistoryCard auditLogs={customer.auditLogs} />
          </>
        }
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contact &amp; Commercial Details</CardTitle>
            <CardDescription>
              Customer billing terms, contact channels, and general account profile.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <DetailFieldList
              items={[
                { label: "Customer / Account Name", value: customer.name },
                { label: "Primary Contact", value: customer.contactName || "—" },
                { label: "Email", value: customer.email || "—" },
                { label: "Phone", value: customer.phone || "—" },
                { label: "Mobile", value: customer.mobile || "—" },
                {
                  label: "Website",
                  value: customer.website ? (
                    <a
                      href={customer.website}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {customer.website}
                    </a>
                  ) : (
                    "—"
                  ),
                },
                { label: "Tax ID / VAT", value: customer.taxId || "—" },
                { label: "Payment Terms", value: customer.paymentTerms || "—" },
                {
                  label: "Credit Limit",
                  value:
                    customer.creditLimit !== null
                      ? formatCurrency(customer.creditLimit, {
                          currency: effectiveCurrency,
                          decimals: 2,
                        })
                      : "No limit set",
                },
                { label: "Currency", value: effectiveCurrency },
              ]}
            />

            {customer.notes ? (
              <div className="bg-muted/30 space-y-1 rounded-lg border p-3 text-xs">
                <p className="text-muted-foreground font-medium">Profile Notes</p>
                <p className="text-foreground leading-relaxed whitespace-pre-line">
                  {customer.notes}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <AddressBookCard
          addresses={customer.addresses}
          emptyDescription="Add billing or shipping addresses by editing this customer."
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account Notes</CardTitle>
            <CardDescription>
              Timestamped internal notes and relationship updates stored in PostgreSQL.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {canWrite && !isArchived ? (
              <form onSubmit={handleAddNote} className="space-y-2.5">
                <Textarea
                  value={noteDraft}
                  onChange={(event) => setNoteDraft(event.target.value)}
                  placeholder="Add an internal account note, billing memo, or follow-up reminder..."
                  aria-label="New customer note"
                  rows={2}
                />
                {noteError ? (
                  <p className="text-destructive text-xs" role="alert">
                    {noteError}
                  </p>
                ) : null}
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={savingNote}>
                    {savingNote ? (
                      <>
                        <Loader2 className="animate-spin" aria-hidden="true" />
                        Saving note...
                      </>
                    ) : (
                      <>
                        <MessageSquarePlus className="size-3.5" aria-hidden="true" />
                        Add note
                      </>
                    )}
                  </Button>
                </div>
              </form>
            ) : null}

            {notes.length === 0 ? (
              <p className="text-muted-foreground text-xs">
                No timestamped notes logged for this customer yet.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {notes.map((item) => (
                  <li key={item.id} className="space-y-1 rounded-lg border p-3 text-xs">
                    <p className="text-foreground leading-relaxed whitespace-pre-line">
                      {item.content}
                    </p>
                    <p className="text-muted-foreground">
                      {item.authorName || item.authorEmail || "Workspace member"} ·{" "}
                      {formatShortDate(item.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Transaction History</CardTitle>
            <CardDescription>
              Historical ledger entries linked to this customer account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground text-xs">Transactions</p>
                <p className="font-heading text-lg font-semibold tabular-nums">
                  {formatNumber(customer.transactionSummary.totalCount)}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground text-xs">Recorded Volume</p>
                <p className="font-heading text-lg font-semibold tabular-nums">
                  {formatCurrency(customer.transactionSummary.totalVolume, {
                    currency: effectiveCurrency,
                    decimals: 2,
                  })}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground text-xs">Outstanding Balance</p>
                <p className="font-heading text-lg font-semibold tabular-nums">
                  {formatCurrency(customer.transactionSummary.outstandingAmount, {
                    currency: effectiveCurrency,
                    decimals: 2,
                  })}
                </p>
              </div>
            </div>

            {customer.transactions.length === 0 ? (
              <EmptyState
                compact
                icon={<ReceiptText className="size-4" aria-hidden="true" />}
                title="No transaction history yet"
                description="Sales invoices, payments, and credit notes will appear here automatically once sales transactions are recorded."
              />
            ) : (
              <DataTable
                columns={transactionColumns}
                data={customer.transactions}
                getRowKey={(row) => row.id}
                caption="Customer transaction history"
              />
            )}
          </CardContent>
        </Card>
      </EntityDetailShell>

      <ArchiveConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        entityLabel="Customer"
        recordName={customer.name}
        isCurrentlyArchived={isArchived}
        onConfirm={handleArchiveConfirm}
      />
    </>
  );
}

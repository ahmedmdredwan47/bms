"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { AccountingSubnav } from "@/components/modules/accounting/accounting-subnav";
import {
  formatAccountingMoney,
  formatShortIsoDate,
  SOURCE_TYPE_LABELS,
  toBusinessStatus,
} from "@/components/modules/accounting/accounting-ui.shared";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface JournalEntryDetail {
  id: string;
  entryNumber: string;
  entryDate: string;
  status: string;
  sourceType: string;
  sourceId: string | null;
  reference: string | null;
  description: string;
  currency: string;
  totalDebit: number;
  totalCredit: number;
  branchName: string | null;
  periodName: string;
  periodStatus: string;
  reversalOfId: string | null;
  reversalOfNumber: string | null;
  reversedById: string | null;
  reversedByNumber: string | null;
  reversalReason: string | null;
  postedAt: string | null;
  postedByName: string | null;
  lines: Array<{
    id: string;
    lineNumber: number;
    accountId: string;
    accountCode: string;
    accountName: string;
    branchName: string | null;
    customerName: string | null;
    supplierName: string | null;
    description: string | null;
    debit: number;
    credit: number;
  }>;
  auditLogs: Array<{
    id: string;
    action: string;
    actorName: string | null;
    createdAt: string;
  }>;
}

export function JournalEntryDetailView({
  entry,
  canPost,
}: {
  entry: JournalEntryDetail;
  canPost: boolean;
}) {
  const router = useRouter();
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reversalDate, setReversalDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePostDraft() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/accounting/journals/${entry.id}/post`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to post draft.");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleReverse(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/accounting/journals/${entry.id}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, reversalDate }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to create reversal entry.");
        return;
      }
      setReverseOpen(false);
      router.push(`/accounting/journals/${json.entry.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Journal Entry ${entry.entryNumber}`}
        description={entry.description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/accounting/journals"
              className={buttonVariants({ variant: "outline" })}
            >
              <ArrowLeft className="mr-2 size-4" />
              All Journals
            </Link>
            {canPost && entry.status === "DRAFT" && (
              <Button onClick={handlePostDraft} disabled={busy}>
                <CheckCircle className="mr-2 size-4" />
                Post Entry
              </Button>
            )}
            {canPost && entry.status === "POSTED" && !entry.reversedById && (
              <Button variant="destructive" onClick={() => setReverseOpen(true)}>
                <RotateCcw className="mr-2 size-4" />
                Reverse Entry
              </Button>
            )}
          </div>
        }
      />

      <AccountingSubnav />

      {error && (
        <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-4 py-2 text-sm">
          {error}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="pt-5 text-sm">
            <div className="text-muted-foreground text-xs">Status</div>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge
                status={toBusinessStatus(entry.reversedById ? "reversed" : entry.status)}
              />
              <Badge variant="outline">
                {SOURCE_TYPE_LABELS[entry.sourceType] ?? entry.sourceType}
              </Badge>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 text-sm">
            <div className="text-muted-foreground text-xs">Entry Date &amp; Period</div>
            <div className="mt-1 font-medium">
              {formatShortIsoDate(entry.entryDate)} &bull; {entry.periodName}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 text-sm">
            <div className="text-muted-foreground text-xs">Total Balanced Amount</div>
            <div className="mt-1 font-mono text-lg font-bold">
              {formatAccountingMoney(entry.totalDebit, entry.currency)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 text-sm">
            <div className="text-muted-foreground text-xs">Reversal Link</div>
            <div className="mt-1">
              {entry.reversedById ? (
                <Link
                  href={`/accounting/journals/${entry.reversedById}`}
                  className="text-primary font-mono hover:underline"
                >
                  Reversed by {entry.reversedByNumber}
                </Link>
              ) : entry.reversalOfId ? (
                <Link
                  href={`/accounting/journals/${entry.reversalOfId}`}
                  className="text-primary font-mono hover:underline"
                >
                  Reversal of {entry.reversalOfNumber}
                </Link>
              ) : (
                <span className="text-muted-foreground">None</span>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Double-Entry Lines</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Branch / Party</TableHead>
                  <TableHead>Line Description</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entry.lines.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell className="font-mono text-xs">{line.lineNumber}</TableCell>
                    <TableCell>
                      <Link
                        href={`/accounting/ledger?accountId=${line.accountId}`}
                        className="text-primary font-medium hover:underline"
                      >
                        {line.accountCode} &mdash; {line.accountName}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {[line.branchName, line.customerName, line.supplierName]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </TableCell>
                    <TableCell className="text-sm">{line.description ?? "—"}</TableCell>
                    <TableCell className="text-right font-mono">
                      {line.debit > 0
                        ? formatAccountingMoney(line.debit, entry.currency)
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {line.credit > 0
                        ? formatAccountingMoney(line.credit, entry.currency)
                        : "—"}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/40 font-semibold">
                  <TableCell colSpan={4} className="text-right">
                    Totals
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {formatAccountingMoney(entry.totalDebit, entry.currency)}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {formatAccountingMoney(entry.totalCredit, entry.currency)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Audit Trail</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {entry.auditLogs.map((log) => (
            <div
              key={log.id}
              className="flex items-center justify-between border-b pb-2 last:border-0"
            >
              <span className="font-medium">{log.action}</span>
              <span className="text-muted-foreground text-xs">
                {log.actorName ?? "System"} &bull; {formatShortIsoDate(log.createdAt)}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Dialog open={reverseOpen} onOpenChange={setReverseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reverse Posted Journal Entry</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleReverse} className="space-y-4">
            <p className="text-muted-foreground text-sm">
              Posted journal entries are immutable. This will create a balanced reversal
              entry swapping all debits and credits.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="rev-date">Reversal Date</Label>
              <Input
                id="rev-date"
                type="date"
                required
                value={reversalDate}
                onChange={(e) => setReversalDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rev-reason">Reversal Reason</Label>
              <Input
                id="rev-reason"
                required
                minLength={3}
                placeholder="Explain why this entry is being reversed..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReverseOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy ? "Reversing..." : "Confirm Reversal"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

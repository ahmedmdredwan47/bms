"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Plus, Trash2, CheckCircle2, AlertCircle } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { AccountingSubnav } from "@/components/modules/accounting/accounting-subnav";
import { formatAccountingMoney } from "@/components/modules/accounting/accounting-ui.shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface EligibleAccount {
  id: string;
  code: string;
  name: string;
  type: string;
}

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

interface DraftLine {
  key: string;
  accountId: string;
  description: string;
  debit: string;
  credit: string;
}

export function JournalEntryForm({
  company,
  accounts,
  branches,
}: {
  company: { id: string; name: string; currency: string };
  accounts: EligibleAccount[];
  branches: BranchOption[];
}) {
  const router = useRouter();
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [branchId, setBranchId] = useState("");
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([
    {
      key: "line-1",
      accountId: accounts[0]?.id ?? "",
      description: "",
      debit: "0.00",
      credit: "0.00",
    },
    {
      key: "line-2",
      accountId: accounts[1]?.id ?? accounts[0]?.id ?? "",
      description: "",
      debit: "0.00",
      credit: "0.00",
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const debitCents = lines.reduce(
    (s, l) => s + Math.round((Number.parseFloat(l.debit) || 0) * 100),
    0
  );
  const creditCents = lines.reduce(
    (s, l) => s + Math.round((Number.parseFloat(l.credit) || 0) * 100),
    0
  );
  const totalDebit = debitCents / 100;
  const totalCredit = creditCents / 100;
  const diffCents = Math.abs(debitCents - creditCents);
  const isBalanced = debitCents > 0 && debitCents === creditCents;

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        key: `line-${Date.now()}-${prev.length}`,
        accountId: accounts[0]?.id ?? "",
        description: "",
        debit: "0.00",
        credit: "0.00",
      },
    ]);
  }

  function removeLine(key: string) {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((l) => l.key !== key));
  }

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.debit !== undefined && Number(patch.debit) > 0) {
          next.credit = "0.00";
        } else if (patch.credit !== undefined && Number(patch.credit) > 0) {
          next.debit = "0.00";
        }
        return next;
      })
    );
  }

  async function submitEntry(status: "DRAFT" | "POSTED") {
    setError(null);
    if (!isBalanced) {
      setError("Total debits must equal total credits and be greater than zero.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/accounting/journals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryDate,
          branchId: branchId || null,
          reference: reference.trim() || null,
          description: description.trim(),
          status,
          sourceType: "MANUAL",
          lines: lines.map((l) => ({
            accountId: l.accountId,
            description: l.description.trim() || null,
            debit: Number.parseFloat(l.debit) || 0,
            credit: Number.parseFloat(l.credit) || 0,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to save journal entry.");
        return;
      }
      router.push(`/accounting/journals/${json.entry.id}`);
      router.refresh();
    } catch {
      setError("Network error submitting journal entry.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="New Manual Journal Entry"
        description={`Create a balanced double-entry journal for ${company.name} (${company.currency}). Control accounts are protected from manual posting.`}
        actions={
          <Link
            href="/accounting/journals"
            className={buttonVariants({ variant: "outline" })}
          >
            <ArrowLeft className="mr-2 size-4" />
            Back to Journals
          </Link>
        }
      />

      <AccountingSubnav />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Entry Header</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
              {error}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="je-date">Entry Date</Label>
              <Input
                id="je-date"
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="je-branch">Branch (Optional)</Label>
              <select
                id="je-branch"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                <option value="">Company-Wide</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} - {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="je-ref">Reference</Label>
              <Input
                id="je-ref"
                placeholder="e.g. ADJ-NOV-01"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="je-desc">Description</Label>
              <Input
                id="je-desc"
                required
                placeholder="e.g. Monthly depreciation accrual"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Journal Lines</h3>
              <Button type="button" variant="outline" size="sm" onClick={addLine}>
                <Plus className="mr-1.5 size-3.5" />
                Add Line
              </Button>
            </div>

            <div className="space-y-2">
              {lines.map((line, index) => (
                <div
                  key={line.key}
                  className="grid items-center gap-2 rounded-md border p-2.5 md:grid-cols-12"
                >
                  <div className="md:col-span-5">
                    <select
                      aria-label={`Line ${index + 1} account`}
                      value={line.accountId}
                      onChange={(e) =>
                        updateLine(line.key, { accountId: e.target.value })
                      }
                      className="border-input bg-background h-9 w-full rounded-md border px-2.5 text-sm"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.code} - {acc.name} ({acc.type})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <Input
                      aria-label={`Line ${index + 1} memo`}
                      placeholder="Line memo"
                      value={line.description}
                      onChange={(e) =>
                        updateLine(line.key, { description: e.target.value })
                      }
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      aria-label={`Line ${index + 1} debit`}
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.debit}
                      onChange={(e) => updateLine(line.key, { debit: e.target.value })}
                      className="text-right font-mono"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 md:col-span-2">
                    <Input
                      aria-label={`Line ${index + 1} credit`}
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.credit}
                      onChange={(e) => updateLine(line.key, { credit: e.target.value })}
                      className="text-right font-mono"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={lines.length <= 2}
                      onClick={() => removeLine(line.key)}
                      aria-label="Remove line"
                    >
                      <Trash2 className="text-muted-foreground size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-4 rounded-md border p-4">
            <div className="flex items-center gap-2 text-sm">
              {isBalanced ? (
                <>
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  <span className="font-medium text-emerald-700">
                    Entry is balanced (
                    {formatAccountingMoney(totalDebit, company.currency)})
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="size-4 text-amber-600" />
                  <span className="font-medium text-amber-700">
                    {debitCents === 0 && creditCents === 0
                      ? "Enter positive debit and credit amounts"
                      : `Out of balance by ${formatAccountingMoney(diffCents / 100, company.currency)}`}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-6 font-mono text-sm">
              <span>Debits: {formatAccountingMoney(totalDebit, company.currency)}</span>
              <span>Credits: {formatAccountingMoney(totalCredit, company.currency)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={submitting || !isBalanced || description.trim().length < 3}
              onClick={() => submitEntry("DRAFT")}
            >
              Save as Draft
            </Button>
            <Button
              type="button"
              disabled={submitting || !isBalanced || description.trim().length < 3}
              onClick={() => submitEntry("POSTED")}
            >
              {submitting ? "Posting..." : "Post Journal Entry"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

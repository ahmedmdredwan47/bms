"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, CreditCard, Download, Plus, Search, Ban } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  formatAccountingMoney,
  formatShortIsoDate,
  toBusinessStatus,
} from "@/components/modules/accounting/accounting-ui.shared";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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

export interface LiveExpensesData {
  company: { id: string; name: string; currency: string };
  items: Array<{
    id: string;
    expenseNumber: string;
    expenseDate: string;
    dueDate: string | null;
    status: string;
    vendorName: string;
    branchName: string;
    expenseAccountCode: string;
    expenseAccountName: string;
    financialAccountName: string | null;
    currency: string;
    subtotal: number;
    taxAmount: number;
    totalAmount: number;
    paidAmount: number;
    balanceDue: number;
    description: string;
    journalEntryId: string | null;
    journalEntryNumber: string | null;
  }>;
  summary: {
    totalCount: number;
    totalPostedAmount: number;
    totalPaidAmount: number;
    totalOutstandingAmount: number;
    totalTaxAmount: number;
  };
  metadata: {
    branches: Array<{ id: string; code: string; name: string }>;
    suppliers: Array<{ id: string; code: string | null; name: string }>;
    expenseAccounts: Array<{ id: string; code: string; name: string }>;
    financialAccounts: Array<{ id: string; code: string; name: string }>;
  };
}

export function ExpensesLiveView({
  initialData,
  canPost,
}: {
  initialData: LiveExpensesData;
  canPost: boolean;
}) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<LiveExpensesData["items"][number] | null>(
    null
  );
  const [voidTarget, setVoidTarget] = useState<LiveExpensesData["items"][number] | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create form
  const [branchId, setBranchId] = useState(initialData.metadata.branches[0]?.id ?? "");
  const [vendorName, setVendorName] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [expenseAccountId, setExpenseAccountId] = useState(
    initialData.metadata.expenseAccounts[0]?.id ?? ""
  );
  const [mode, setMode] = useState<"PAY_NOW" | "ACCRUE" | "DRAFT">("PAY_NOW");
  const [financialAccountId, setFinancialAccountId] = useState(
    initialData.metadata.financialAccounts[0]?.id ?? ""
  );
  const [paymentMethod, setPaymentMethod] = useState("BANK_TRANSFER");
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [subtotal, setSubtotal] = useState("");
  const [taxAmount, setTaxAmount] = useState("0");
  const [description, setDescription] = useState("");

  // Payment form
  const [payAmount, setPayAmount] = useState("");
  const [payAccountId, setPayAccountId] = useState(
    initialData.metadata.financialAccounts[0]?.id ?? ""
  );
  const [payMethod, setPayMethod] = useState("BANK_TRANSFER");

  // Void form
  const [voidReason, setVoidReason] = useState("");

  const currency = data.company.currency;

  async function refreshExpenses(nextStatus?: string, nextSearch?: string) {
    const qs = new URLSearchParams({ pageSize: "50" });
    const st = nextStatus ?? statusFilter;
    const q = nextSearch ?? search;
    if (st !== "ALL") qs.set("status", st);
    if (q.trim()) qs.set("search", q.trim());

    const res = await fetch(`/api/expenses?${qs.toString()}`);
    if (res.ok) {
      const json = await res.json();
      setData((prev) => ({
        ...prev,
        items: json.items,
        summary: json.summary,
      }));
    }
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId,
          supplierId: supplierId || null,
          vendorName,
          expenseAccountId,
          mode,
          financialAccountId: mode === "PAY_NOW" ? financialAccountId || null : null,
          paymentMethod: mode === "PAY_NOW" ? paymentMethod : null,
          expenseDate,
          subtotal: Number(subtotal),
          taxAmount: Number(taxAmount || 0),
          description,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to record expense.");
        return;
      }
      setCreateOpen(false);
      setVendorName("");
      setSubtotal("");
      setTaxAmount("0");
      setDescription("");
      await refreshExpenses();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePostDraft(id: string) {
    setError(null);
    const res = await fetch(`/api/expenses/${id}/post`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Failed to post draft expense.");
      return;
    }
    await refreshExpenses();
    router.refresh();
  }

  async function handlePayExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/expenses/${payTarget.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(payAmount),
          financialAccountId: payAccountId || null,
          paymentMethod: payMethod,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to record payment.");
        return;
      }
      setPayTarget(null);
      await refreshExpenses();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVoidExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/expenses/${voidTarget.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to void expense.");
        return;
      }
      setVoidTarget(null);
      setVoidReason("");
      await refreshExpenses();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses & Operating Spend"
        description={`Categorized operating expenses, accrued vendor costs, and GL-posted disbursements for ${data.company.name}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/expenses/export"
              download="expenses.csv"
              className={buttonVariants({ variant: "outline" })}
            >
              <Download className="mr-2 size-4" />
              Export CSV
            </a>
            {canPost && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="mr-2 size-4" />
                Record Expense
              </Button>
            )}
          </div>
        }
      />

      {error && (
        <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-4 py-2 text-sm">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <div className="text-muted-foreground text-xs">Posted Expenses</div>
            <div className="mt-1 font-mono text-2xl font-bold">
              {formatAccountingMoney(data.summary.totalPostedAmount, currency)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="text-muted-foreground text-xs">Paid Total</div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-700">
              {formatAccountingMoney(data.summary.totalPaidAmount, currency)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="text-muted-foreground text-xs">Unpaid Accrued AP</div>
            <div className="mt-1 font-mono text-2xl font-bold text-amber-700">
              {formatAccountingMoney(data.summary.totalOutstandingAmount, currency)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="text-muted-foreground text-xs">Recoverable Input Tax</div>
            <div className="mt-1 font-mono text-2xl font-bold">
              {formatAccountingMoney(data.summary.totalTaxAmount, currency)}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") refreshExpenses(statusFilter, search);
                }}
                placeholder="Search expense #, vendor, or description..."
                className="pl-9"
              />
            </div>
            <select
              aria-label="Filter expenses by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                refreshExpenses(e.target.value, search);
              }}
              className="border-input bg-background h-9 rounded-md border px-3 text-sm"
            >
              <option value="ALL">All Statuses</option>
              <option value="OPEN">Open / Unpaid</option>
              <option value="PAID">Paid</option>
              <option value="POSTED">Posted (Accrued)</option>
              <option value="PARTIAL">Partially Paid</option>
              <option value="DRAFT">Draft</option>
              <option value="VOID">Void</option>
            </select>
            <Button variant="secondary" onClick={() => refreshExpenses()}>
              Apply
            </Button>
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Expense #</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Vendor / Payee</TableHead>
                  <TableHead>GL Category</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Journal</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Balance Due</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-muted-foreground py-8 text-center"
                    >
                      No expense records found.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.items.map((exp) => (
                    <TableRow key={exp.id}>
                      <TableCell className="font-mono font-semibold">
                        {exp.expenseNumber}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {formatShortIsoDate(exp.expenseDate)}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{exp.vendorName}</div>
                        <div className="text-muted-foreground max-w-xs truncate text-xs">
                          {exp.description}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {exp.expenseAccountCode} {exp.expenseAccountName}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={toBusinessStatus(exp.status)} />
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {exp.journalEntryId ? (
                          <Link
                            href={`/accounting/journals/${exp.journalEntryId}`}
                            className="text-primary hover:underline"
                          >
                            {exp.journalEntryNumber}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatAccountingMoney(exp.totalAmount, exp.currency)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAccountingMoney(exp.balanceDue, exp.currency)}
                      </TableCell>
                      <TableCell className="text-right">
                        {canPost && (
                          <div className="flex justify-end gap-1">
                            {exp.status === "DRAFT" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handlePostDraft(exp.id)}
                              >
                                <CheckCircle2 className="mr-1 size-3.5" />
                                Post
                              </Button>
                            )}
                            {(exp.status === "POSTED" || exp.status === "PARTIAL") && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setPayTarget(exp);
                                  setPayAmount(String(exp.balanceDue));
                                }}
                              >
                                <CreditCard className="mr-1 size-3.5" />
                                Pay
                              </Button>
                            )}
                            {exp.status !== "VOID" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setVoidTarget(exp)}
                                title="Void expense"
                              >
                                <Ban className="text-destructive size-3.5" />
                              </Button>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Operating Expense</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateExpense} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="exp-date">Date</Label>
                <Input
                  id="exp-date"
                  type="date"
                  required
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="exp-branch">Branch</Label>
                <select
                  id="exp-branch"
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                >
                  {data.metadata.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} - {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="exp-supplier">Linked Supplier (Optional)</Label>
                <select
                  id="exp-supplier"
                  value={supplierId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSupplierId(id);
                    const hit = data.metadata.suppliers.find((s) => s.id === id);
                    if (hit && !vendorName.trim()) setVendorName(hit.name);
                  }}
                  className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                >
                  <option value="">None / Ad-hoc Vendor</option>
                  {data.metadata.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="exp-vendor">Vendor / Payee Name</Label>
                <Input
                  id="exp-vendor"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. City Electric Utility"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="exp-cat">Expense / Asset Account</Label>
              <select
                id="exp-cat"
                value={expenseAccountId}
                onChange={(e) => setExpenseAccountId(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                {data.metadata.expenseAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} - {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="exp-sub">Subtotal ({currency})</Label>
                <Input
                  id="exp-sub"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={subtotal}
                  onChange={(e) => setSubtotal(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="exp-tax">Tax ({currency})</Label>
                <Input
                  id="exp-tax"
                  type="number"
                  step="0.01"
                  min="0"
                  value={taxAmount}
                  onChange={(e) => setTaxAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="exp-mode">Posting Mode</Label>
                <select
                  id="exp-mode"
                  value={mode}
                  onChange={(e) =>
                    setMode(e.target.value as "PAY_NOW" | "ACCRUE" | "DRAFT")
                  }
                  className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                >
                  <option value="PAY_NOW">Pay Now</option>
                  <option value="ACCRUE">Accrue to AP</option>
                  <option value="DRAFT">Save Draft</option>
                </select>
              </div>
            </div>
            {mode === "PAY_NOW" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="exp-fin">Paid From Account</Label>
                  <select
                    id="exp-fin"
                    value={financialAccountId}
                    onChange={(e) => setFinancialAccountId(e.target.value)}
                    className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                  >
                    {data.metadata.financialAccounts.map((fa) => (
                      <option key={fa.id} value={fa.id}>
                        {fa.code} - {fa.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="exp-pm">Payment Method</Label>
                  <select
                    id="exp-pm"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                  >
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CARD">Card</option>
                    <option value="CASH">Cash</option>
                    <option value="CHECK">Check</option>
                  </select>
                </div>
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="exp-desc">Description</Label>
              <Input
                id="exp-desc"
                required
                minLength={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe business purpose..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Expense"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(payTarget)} onOpenChange={(o) => !o && setPayTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Payment for {payTarget?.expenseNumber}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handlePayExpense} className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="ep-amt">Amount ({currency})</Label>
              <Input
                id="ep-amt"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ep-acc">Pay From Cash / Bank</Label>
              <select
                id="ep-acc"
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                {data.metadata.financialAccounts.map((fa) => (
                  <option key={fa.id} value={fa.id}>
                    {fa.code} - {fa.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ep-pm">Method</Label>
              <select
                id="ep-pm"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CARD">Card</option>
                <option value="CASH">Cash</option>
                <option value="CHECK">Check</option>
              </select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPayTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Posting..." : "Post Payment"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(voidTarget)} onOpenChange={(o) => !o && setVoidTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Void Expense {voidTarget?.expenseNumber}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleVoidExpense} className="space-y-4">
            <p className="text-muted-foreground text-sm">
              Voiding posts full reversal journal entries for the expense and any linked
              payments.
            </p>
            <div className="space-y-1">
              <Label htmlFor="ev-reason">Void Reason</Label>
              <Input
                id="ev-reason"
                required
                minLength={3}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Reason for voiding..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setVoidTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={submitting}>
                {submitting ? "Voiding..." : "Confirm Void"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

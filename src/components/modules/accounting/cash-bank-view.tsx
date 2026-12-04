"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { AccountingSubnav } from "@/components/modules/accounting/accounting-subnav";
import {
  formatAccountingMoney,
  formatShortIsoDate,
  SOURCE_TYPE_LABELS,
} from "@/components/modules/accounting/accounting-ui.shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

export interface CashBankData {
  company: { id: string; name: string; currency: string };
  accounts: Array<{
    id: string;
    code: string;
    name: string;
    accountType: string;
    bankName: string | null;
    accountNumberLast4: string | null;
    currency: string;
    isDefault: boolean;
    isActive: boolean;
    ledgerAccountId: string;
    ledgerAccountCode: string;
    bookBalance: number;
  }>;
  transfers: Array<{
    id: string;
    transferNumber: string;
    transferDate: string;
    amount: number;
    currency: string;
    fromAccountName: string;
    toAccountName: string;
    journalEntryId: string | null;
    journalEntryNumber: string | null;
    notes: string | null;
  }>;
  recentRegister: Array<{
    id: string;
    journalEntryId: string;
    entryNumber: string;
    entryDate: string;
    sourceType: string;
    description: string;
    ledgerAccountCode: string;
    ledgerAccountName: string;
    debit: number;
    credit: number;
    netCashImpact: number;
  }>;
  summary: {
    totalCashAndBank: number;
    totalPhysicalCash: number;
    totalBankAndClearing: number;
  };
}

export function CashBankView({
  initialData,
  canPost,
  canManage,
}: {
  initialData: CashBankData;
  canPost: boolean;
  canManage: boolean;
}) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [accountOpen, setAccountOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // New Account form
  const [accCode, setAccCode] = useState("");
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState("BANK");
  const [bankName, setBankName] = useState("");
  const [last4, setLast4] = useState("");

  // Transfer form
  const activeAccounts = data.accounts.filter((a) => a.isActive);
  const [fromId, setFromId] = useState(activeAccounts[0]?.id ?? "");
  const [toId, setToId] = useState(activeAccounts[1]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [transferDate, setTransferDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");

  async function refresh() {
    const res = await fetch("/api/accounting/financial-accounts");
    if (res.ok) {
      setData(await res.json());
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/accounting/financial-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: accCode,
          name: accName,
          accountType: accType,
          bankName: bankName.trim() || null,
          accountNumberLast4: last4.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to create account.");
        return;
      }
      setAccountOpen(false);
      setAccCode("");
      setAccName("");
      setBankName("");
      setLast4("");
      await refresh();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/accounting/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromFinancialAccountId: fromId,
          toFinancialAccountId: toId,
          amount: Number(amount),
          transferDate,
          notes: notes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to post cash transfer.");
        return;
      }
      setTransferOpen(false);
      setAmount("");
      setNotes("");
      await refresh();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  const currency = data.company.currency;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cash & Bank Accounts"
        description={`Live GL-backed treasury balances, inter-account transfers, and cash register activity for ${data.company.name}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            {canPost && activeAccounts.length >= 2 && (
              <Button variant="outline" onClick={() => setTransferOpen(true)}>
                <ArrowLeftRight className="mr-2 size-4" />
                Transfer Funds
              </Button>
            )}
            {canManage && (
              <Button onClick={() => setAccountOpen(true)}>
                <Plus className="mr-2 size-4" />
                Add Cash/Bank Account
              </Button>
            )}
          </div>
        }
      />

      <AccountingSubnav />

      <div className="grid gap-4 md:grid-cols-3">
        {data.accounts.map((acc) => (
          <Card key={acc.id}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground font-mono text-xs">
                  {acc.code} &bull; GL {acc.ledgerAccountCode}
                </span>
                <StatusBadge status={acc.isActive ? "active" : "inactive"} />
              </div>
              <CardTitle className="text-base">{acc.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="font-mono text-2xl font-bold">
                {formatAccountingMoney(acc.bookBalance, acc.currency)}
              </div>
              <p className="text-muted-foreground mt-1 text-xs">
                {acc.accountType.replaceAll("_", " ")}
                {acc.bankName ? ` · ${acc.bankName}` : ""}
                {acc.accountNumberLast4 ? ` · ••••${acc.accountNumberLast4}` : ""}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Cash &amp; Bank Register</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Entry #</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Source / Memo</TableHead>
                  <TableHead className="text-right">Inflow</TableHead>
                  <TableHead className="text-right">Outflow</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recentRegister.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-muted-foreground text-xs">
                      {formatShortIsoDate(row.entryDate)}
                    </TableCell>
                    <TableCell className="font-mono text-xs font-semibold">
                      <Link
                        href={`/accounting/journals/${row.journalEntryId}`}
                        className="text-primary hover:underline"
                      >
                        {row.entryNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">
                      {row.ledgerAccountCode} {row.ledgerAccountName}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">{row.description}</div>
                      <Badge variant="outline" className="mt-0.5 text-[10px]">
                        {SOURCE_TYPE_LABELS[row.sourceType] ?? row.sourceType}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-emerald-700">
                      {row.debit > 0 ? formatAccountingMoney(row.debit, currency) : "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono text-rose-700">
                      {row.credit > 0 ? formatAccountingMoney(row.credit, currency) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={accountOpen} onOpenChange={setAccountOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Cash or Bank Account</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateAccount} className="space-y-4">
            {error && <div className="text-destructive text-sm">{error}</div>}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="fa-code">Code</Label>
                <Input
                  id="fa-code"
                  required
                  placeholder="BANK-02"
                  value={accCode}
                  onChange={(e) => setAccCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fa-type">Type</Label>
                <select
                  id="fa-type"
                  value={accType}
                  onChange={(e) => setAccType(e.target.value)}
                  className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                >
                  <option value="BANK">Bank</option>
                  <option value="CASH">Petty Cash</option>
                  <option value="CARD_CLEARING">Card Clearing</option>
                  <option value="MOBILE_WALLET">Mobile Wallet</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fa-name">Account Name</Label>
              <Input
                id="fa-name"
                required
                placeholder="Reserve Savings Checking"
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="fa-bank">Bank Name</Label>
                <Input
                  id="fa-bank"
                  placeholder="Optional"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fa-last4">Last 4 Digits</Label>
                <Input
                  id="fa-last4"
                  maxLength={4}
                  placeholder="4821"
                  value={last4}
                  onChange={(e) => setLast4(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAccountOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating..." : "Create Account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Inter-Account Cash Transfer</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleTransfer} className="space-y-4">
            {error && <div className="text-destructive text-sm">{error}</div>}
            <div className="space-y-1.5">
              <Label htmlFor="trf-from">From Account</Label>
              <select
                id="trf-from"
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} - {a.name} (
                    {formatAccountingMoney(a.bookBalance, a.currency)})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trf-to">To Account</Label>
              <select
                id="trf-to"
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} - {a.name} (
                    {formatAccountingMoney(a.bookBalance, a.currency)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="trf-amt">Amount ({currency})</Label>
                <Input
                  id="trf-amt"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="trf-date">Date</Label>
                <Input
                  id="trf-date"
                  type="date"
                  required
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trf-notes">Memo</Label>
              <Input
                id="trf-notes"
                placeholder="Optional transfer notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setTransferOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Posting..." : "Post Transfer"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

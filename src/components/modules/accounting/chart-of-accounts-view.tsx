"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search, ExternalLink, Lock } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { AccountingSubnav } from "@/components/modules/accounting/accounting-subnav";
import {
  ACCOUNT_TYPE_LABELS,
  formatAccountingMoney,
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

export interface ChartOfAccountsRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  type: string;
  subType: string;
  normalBalance: string;
  cashFlowCategory: string;
  isSystem: boolean;
  allowDirectPosting: boolean;
  isActive: boolean;
  balance: number;
  debitTotal: number;
  creditTotal: number;
  entryCount: number;
}

const SUB_TYPES_BY_TYPE: Record<string, string[]> = {
  ASSET: [
    "CASH",
    "BANK",
    "ACCOUNTS_RECEIVABLE",
    "INVENTORY",
    "OTHER_CURRENT_ASSET",
    "FIXED_ASSET",
  ],
  LIABILITY: [
    "ACCOUNTS_PAYABLE",
    "GRNI_ACCRUED",
    "TAX_PAYABLE",
    "OTHER_CURRENT_LIABILITY",
    "LONG_TERM_LIABILITY",
  ],
  EQUITY: ["OWNERS_EQUITY", "RETAINED_EARNINGS", "OPENING_BALANCE_EQUITY"],
  REVENUE: ["OPERATING_REVENUE", "OTHER_INCOME"],
  EXPENSE: ["COGS", "OPERATING_EXPENSE", "OTHER_EXPENSE"],
};

export function ChartOfAccountsView({
  company,
  initialAccounts,
  canManage,
}: {
  company: { id: string; name: string; currency: string };
  initialAccounts: ChartOfAccountsRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [accounts, setAccounts] = useState(initialAccounts);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState("EXPENSE");
  const [subType, setSubType] = useState("OPERATING_EXPENSE");
  const [description, setDescription] = useState("");

  const filtered = accounts.filter((acc) => {
    if (typeFilter !== "ALL" && acc.type !== typeFilter) return false;
    if (statusFilter === "ACTIVE" && !acc.isActive) return false;
    if (statusFilter === "INACTIVE" && acc.isActive) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        acc.code.toLowerCase().includes(q) ||
        acc.name.toLowerCase().includes(q) ||
        (acc.description ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function refreshAccounts() {
    const res = await fetch("/api/accounting/accounts");
    if (res.ok) {
      const data = await res.json();
      setAccounts(data.accounts);
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/accounting/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          name,
          type,
          subType,
          description: description.trim() || null,
          allowDirectPosting: true,
          isActive: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to create ledger account.");
        return;
      }
      setDialogOpen(false);
      setCode("");
      setName("");
      setDescription("");
      await refreshAccounts();
      router.refresh();
    } catch {
      setError("Network error creating account.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chart of Accounts"
        description={`Structured general ledger accounts for ${company.name} (${company.currency}).`}
        actions={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="mr-2 size-4" />
              New Account
            </Button>
          ) : null
        }
      />

      <AccountingSubnav />

      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, account name, or description..."
                className="pl-9"
              />
            </div>
            <select
              aria-label="Filter by account type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="border-input bg-background h-9 rounded-md border px-3 text-sm"
            >
              <option value="ALL">All Types</option>
              <option value="ASSET">Asset</option>
              <option value="LIABILITY">Liability</option>
              <option value="EQUITY">Equity</option>
              <option value="REVENUE">Revenue</option>
              <option value="EXPENSE">Expense</option>
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border-input bg-background h-9 rounded-md border px-3 text-sm"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </select>
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Account Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Normal</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Entries</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead className="text-right">Ledger</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="text-muted-foreground py-8 text-center"
                    >
                      No matching accounts found.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((acc) => (
                    <TableRow key={acc.id}>
                      <TableCell className="font-mono font-semibold">
                        {acc.code}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{acc.name}</span>
                          {acc.isSystem && (
                            <Badge variant="secondary" className="text-[11px]">
                              System
                            </Badge>
                          )}
                          {!acc.allowDirectPosting && (
                            <span
                              title="Control account (system-managed postings only)"
                              className="text-muted-foreground inline-flex items-center gap-0.5 text-xs"
                            >
                              <Lock className="size-3" /> Control
                            </span>
                          )}
                        </div>
                        {acc.description && (
                          <p className="text-muted-foreground text-xs">
                            {acc.description}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>{ACCOUNT_TYPE_LABELS[acc.type] ?? acc.type}</TableCell>
                      <TableCell className="text-muted-foreground text-xs font-medium">
                        {acc.normalBalance}
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          status={toBusinessStatus(acc.isActive ? "active" : "inactive")}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {acc.entryCount}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatAccountingMoney(acc.balance, company.currency)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={`/accounting/ledger?accountId=${acc.id}`}
                          className={buttonVariants({ variant: "ghost", size: "sm" })}
                        >
                          <ExternalLink className="size-3.5" />
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Ledger Account</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateAccount} className="space-y-4">
            {error && (
              <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
                {error}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="coa-code">Account Code</Label>
                <Input
                  id="coa-code"
                  required
                  placeholder="e.g. 6450"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="coa-type">Account Type</Label>
                <select
                  id="coa-type"
                  value={type}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setType(nextType);
                    setSubType(SUB_TYPES_BY_TYPE[nextType]?.[0] ?? "OPERATING_EXPENSE");
                  }}
                  className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                >
                  <option value="ASSET">Asset</option>
                  <option value="LIABILITY">Liability</option>
                  <option value="EQUITY">Equity</option>
                  <option value="REVENUE">Revenue</option>
                  <option value="EXPENSE">Expense</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="coa-subtype">Classification</Label>
              <select
                id="coa-subtype"
                value={subType}
                onChange={(e) => setSubType(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                {(SUB_TYPES_BY_TYPE[type] ?? []).map((st) => (
                  <option key={st} value={st}>
                    {st.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="coa-name">Account Name</Label>
              <Input
                id="coa-name"
                required
                placeholder="e.g. Equipment Maintenance"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="coa-desc">Description</Label>
              <Input
                id="coa-desc"
                placeholder="Optional accounting policy notes"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Create Account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

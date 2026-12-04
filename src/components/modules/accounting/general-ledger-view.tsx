"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Search } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { AccountingSubnav } from "@/components/modules/accounting/accounting-subnav";
import {
  formatAccountingMoney,
  formatShortIsoDate,
  SOURCE_TYPE_LABELS,
} from "@/components/modules/accounting/accounting-ui.shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface GeneralLedgerResult {
  company: { id: string; name: string; currency: string };
  selectedAccount: {
    id: string;
    code: string;
    name: string;
    type: string;
    normalBalance: string;
  } | null;
  lines: Array<{
    id: string;
    journalEntryId: string;
    entryNumber: string;
    entryDate: string;
    sourceType: string;
    reference: string | null;
    description: string;
    accountId: string;
    accountCode: string;
    accountName: string;
    branchName: string | null;
    counterpartyName: string | null;
    debit: number;
    credit: number;
    runningBalance: number | null;
  }>;
  summary: {
    openingBalance: number;
    periodDebit: number;
    periodCredit: number;
    closingBalance: number | null;
  };
}

export function GeneralLedgerView({
  initialData,
  accounts,
  initialAccountId,
  initialDateFrom,
  initialDateTo,
}: {
  initialData: GeneralLedgerResult;
  accounts: Array<{ id: string; code: string; name: string }>;
  initialAccountId?: string;
  initialDateFrom?: string;
  initialDateTo?: string;
}) {
  const [data, setData] = useState(initialData);
  const [accountId, setAccountId] = useState(initialAccountId ?? "");
  const [dateFrom, setDateFrom] = useState(initialDateFrom ?? "");
  const [dateTo, setDateTo] = useState(initialDateTo ?? "");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  function buildParams(next?: {
    accountId?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
  }) {
    const qs = new URLSearchParams();
    const acc = next?.accountId ?? accountId;
    const df = next?.dateFrom ?? dateFrom;
    const dt = next?.dateTo ?? dateTo;
    const q = next?.search ?? search;
    if (acc) qs.set("accountId", acc);
    if (df) qs.set("dateFrom", df);
    if (dt) qs.set("dateTo", dt);
    if (q.trim()) qs.set("search", q.trim());
    return qs;
  }

  async function refresh(next?: {
    accountId?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
  }) {
    setLoading(true);
    try {
      const qs = buildParams(next);
      qs.set("pageSize", "100");
      const res = await fetch(`/api/accounting/ledger?${qs.toString()}`);
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }

  const exportUrl = `/api/accounting/ledger/export?${buildParams().toString()}`;
  const currency = data.company.currency;

  return (
    <div className="space-y-6">
      <PageHeader
        title="General Ledger"
        description={`Chronological posted ledger transactions and running account balances for ${data.company.name}.`}
        actions={
          <a href={exportUrl} className={buttonVariants({ variant: "outline" })}>
            <Download className="mr-2 size-4" />
            Export CSV
          </a>
        }
      />

      <AccountingSubnav />

      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <select
              aria-label="Select ledger account"
              value={accountId}
              onChange={(e) => {
                setAccountId(e.target.value);
                refresh({ accountId: e.target.value });
              }}
              className="border-input bg-background h-9 min-w-[240px] rounded-md border px-3 text-sm"
            >
              <option value="">All Accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} &mdash; {a.name}
                </option>
              ))}
            </select>
            <div className="relative min-w-[180px] flex-1">
              <Search className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search entry #, reference, memo..."
                className="pl-9"
              />
            </div>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-36"
            />
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-36"
            />
            <Button variant="secondary" onClick={() => refresh()} disabled={loading}>
              {loading ? "Loading..." : "Apply"}
            </Button>
          </div>

          {data.selectedAccount && (
            <div className="bg-muted/30 mb-4 grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-4">
              <div>
                <div className="text-muted-foreground text-xs">Account</div>
                <div className="font-semibold">
                  {data.selectedAccount.code} {data.selectedAccount.name}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground text-xs">Opening Balance</div>
                <div className="font-mono font-semibold">
                  {formatAccountingMoney(data.summary.openingBalance, currency)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground text-xs">
                  Period Debits / Credits
                </div>
                <div className="font-mono font-medium">
                  {formatAccountingMoney(data.summary.periodDebit, currency)} /{" "}
                  {formatAccountingMoney(data.summary.periodCredit, currency)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground text-xs">Closing Balance</div>
                <div className="font-mono font-bold">
                  {formatAccountingMoney(data.summary.closingBalance ?? 0, currency)}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Entry #</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Source / Memo</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                  {data.selectedAccount && (
                    <TableHead className="text-right">Balance</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.lines.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={data.selectedAccount ? 7 : 6}
                      className="text-muted-foreground py-8 text-center"
                    >
                      No ledger lines found for the selected filter.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell className="text-muted-foreground text-xs">
                        {formatShortIsoDate(line.entryDate)}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-semibold">
                        <Link
                          href={`/accounting/journals/${line.journalEntryId}`}
                          className="text-primary hover:underline"
                        >
                          {line.entryNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs">
                        {line.accountCode} {line.accountName}
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <div className="truncate text-sm">{line.description}</div>
                        <div className="text-muted-foreground text-xs">
                          {SOURCE_TYPE_LABELS[line.sourceType] ?? line.sourceType}
                          {line.counterpartyName ? ` · ${line.counterpartyName}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {line.debit > 0
                          ? formatAccountingMoney(line.debit, currency)
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {line.credit > 0
                          ? formatAccountingMoney(line.credit, currency)
                          : "—"}
                      </TableCell>
                      {data.selectedAccount && (
                        <TableCell className="text-right font-mono font-semibold">
                          {line.runningBalance !== null
                            ? formatAccountingMoney(line.runningBalance, currency)
                            : "—"}
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

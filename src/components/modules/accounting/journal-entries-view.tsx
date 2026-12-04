"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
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

export interface JournalEntryListItem {
  id: string;
  entryNumber: string;
  entryDate: string;
  status: string;
  sourceType: string;
  reference: string | null;
  description: string;
  currency: string;
  totalDebit: number;
  totalCredit: number;
  lineCount: number;
  branchName: string | null;
  periodName: string;
  reversalOfId: string | null;
  reversalOfNumber: string | null;
  reversedById: string | null;
  reversedByNumber: string | null;
}

export function JournalEntriesView({
  company,
  initialItems,
  canPost,
}: {
  company: { id: string; name: string; currency: string };
  initialItems: JournalEntryListItem[];
  canPost: boolean;
}) {
  const [items, setItems] = useState(initialItems);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [sourceType, setSourceType] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(false);

  async function applyFilters(overrides?: {
    search?: string;
    status?: string;
    sourceType?: string;
    dateFrom?: string;
    dateTo?: string;
  }) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      const s = overrides?.search ?? search;
      const st = overrides?.status ?? status;
      const src = overrides?.sourceType ?? sourceType;
      const df = overrides?.dateFrom ?? dateFrom;
      const dt = overrides?.dateTo ?? dateTo;
      if (s.trim()) qs.set("search", s.trim());
      if (st !== "ALL") qs.set("status", st);
      if (src !== "ALL") qs.set("sourceType", src);
      if (df) qs.set("dateFrom", df);
      if (dt) qs.set("dateTo", dt);
      qs.set("pageSize", "50");

      const res = await fetch(`/api/accounting/journals?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setItems(json.items);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Double-Entry Journal Entries"
        description={`Immutable posted entries, automated operational postings, and reversal audit trail for ${company.name}.`}
        actions={
          canPost ? (
            <Link
              href="/accounting/journals/new"
              className={buttonVariants({ variant: "default" })}
            >
              <Plus className="mr-2 size-4" />
              New Journal Entry
            </Link>
          ) : null
        }
      />

      <AccountingSubnav />

      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyFilters();
                }}
                placeholder="Search entry #, reference, or description..."
                className="pl-9"
              />
            </div>
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                applyFilters({ status: e.target.value });
              }}
              className="border-input bg-background h-9 rounded-md border px-3 text-sm"
            >
              <option value="ALL">All Statuses</option>
              <option value="POSTED">Posted</option>
              <option value="DRAFT">Draft</option>
            </select>
            <select
              aria-label="Filter by source"
              value={sourceType}
              onChange={(e) => {
                setSourceType(e.target.value);
                applyFilters({ sourceType: e.target.value });
              }}
              className="border-input bg-background h-9 rounded-md border px-3 text-sm"
            >
              <option value="ALL">All Sources</option>
              {Object.entries(SOURCE_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <Input
              type="date"
              aria-label="Date from"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-36"
            />
            <Input
              type="date"
              aria-label="Date to"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-36"
            />
            <Button variant="secondary" onClick={() => applyFilters()} disabled={loading}>
              {loading ? "Filtering..." : "Apply"}
            </Button>
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Entry #</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Debit / Credit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="text-muted-foreground py-8 text-center"
                    >
                      No journal entries match your filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((je) => (
                    <TableRow key={je.id}>
                      <TableCell className="font-mono font-semibold">
                        <Link
                          href={`/accounting/journals/${je.id}`}
                          className="text-primary hover:underline"
                        >
                          {je.entryNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {formatShortIsoDate(je.entryDate)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {SOURCE_TYPE_LABELS[je.sourceType] ?? je.sourceType}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <div className="truncate text-sm">{je.description}</div>
                        {je.reversedByNumber && (
                          <div className="text-xs text-amber-600">
                            Reversed by {je.reversedByNumber}
                          </div>
                        )}
                        {je.reversalOfNumber && (
                          <div className="text-muted-foreground text-xs">
                            Reversal of {je.reversalOfNumber}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{je.periodName}</TableCell>
                      <TableCell>
                        <StatusBadge
                          status={toBusinessStatus(
                            je.reversedById ? "reversed" : je.status
                          )}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatAccountingMoney(je.totalDebit, je.currency)}
                      </TableCell>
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

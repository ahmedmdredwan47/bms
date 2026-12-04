"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Lock, RotateCcw, CheckSquare } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { AccountingSubnav } from "@/components/modules/accounting/accounting-subnav";
import {
  formatShortIsoDate,
  toBusinessStatus,
} from "@/components/modules/accounting/accounting-ui.shared";
import { Button } from "@/components/ui/button";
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

export interface PeriodItem {
  id: string;
  name: string;
  fiscalYear: number;
  periodNumber: number;
  startDate: string;
  endDate: string;
  status: string;
  postedEntriesCount: number;
  draftEntriesCount: number;
  closedAt: string | null;
  closedByName: string | null;
  closingEntryNumber: string | null;
}

export function AccountingPeriodsView({
  company,
  initialPeriods,
  canManage,
}: {
  company: { id: string; name: string; currency: string; fiscalYearStartMonth: number };
  initialPeriods: PeriodItem[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [periods, setPeriods] = useState(initialPeriods);
  const [fiscalYear, setFiscalYear] = useState(String(new Date().getUTCFullYear()));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closeToRetained, setCloseToRetained] = useState(false);

  async function refresh() {
    const res = await fetch("/api/accounting/periods");
    if (res.ok) {
      const json = await res.json();
      setPeriods(json.periods);
    }
  }

  async function handleGenerateYear() {
    setError(null);
    setBusyId("generate");
    try {
      const res = await fetch("/api/accounting/periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fiscalYear: Number(fiscalYear) }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to generate periods.");
        return;
      }
      await refresh();
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleTransition(periodId: string, action: "CLOSE" | "REOPEN" | "LOCK") {
    setError(null);
    setBusyId(periodId);
    try {
      const res = await fetch(`/api/accounting/periods/${periodId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          closeYearEndToRetainedEarnings: action === "CLOSE" ? closeToRetained : false,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? `Failed to ${action.toLowerCase()} period.`);
        return;
      }
      await refresh();
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting Periods"
        description={`Control open, closed, and permanently locked fiscal periods for ${company.name} (Fiscal year starts month ${company.fiscalYearStartMonth}).`}
        actions={
          canManage ? (
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={2000}
                max={2100}
                value={fiscalYear}
                onChange={(e) => setFiscalYear(e.target.value)}
                className="w-24"
              />
              <Button onClick={handleGenerateYear} disabled={busyId === "generate"}>
                <CalendarPlus className="mr-2 size-4" />
                Generate Year
              </Button>
            </div>
          ) : null
        }
      />

      <AccountingSubnav />

      {error && (
        <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-4 py-2.5 text-sm">
          {error}
        </div>
      )}

      {canManage && (
        <label className="text-muted-foreground flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={closeToRetained}
            onChange={(e) => setCloseToRetained(e.target.checked)}
            className="border-input size-4 rounded"
          />
          When closing a period, sweep unclosed FY Revenue &amp; Expenses into Retained
          Earnings (3200)
        </label>
      )}

      <Card>
        <CardContent className="pt-6">
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead>Fiscal Year</TableHead>
                  <TableHead>Date Range</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Posted / Draft</TableHead>
                  <TableHead>Closing Info</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {periods.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell className="font-mono text-xs">
                      FY {p.fiscalYear} &bull; P{String(p.periodNumber).padStart(2, "0")}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {formatShortIsoDate(p.startDate)} to {formatShortIsoDate(p.endDate)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={toBusinessStatus(p.status)} />
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {p.postedEntriesCount} / {p.draftEntriesCount}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {p.closedAt
                        ? `Closed ${formatShortIsoDate(p.closedAt)}${p.closingEntryNumber ? ` (${p.closingEntryNumber})` : ""}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {canManage && (
                        <div className="flex justify-end gap-1.5">
                          {p.status === "OPEN" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === p.id}
                              onClick={() => handleTransition(p.id, "CLOSE")}
                            >
                              <CheckSquare className="mr-1 size-3.5" />
                              Close
                            </Button>
                          )}
                          {p.status === "CLOSED" && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId === p.id}
                                onClick={() => handleTransition(p.id, "REOPEN")}
                              >
                                <RotateCcw className="mr-1 size-3.5" />
                                Reopen
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={busyId === p.id}
                                onClick={() => handleTransition(p.id, "LOCK")}
                              >
                                <Lock className="mr-1 size-3.5" />
                                Lock
                              </Button>
                            </>
                          )}
                          {p.status === "LOCKED" && (
                            <span className="text-muted-foreground text-xs">
                              Immutable
                            </span>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

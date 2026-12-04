"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Printer, CheckCircle2, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { AccountingSubnav } from "@/components/modules/accounting/accounting-subnav";
import { formatAccountingMoney } from "@/components/modules/accounting/accounting-ui.shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface FinancialReportsBundle {
  company: { id: string; name: string; currency: string };
  profitLoss: {
    filters: { dateFrom: string; dateTo: string };
    sections: {
      operatingRevenue: Array<{
        accountId: string;
        code: string;
        name: string;
        amount: number;
      }>;
      cogs: Array<{ accountId: string; code: string; name: string; amount: number }>;
      operatingExpenses: Array<{
        accountId: string;
        code: string;
        name: string;
        amount: number;
      }>;
      otherIncome: Array<{
        accountId: string;
        code: string;
        name: string;
        amount: number;
      }>;
      otherExpenses: Array<{
        accountId: string;
        code: string;
        name: string;
        amount: number;
      }>;
    };
    summary: {
      operatingRevenue: number;
      cogs: number;
      grossProfit: number;
      grossMarginPct: number;
      operatingExpenses: number;
      operatingIncome: number;
      netProfit: number;
      netMarginPct: number;
    };
  };
  balanceSheet: {
    filters: { asOfDate: string };
    assets: {
      currentAssets: Array<{
        accountId: string;
        code: string;
        name: string;
        amount: number;
      }>;
      fixedAssets: Array<{
        accountId: string;
        code: string;
        name: string;
        amount: number;
      }>;
      totalCurrentAssets: number;
      totalFixedAssets: number;
      totalAssets: number;
    };
    liabilities: {
      currentLiabilities: Array<{
        accountId: string;
        code: string;
        name: string;
        amount: number;
      }>;
      longTermLiabilities: Array<{
        accountId: string;
        code: string;
        name: string;
        amount: number;
      }>;
      totalLiabilities: number;
    };
    equity: {
      accounts: Array<{ accountId: string; code: string; name: string; amount: number }>;
      currentEarnings: number;
      totalEquity: number;
    };
    summary: {
      totalAssets: number;
      totalLiabilitiesAndEquity: number;
      isBalanced: boolean;
    };
  };
  trialBalance: {
    rows: Array<{
      accountId: string;
      code: string;
      name: string;
      type: string;
      periodDebit: number;
      periodCredit: number;
      endingDebit: number;
      endingCredit: number;
    }>;
    totals: {
      periodDebit: number;
      periodCredit: number;
      endingDebit: number;
      endingCredit: number;
      isBalanced: boolean;
    };
  };
  cashFlow: {
    filters: { dateFrom: string; dateTo: string };
    operating: {
      items: Array<{ accountId: string; code: string; name: string; amount: number }>;
      netCashFlow: number;
    };
    investing: {
      items: Array<{ accountId: string; code: string; name: string; amount: number }>;
      netCashFlow: number;
    };
    financing: {
      items: Array<{ accountId: string; code: string; name: string; amount: number }>;
      netCashFlow: number;
    };
    summary: {
      beginningCash: number;
      operatingNet: number;
      investingNet: number;
      financingNet: number;
      netCashChange: number;
      endingCash: number;
    };
  };
}

type ReportTab = "pnl" | "bs" | "tb" | "cf";

export function FinancialReportsView({
  initialBundle,
  showAccountingSubnav = true,
}: {
  initialBundle: FinancialReportsBundle;
  showAccountingSubnav?: boolean;
}) {
  const [tab, setTab] = useState<ReportTab>("pnl");
  const [dateFrom, setDateFrom] = useState(initialBundle.profitLoss.filters.dateFrom);
  const [dateTo, setDateTo] = useState(initialBundle.profitLoss.filters.dateTo);
  const [bundle, setBundle] = useState(initialBundle);
  const [loading, setLoading] = useState(false);

  const currency = bundle.company.currency;

  async function applyDateRange() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ dateFrom, dateTo, asOfDate: dateTo }).toString();
      const [pnlRes, bsRes, tbRes, cfRes] = await Promise.all([
        fetch(`/api/accounting/reports/profit-loss?${qs}`),
        fetch(
          `/api/accounting/reports/balance-sheet?asOfDate=${encodeURIComponent(dateTo)}`
        ),
        fetch(`/api/accounting/reports/trial-balance?${qs}`),
        fetch(`/api/accounting/reports/cash-flow?${qs}`),
      ]);
      if (pnlRes.ok && bsRes.ok && tbRes.ok && cfRes.ok) {
        const [profitLoss, balanceSheet, trialBalance, cashFlow] = await Promise.all([
          pnlRes.json(),
          bsRes.json(),
          tbRes.json(),
          cfRes.json(),
        ]);
        setBundle({
          company: bundle.company,
          profitLoss,
          balanceSheet,
          trialBalance,
          cashFlow,
        });
      }
    } finally {
      setLoading(false);
    }
  }

  const endpointByTab: Record<ReportTab, string> = {
    pnl: "profit-loss",
    bs: "balance-sheet",
    tb: "trial-balance",
    cf: "cash-flow",
  };
  const exportQuery =
    tab === "bs"
      ? `asOfDate=${encodeURIComponent(dateTo)}`
      : `dateFrom=${encodeURIComponent(dateFrom)}&dateTo=${encodeURIComponent(dateTo)}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Statements & Reports"
        description={`Real-time Profit & Loss, Balance Sheet, Trial Balance, and Cash Flow Statement derived from posted journal entries for ${bundle.company.name}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/accounting/reports/${endpointByTab[tab]}?format=csv&${exportQuery}`}
              className={buttonVariants({ variant: "outline" })}
            >
              <Download className="mr-2 size-4" />
              Export CSV
            </a>
            <a
              href={`/api/accounting/reports/${endpointByTab[tab]}?format=html&${exportQuery}`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "outline" })}
            >
              <Printer className="mr-2 size-4" />
              Printable Report
            </a>
          </div>
        }
      />

      {showAccountingSubnav && <AccountingSubnav />}

      <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
        <div className="flex flex-wrap gap-2">
          <Button
            variant={tab === "pnl" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("pnl")}
          >
            Profit &amp; Loss
          </Button>
          <Button
            variant={tab === "bs" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("bs")}
          >
            Balance Sheet
          </Button>
          <Button
            variant={tab === "tb" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("tb")}
          >
            Trial Balance
          </Button>
          <Button
            variant={tab === "cf" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("cf")}
          >
            Cash Flow
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            aria-label="Report start date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-36"
          />
          <Input
            type="date"
            aria-label="Report end date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-36"
          />
          <Button size="sm" onClick={applyDateRange} disabled={loading}>
            {loading ? "Updating..." : "Refresh"}
          </Button>
        </div>
      </div>

      {tab === "pnl" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Profit &amp; Loss Statement ({bundle.profitLoss.filters.dateFrom} to{" "}
              {bundle.profitLoss.filters.dateTo})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <StatementSection
              title="Operating Revenue"
              rows={bundle.profitLoss.sections.operatingRevenue}
              currency={currency}
              dateFrom={dateFrom}
              dateTo={dateTo}
            />
            <StatementSection
              title="Cost of Goods Sold"
              rows={bundle.profitLoss.sections.cogs}
              currency={currency}
              dateFrom={dateFrom}
              dateTo={dateTo}
            />
            <div className="flex justify-between border-y py-2 font-semibold">
              <span>Gross Profit ({bundle.profitLoss.summary.grossMarginPct}%)</span>
              <span className="font-mono">
                {formatAccountingMoney(bundle.profitLoss.summary.grossProfit, currency)}
              </span>
            </div>
            <StatementSection
              title="Operating Expenses"
              rows={bundle.profitLoss.sections.operatingExpenses}
              currency={currency}
              dateFrom={dateFrom}
              dateTo={dateTo}
            />
            <div className="bg-muted/40 flex justify-between rounded-md px-3 py-3 text-base font-bold">
              <span>Net Profit / (Loss) ({bundle.profitLoss.summary.netMarginPct}%)</span>
              <span className="font-mono">
                {formatAccountingMoney(bundle.profitLoss.summary.netProfit, currency)}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "bs" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              Balance Sheet (As of {bundle.balanceSheet.filters.asOfDate})
            </CardTitle>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium">
              {bundle.balanceSheet.summary.isBalanced ? (
                <>
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  Assets = Liabilities + Equity
                </>
              ) : (
                <>
                  <AlertTriangle className="size-4 text-amber-600" />
                  Out of balance
                </>
              )}
            </span>
          </CardHeader>
          <CardContent className="space-y-6">
            <StatementSection
              title="Current Assets"
              rows={bundle.balanceSheet.assets.currentAssets}
              currency={currency}
              dateTo={dateTo}
            />
            <StatementSection
              title="Fixed Assets"
              rows={bundle.balanceSheet.assets.fixedAssets}
              currency={currency}
              dateTo={dateTo}
            />
            <div className="flex justify-between border-y py-2 font-bold">
              <span>Total Assets</span>
              <span className="font-mono">
                {formatAccountingMoney(bundle.balanceSheet.summary.totalAssets, currency)}
              </span>
            </div>
            <StatementSection
              title="Current Liabilities"
              rows={bundle.balanceSheet.liabilities.currentLiabilities}
              currency={currency}
              dateTo={dateTo}
            />
            <StatementSection
              title="Long-Term Liabilities"
              rows={bundle.balanceSheet.liabilities.longTermLiabilities}
              currency={currency}
              dateTo={dateTo}
            />
            <StatementSection
              title="Equity"
              rows={[
                ...bundle.balanceSheet.equity.accounts,
                {
                  accountId: "",
                  code: "NET",
                  name: "Current Period Unclosed Earnings",
                  amount: bundle.balanceSheet.equity.currentEarnings,
                },
              ]}
              currency={currency}
              dateTo={dateTo}
            />
            <div className="bg-muted/40 flex justify-between rounded-md px-3 py-3 text-base font-bold">
              <span>Total Liabilities &amp; Equity</span>
              <span className="font-mono">
                {formatAccountingMoney(
                  bundle.balanceSheet.summary.totalLiabilitiesAndEquity,
                  currency
                )}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "tb" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Trial Balance</CardTitle>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium">
              {bundle.trialBalance.totals.isBalanced ? (
                <>
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  Debits Equal Credits
                </>
              ) : (
                <>
                  <AlertTriangle className="size-4 text-amber-600" />
                  Unbalanced
                </>
              )}
            </span>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Period Debit</TableHead>
                    <TableHead className="text-right">Period Credit</TableHead>
                    <TableHead className="text-right">Ending Debit</TableHead>
                    <TableHead className="text-right">Ending Credit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bundle.trialBalance.rows.map((r) => (
                    <TableRow key={r.accountId}>
                      <TableCell className="font-mono font-semibold">{r.code}</TableCell>
                      <TableCell>
                        <Link
                          href={`/accounting/ledger?accountId=${r.accountId}`}
                          className="text-primary hover:underline"
                        >
                          {r.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs">{r.type}</TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAccountingMoney(r.periodDebit, currency)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAccountingMoney(r.periodCredit, currency)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatAccountingMoney(r.endingDebit, currency)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatAccountingMoney(r.endingCredit, currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/40 font-bold">
                    <TableCell colSpan={3}>Totals</TableCell>
                    <TableCell className="text-right font-mono">
                      {formatAccountingMoney(
                        bundle.trialBalance.totals.periodDebit,
                        currency
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {formatAccountingMoney(
                        bundle.trialBalance.totals.periodCredit,
                        currency
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {formatAccountingMoney(
                        bundle.trialBalance.totals.endingDebit,
                        currency
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {formatAccountingMoney(
                        bundle.trialBalance.totals.endingCredit,
                        currency
                      )}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "cf" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Cash Flow Statement ({bundle.cashFlow.filters.dateFrom} to{" "}
              {bundle.cashFlow.filters.dateTo})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <StatementSection
              title="Operating Cash Flows"
              rows={bundle.cashFlow.operating.items}
              currency={currency}
              dateFrom={dateFrom}
              dateTo={dateTo}
            />
            <StatementSection
              title="Investing Cash Flows"
              rows={bundle.cashFlow.investing.items}
              currency={currency}
              dateFrom={dateFrom}
              dateTo={dateTo}
            />
            <StatementSection
              title="Financing Cash Flows"
              rows={bundle.cashFlow.financing.items}
              currency={currency}
              dateFrom={dateFrom}
              dateTo={dateTo}
            />
            <div className="bg-muted/40 grid gap-3 rounded-md p-4 text-sm sm:grid-cols-3">
              <div>
                <div className="text-muted-foreground text-xs">Beginning Cash</div>
                <div className="font-mono font-semibold">
                  {formatAccountingMoney(bundle.cashFlow.summary.beginningCash, currency)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground text-xs">Net Change in Cash</div>
                <div className="font-mono font-semibold">
                  {formatAccountingMoney(bundle.cashFlow.summary.netCashChange, currency)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground text-xs">Ending Cash</div>
                <div className="font-mono text-base font-bold">
                  {formatAccountingMoney(bundle.cashFlow.summary.endingCash, currency)}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function StatementSection({
  title,
  rows,
  currency,
  dateFrom,
  dateTo,
}: {
  title: string;
  rows: Array<{ accountId: string; code: string; name: string; amount: number }>;
  currency: string;
  dateFrom?: string;
  dateTo?: string;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        {title}
      </h3>
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-xs">
          No posted activity in this section.
        </p>
      ) : (
        <div className="divide-y rounded-md border">
          {rows.map((r) => (
            <div
              key={`${r.code}-${r.name}`}
              className="flex items-center justify-between px-3 py-2 text-sm"
            >
              {r.accountId ? (
                <Link
                  href={`/accounting/ledger?accountId=${r.accountId}${dateFrom ? `&dateFrom=${dateFrom}` : ""}${dateTo ? `&dateTo=${dateTo}` : ""}`}
                  className="text-primary hover:underline"
                >
                  <span className="text-muted-foreground mr-2 font-mono text-xs">
                    {r.code}
                  </span>
                  {r.name}
                </Link>
              ) : (
                <span>{r.name}</span>
              )}
              <span className="font-mono font-medium">
                {formatAccountingMoney(r.amount, currency)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

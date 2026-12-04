"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, CheckCircle2, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { AccountingSubnav } from "@/components/modules/accounting/accounting-subnav";
import {
  formatAccountingMoney,
  formatShortIsoDate,
} from "@/components/modules/accounting/accounting-ui.shared";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface AgingReportData {
  company: { id: string; name: string; currency: string };
  asOfDate: string;
  receivables: {
    byCustomer: Array<{
      partyId: string;
      partyName: string;
      current: number;
      days1To30: number;
      days31To60: number;
      days61To90: number;
      days90Plus: number;
      total: number;
      docCount: number;
    }>;
    documents: Array<{
      id: string;
      documentType: string;
      documentNumber: string;
      partyName: string;
      dueDate: string | null;
      daysPastDue: number;
      bucket: string;
      balanceDue: number;
      currency: string;
    }>;
    totals: {
      current: number;
      days1To30: number;
      days31To60: number;
      days61To90: number;
      days90Plus: number;
      total: number;
    };
    glControlBalance: number;
    reconciliationDifference: number;
  };
  payables: {
    bySupplier: Array<{
      partyId: string;
      partyName: string;
      current: number;
      days1To30: number;
      days31To60: number;
      days61To90: number;
      days90Plus: number;
      total: number;
      docCount: number;
    }>;
    documents: Array<{
      id: string;
      documentType: string;
      documentNumber: string;
      partyName: string;
      dueDate: string | null;
      daysPastDue: number;
      bucket: string;
      balanceDue: number;
      currency: string;
    }>;
    totals: {
      current: number;
      days1To30: number;
      days31To60: number;
      days61To90: number;
      days90Plus: number;
      total: number;
    };
    glControlBalance: number;
    reconciliationDifference: number;
  };
  reconciliation: {
    grniAccruedBalance: number;
  };
}

export function ReceivablesPayablesView({ report }: { report: AgingReportData }) {
  const [tab, setTab] = useState<"ar" | "ap">("ar");
  const currency = report.company.currency;
  const active = tab === "ar" ? report.receivables : report.payables;
  const partyRows =
    tab === "ar" ? report.receivables.byCustomer : report.payables.bySupplier;
  const isClean = Math.abs(active.reconciliationDifference) < 0.01;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts Receivable & Payable Aging"
        description={`Open customer invoices, vendor bills, accrued expenses, and GL control reconciliation as of ${report.asOfDate}.`}
        actions={
          <a
            href={`/api/accounting/reports/aging?format=csv&kind=${tab}`}
            className={buttonVariants({ variant: "outline" })}
          >
            <Download className="mr-2 size-4" />
            Export {tab.toUpperCase()} CSV
          </a>
        }
      />

      <AccountingSubnav />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button
            variant={tab === "ar" ? "default" : "outline"}
            onClick={() => setTab("ar")}
          >
            Accounts Receivable (
            {formatAccountingMoney(report.receivables.totals.total, currency)})
          </Button>
          <Button
            variant={tab === "ap" ? "default" : "outline"}
            onClick={() => setTab("ap")}
          >
            Accounts Payable (
            {formatAccountingMoney(report.payables.totals.total, currency)})
          </Button>
        </div>

        <div className="bg-card flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
          {isClean ? (
            <CheckCircle2 className="size-4 text-emerald-600" />
          ) : (
            <AlertTriangle className="size-4 text-amber-600" />
          )}
          <span>
            GL Control:{" "}
            <strong>{formatAccountingMoney(active.glControlBalance, currency)}</strong>
          </span>
          <span className="text-muted-foreground">
            &bull; Diff:{" "}
            {formatAccountingMoney(active.reconciliationDifference, currency)}
          </span>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {tab === "ar" ? "Customer Aging Summary" : "Supplier & Vendor Aging Summary"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tab === "ar" ? "Customer" : "Supplier / Vendor"}</TableHead>
                  <TableHead className="text-right">Current</TableHead>
                  <TableHead className="text-right">1-30 Days</TableHead>
                  <TableHead className="text-right">31-60 Days</TableHead>
                  <TableHead className="text-right">61-90 Days</TableHead>
                  <TableHead className="text-right">90+ Days</TableHead>
                  <TableHead className="text-right">Total Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {partyRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="text-muted-foreground py-6 text-center"
                    >
                      No open {tab === "ar" ? "receivables" : "payables"}.
                    </TableCell>
                  </TableRow>
                ) : (
                  partyRows.map((row) => (
                    <TableRow key={row.partyId}>
                      <TableCell className="font-medium">
                        {row.partyName}{" "}
                        <span className="text-muted-foreground text-xs">
                          ({row.docCount})
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAccountingMoney(row.current, currency)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAccountingMoney(row.days1To30, currency)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAccountingMoney(row.days31To60, currency)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAccountingMoney(row.days61To90, currency)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAccountingMoney(row.days90Plus, currency)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatAccountingMoney(row.total, currency)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open Documents</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Document #</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Party</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Bucket</TableHead>
                  <TableHead className="text-right">Balance Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {active.documents.map((doc) => {
                  const href =
                    doc.documentType === "SALES_INVOICE"
                      ? `/sales/invoices/${doc.id}`
                      : doc.documentType === "SUPPLIER_BILL"
                        ? `/purchasing/bills/${doc.id}`
                        : "/expenses";
                  return (
                    <TableRow key={doc.id}>
                      <TableCell className="font-mono font-semibold">
                        <Link href={href} className="text-primary hover:underline">
                          {doc.documentNumber}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {doc.documentType.replaceAll("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell>{doc.partyName}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {formatShortIsoDate(doc.dueDate)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={doc.daysPastDue > 0 ? "destructive" : "secondary"}
                        >
                          {doc.bucket}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatAccountingMoney(doc.balanceDue, doc.currency)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

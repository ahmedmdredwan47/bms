import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import { getPrismaClient } from "@/db/prisma";
import { requireCompanyPermission } from "@/lib/auth/tenant";
import { escapeCsvCell, escapeHtml } from "@/services/commercial.shared";
import { resolveAccessibleBranchScope } from "@/services/inventory.service";
import {
  AccountingServiceError,
  computePercentRatio,
  computeSignedBalance,
  roundMoney,
  toDec,
  toMoneyNumber,
  ZERO_DEC,
} from "@/services/accounting.shared";
import { ensureCompanyAccountingSetupInTx } from "@/services/accounting-posting.service";
import {
  financialReportQuerySchema,
  type FinancialReportQueryInput,
} from "@/validation/accounting.schema";

function parseReportQuery(raw?: Partial<FinancialReportQueryInput>) {
  const parsed = financialReportQuerySchema.safeParse(raw ?? {});
  if (!parsed.success) {
    throw new AccountingServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid financial report query.",
      400
    );
  }
  return parsed.data;
}

function buildBranchLineFilter(
  branchScope: string[] | null,
  explicitBranchId?: string | null
): Prisma.JournalEntryLineWhereInput {
  if (explicitBranchId) {
    return { branchId: explicitBranchId };
  }
  if (branchScope === null) {
    return {};
  }
  if (branchScope.length === 0) {
    return { id: "__no_accessible_branch__" };
  }
  return {
    OR: [{ branchId: { in: branchScope } }, { branchId: null }],
  };
}

function defaultYtdRange(dateFrom?: string | null, dateTo?: string | null) {
  const now = new Date();
  const start = dateFrom
    ? new Date(`${dateFrom.slice(0, 10)}T00:00:00.000Z`)
    : new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0));
  const end = dateTo
    ? new Date(`${dateTo.slice(0, 10)}T23:59:59.999Z`)
    : new Date(
        Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate(),
          23,
          59,
          59,
          999
        )
      );
  return {
    start,
    end,
    dateFromIso: start.toISOString().slice(0, 10),
    dateToIso: end.toISOString().slice(0, 10),
  };
}

function formatIsoDayDiff(targetDate: Date, asOfDate: Date): number {
  const targetDay = Date.UTC(
    targetDate.getUTCFullYear(),
    targetDate.getUTCMonth(),
    targetDate.getUTCDate()
  );
  const asOfDay = Date.UTC(
    asOfDate.getUTCFullYear(),
    asOfDate.getUTCMonth(),
    asOfDate.getUTCDate()
  );
  return Math.floor((asOfDay - targetDay) / 86_400_000);
}

function renderPrintableHtmlDocument(params: {
  companyName: string;
  currency: string;
  title: string;
  subtitle: string;
  headers: string[];
  rows: string[][];
  footerSummary: Array<{ label: string; value: string }>;
}): string {
  const headerCells = params.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
  const bodyRows = params.rows
    .map((cols) => `<tr>${cols.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
    .join("");
  const footerItems = params.footerSummary
    .map(
      (f) =>
        `<div class="summary-item"><span>${escapeHtml(f.label)}</span><strong>${escapeHtml(f.value)}</strong></div>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(params.title)} - ${escapeHtml(params.companyName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 32px; }
    h1 { margin: 0 0 4px; font-size: 20px; }
    .meta { color: #475569; font-size: 13px; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f8fafc; font-weight: 600; color: #334155; }
    .summary { margin-top: 20px; display: flex; flex-wrap: wrap; gap: 16px; padding: 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; }
    .summary-item { min-width: 180px; }
    .summary-item span { display: block; font-size: 11px; color: #64748b; text-transform: uppercase; }
    .summary-item strong { font-size: 15px; }
  </style>
</head>
<body>
  <h1>${escapeHtml(params.companyName)} &mdash; ${escapeHtml(params.title)}</h1>
  <div class="meta">${escapeHtml(params.subtitle)} &bull; Currency: ${escapeHtml(params.currency)}</div>
  <table>
    <thead><tr>${headerCells}</tr></thead>
    <tbody>${bodyRows}</tbody>
  </table>
  <div class="summary">${footerItems}</div>
</body>
</html>`;
}

async function ensureReportSetup(
  companyId: string,
  actorUserId: string,
  prisma: PrismaClient
) {
  const count = await prisma.ledgerAccount.count({ where: { companyId } });
  if (count === 0) {
    await prisma.$transaction((tx) =>
      ensureCompanyAccountingSetupInTx(tx, companyId, actorUserId)
    );
  }
}

export async function getTrialBalanceReport(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const query = parseReportQuery(rawQuery);
  const prisma = prismaClient ?? getPrismaClient();
  await ensureReportSetup(companyId, actorUserId, prisma);

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, currency: true },
  });
  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );
  const branchLineFilter = buildBranchLineFilter(branchScope, query.branchId);

  const startBoundary = query.dateFrom
    ? new Date(`${query.dateFrom.slice(0, 10)}T00:00:00.000Z`)
    : null;
  const endBoundary = query.dateTo
    ? new Date(`${query.dateTo.slice(0, 10)}T23:59:59.999Z`)
    : query.asOfDate
      ? new Date(`${query.asOfDate.slice(0, 10)}T23:59:59.999Z`)
      : null;

  const [accounts, openingAggs, periodAggs] = await Promise.all([
    prisma.ledgerAccount.findMany({
      where: { companyId },
      orderBy: [{ code: "asc" }],
    }),
    startBoundary
      ? prisma.journalEntryLine.groupBy({
          by: ["accountId"],
          where: {
            companyId,
            ...branchLineFilter,
            journalEntry: {
              companyId,
              status: "POSTED",
              entryDate: { lt: startBoundary },
            },
          },
          _sum: { debit: true, credit: true },
        })
      : Promise.resolve([]),
    prisma.journalEntryLine.groupBy({
      by: ["accountId"],
      where: {
        companyId,
        ...branchLineFilter,
        journalEntry: {
          companyId,
          status: "POSTED",
          ...(startBoundary || endBoundary
            ? {
                entryDate: {
                  ...(startBoundary ? { gte: startBoundary } : {}),
                  ...(endBoundary ? { lte: endBoundary } : {}),
                },
              }
            : {}),
        },
      },
      _sum: { debit: true, credit: true },
    }),
  ]);

  const openMap = new Map(openingAggs.map((r) => [r.accountId, r._sum]));
  const periodMap = new Map(periodAggs.map((r) => [r.accountId, r._sum]));

  let totalOpeningDebit = ZERO_DEC;
  let totalOpeningCredit = ZERO_DEC;
  let totalPeriodDebit = ZERO_DEC;
  let totalPeriodCredit = ZERO_DEC;
  let totalEndingDebit = ZERO_DEC;
  let totalEndingCredit = ZERO_DEC;

  const rows = [];
  for (const acc of accounts) {
    const openSum = openMap.get(acc.id);
    const periodSum = periodMap.get(acc.id);

    const openDr = roundMoney(toDec(openSum?.debit));
    const openCr = roundMoney(toDec(openSum?.credit));
    const periodDr = roundMoney(toDec(periodSum?.debit));
    const periodCr = roundMoney(toDec(periodSum?.credit));

    const openSigned = computeSignedBalance(acc.normalBalance, openDr, openCr);
    const openingDebit =
      acc.normalBalance === "DEBIT"
        ? openSigned.gt(0)
          ? openSigned
          : ZERO_DEC
        : openSigned.lt(0)
          ? openSigned.abs()
          : ZERO_DEC;
    const openingCredit =
      acc.normalBalance === "CREDIT"
        ? openSigned.gt(0)
          ? openSigned
          : ZERO_DEC
        : openSigned.lt(0)
          ? openSigned.abs()
          : ZERO_DEC;

    const endDrSum = roundMoney(openDr.plus(periodDr));
    const endCrSum = roundMoney(openCr.plus(periodCr));
    const endingSigned = computeSignedBalance(acc.normalBalance, endDrSum, endCrSum);
    const endingDebit =
      acc.normalBalance === "DEBIT"
        ? endingSigned.gt(0)
          ? endingSigned
          : ZERO_DEC
        : endingSigned.lt(0)
          ? endingSigned.abs()
          : ZERO_DEC;
    const endingCredit =
      acc.normalBalance === "CREDIT"
        ? endingSigned.gt(0)
          ? endingSigned
          : ZERO_DEC
        : endingSigned.lt(0)
          ? endingSigned.abs()
          : ZERO_DEC;

    const isZero =
      openingDebit.eq(0) &&
      openingCredit.eq(0) &&
      periodDr.eq(0) &&
      periodCr.eq(0) &&
      endingDebit.eq(0) &&
      endingCredit.eq(0);

    if (!query.includeZeroBalances && isZero) {
      continue;
    }

    totalOpeningDebit = totalOpeningDebit.plus(openingDebit);
    totalOpeningCredit = totalOpeningCredit.plus(openingCredit);
    totalPeriodDebit = totalPeriodDebit.plus(periodDr);
    totalPeriodCredit = totalPeriodCredit.plus(periodCr);
    totalEndingDebit = totalEndingDebit.plus(endingDebit);
    totalEndingCredit = totalEndingCredit.plus(endingCredit);

    rows.push({
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      type: acc.type,
      subType: acc.subType,
      normalBalance: acc.normalBalance,
      openingDebit: toMoneyNumber(openingDebit),
      openingCredit: toMoneyNumber(openingCredit),
      periodDebit: toMoneyNumber(periodDr),
      periodCredit: toMoneyNumber(periodCr),
      endingDebit: toMoneyNumber(endingDebit),
      endingCredit: toMoneyNumber(endingCredit),
    });
  }

  totalOpeningDebit = roundMoney(totalOpeningDebit);
  totalOpeningCredit = roundMoney(totalOpeningCredit);
  totalPeriodDebit = roundMoney(totalPeriodDebit);
  totalPeriodCredit = roundMoney(totalPeriodCredit);
  totalEndingDebit = roundMoney(totalEndingDebit);
  totalEndingCredit = roundMoney(totalEndingCredit);

  const isBalanced =
    totalEndingDebit.eq(totalEndingCredit) && totalPeriodDebit.eq(totalPeriodCredit);

  return {
    company,
    filters: {
      dateFrom: query.dateFrom ?? null,
      dateTo: query.dateTo ?? query.asOfDate ?? null,
      branchId: query.branchId ?? null,
      includeZeroBalances: Boolean(query.includeZeroBalances),
    },
    rows,
    totals: {
      openingDebit: toMoneyNumber(totalOpeningDebit),
      openingCredit: toMoneyNumber(totalOpeningCredit),
      periodDebit: toMoneyNumber(totalPeriodDebit),
      periodCredit: toMoneyNumber(totalPeriodCredit),
      endingDebit: toMoneyNumber(totalEndingDebit),
      endingCredit: toMoneyNumber(totalEndingCredit),
      variance: toMoneyNumber(totalEndingDebit.minus(totalEndingCredit)),
      isBalanced,
    },
  };
}

export async function exportTrialBalanceDocument(
  actorUserId: string,
  companyId: string,
  format: "csv" | "html",
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const report = await getTrialBalanceReport(
    actorUserId,
    companyId,
    rawQuery,
    prismaClient
  );
  const headers = [
    "Code",
    "Account",
    "Type",
    "Opening Debit",
    "Opening Credit",
    "Period Debit",
    "Period Credit",
    "Ending Debit",
    "Ending Credit",
  ];
  const rows = report.rows.map((r) => [
    r.code,
    r.name,
    r.type,
    r.openingDebit.toFixed(2),
    r.openingCredit.toFixed(2),
    r.periodDebit.toFixed(2),
    r.periodCredit.toFixed(2),
    r.endingDebit.toFixed(2),
    r.endingCredit.toFixed(2),
  ]);

  if (format === "csv") {
    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((r) => r.map(escapeCsvCell).join(",")),
      [
        "TOTAL",
        "",
        "",
        report.totals.openingDebit.toFixed(2),
        report.totals.openingCredit.toFixed(2),
        report.totals.periodDebit.toFixed(2),
        report.totals.periodCredit.toFixed(2),
        report.totals.endingDebit.toFixed(2),
        report.totals.endingCredit.toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(","),
    ];
    return {
      content: csvLines.join("\r\n"),
      contentType: "text/csv; charset=utf-8",
      filename: `trial-balance-${report.filters.dateTo ?? "all"}.csv`,
    };
  }

  return {
    content: renderPrintableHtmlDocument({
      companyName: report.company.name,
      currency: report.company.currency,
      title: "Trial Balance",
      subtitle: `Period: ${report.filters.dateFrom ?? "Inception"} to ${report.filters.dateTo ?? "Present"}`,
      headers,
      rows,
      footerSummary: [
        {
          label: "Total Period Debits",
          value: `${report.company.currency} ${report.totals.periodDebit.toFixed(2)}`,
        },
        {
          label: "Total Period Credits",
          value: `${report.company.currency} ${report.totals.periodCredit.toFixed(2)}`,
        },
        {
          label: "Total Ending Debits",
          value: `${report.company.currency} ${report.totals.endingDebit.toFixed(2)}`,
        },
        {
          label: "Total Ending Credits",
          value: `${report.company.currency} ${report.totals.endingCredit.toFixed(2)}`,
        },
      ],
    }),
    contentType: "text/html; charset=utf-8",
    filename: `trial-balance-${report.filters.dateTo ?? "all"}.html`,
  };
}

export async function getProfitAndLossReport(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const query = parseReportQuery(rawQuery);
  const prisma = prismaClient ?? getPrismaClient();
  await ensureReportSetup(companyId, actorUserId, prisma);

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, currency: true },
  });
  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );
  const branchLineFilter = buildBranchLineFilter(branchScope, query.branchId);
  const range = defaultYtdRange(query.dateFrom, query.dateTo);

  const [pnlAccounts, lineAggs, postedPnlLines] = await Promise.all([
    prisma.ledgerAccount.findMany({
      where: { companyId, type: { in: ["REVENUE", "EXPENSE"] } },
      orderBy: [{ code: "asc" }],
    }),
    prisma.journalEntryLine.groupBy({
      by: ["accountId"],
      where: {
        companyId,
        ...branchLineFilter,
        account: { type: { in: ["REVENUE", "EXPENSE"] } },
        journalEntry: {
          companyId,
          status: "POSTED",
          sourceType: { not: "PERIOD_CLOSING" },
          entryDate: { gte: range.start, lte: range.end },
        },
      },
      _sum: { debit: true, credit: true },
    }),
    prisma.journalEntryLine.findMany({
      where: {
        companyId,
        ...branchLineFilter,
        account: { type: { in: ["REVENUE", "EXPENSE"] } },
        journalEntry: {
          companyId,
          status: "POSTED",
          sourceType: { not: "PERIOD_CLOSING" },
          entryDate: { gte: range.start, lte: range.end },
        },
      },
      select: {
        debit: true,
        credit: true,
        account: { select: { type: true, subType: true } },
        journalEntry: { select: { entryDate: true } },
      },
    }),
  ]);

  const aggMap = new Map(lineAggs.map((a) => [a.accountId, a._sum]));

  const sections = {
    operatingRevenue: [] as Array<{
      accountId: string;
      code: string;
      name: string;
      amount: number;
    }>,
    cogs: [] as Array<{ accountId: string; code: string; name: string; amount: number }>,
    operatingExpenses: [] as Array<{
      accountId: string;
      code: string;
      name: string;
      amount: number;
    }>,
    otherIncome: [] as Array<{
      accountId: string;
      code: string;
      name: string;
      amount: number;
    }>,
    otherExpenses: [] as Array<{
      accountId: string;
      code: string;
      name: string;
      amount: number;
    }>,
  };

  let operatingRevenueTotal = ZERO_DEC;
  let cogsTotal = ZERO_DEC;
  let operatingExpensesTotal = ZERO_DEC;
  let otherIncomeTotal = ZERO_DEC;
  let otherExpensesTotal = ZERO_DEC;

  for (const acc of pnlAccounts) {
    const sum = aggMap.get(acc.id);
    const debit = roundMoney(toDec(sum?.debit));
    const credit = roundMoney(toDec(sum?.credit));
    const netAmount =
      acc.type === "REVENUE"
        ? roundMoney(credit.minus(debit))
        : roundMoney(debit.minus(credit));

    if (!query.includeZeroBalances && netAmount.eq(0)) {
      continue;
    }

    const row = {
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      amount: toMoneyNumber(netAmount),
    };

    if (acc.type === "REVENUE") {
      if (acc.subType === "OTHER_INCOME") {
        otherIncomeTotal = otherIncomeTotal.plus(netAmount);
        sections.otherIncome.push(row);
      } else {
        operatingRevenueTotal = operatingRevenueTotal.plus(netAmount);
        sections.operatingRevenue.push(row);
      }
    } else if (acc.subType === "COGS") {
      cogsTotal = cogsTotal.plus(netAmount);
      sections.cogs.push(row);
    } else if (acc.subType === "OTHER_EXPENSE") {
      otherExpensesTotal = otherExpensesTotal.plus(netAmount);
      sections.otherExpenses.push(row);
    } else {
      operatingExpensesTotal = operatingExpensesTotal.plus(netAmount);
      sections.operatingExpenses.push(row);
    }
  }

  operatingRevenueTotal = roundMoney(operatingRevenueTotal);
  cogsTotal = roundMoney(cogsTotal);
  operatingExpensesTotal = roundMoney(operatingExpensesTotal);
  otherIncomeTotal = roundMoney(otherIncomeTotal);
  otherExpensesTotal = roundMoney(otherExpensesTotal);

  const grossProfit = roundMoney(operatingRevenueTotal.minus(cogsTotal));
  const operatingIncome = roundMoney(grossProfit.minus(operatingExpensesTotal));
  const totalRevenue = roundMoney(operatingRevenueTotal.plus(otherIncomeTotal));
  const totalExpenses = roundMoney(
    cogsTotal.plus(operatingExpensesTotal).plus(otherExpensesTotal)
  );
  const netProfit = roundMoney(
    operatingIncome.plus(otherIncomeTotal).minus(otherExpensesTotal)
  );

  // Build monthly trend buckets
  const monthlyMap = new Map<
    string,
    { revenue: Prisma.Decimal; cogs: Prisma.Decimal; operatingExpenses: Prisma.Decimal }
  >();
  for (const line of postedPnlLines) {
    const key = line.journalEntry.entryDate.toISOString().slice(0, 7);
    const bucket = monthlyMap.get(key) ?? {
      revenue: ZERO_DEC,
      cogs: ZERO_DEC,
      operatingExpenses: ZERO_DEC,
    };
    const dr = toDec(line.debit);
    const cr = toDec(line.credit);
    if (line.account.type === "REVENUE") {
      bucket.revenue = bucket.revenue.plus(cr.minus(dr));
    } else if (line.account.subType === "COGS") {
      bucket.cogs = bucket.cogs.plus(dr.minus(cr));
    } else {
      bucket.operatingExpenses = bucket.operatingExpenses.plus(dr.minus(cr));
    }
    monthlyMap.set(key, bucket);
  }

  const monthlyTrend = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, val]) => {
      const revenue = roundMoney(val.revenue);
      const cogs = roundMoney(val.cogs);
      const operatingExpenses = roundMoney(val.operatingExpenses);
      const net = roundMoney(revenue.minus(cogs).minus(operatingExpenses));
      return {
        month,
        revenue: toMoneyNumber(revenue),
        cogs: toMoneyNumber(cogs),
        operatingExpenses: toMoneyNumber(operatingExpenses),
        netProfit: toMoneyNumber(net),
      };
    });

  return {
    company,
    filters: {
      dateFrom: range.dateFromIso,
      dateTo: range.dateToIso,
      branchId: query.branchId ?? null,
    },
    sections,
    summary: {
      operatingRevenue: toMoneyNumber(operatingRevenueTotal),
      cogs: toMoneyNumber(cogsTotal),
      grossProfit: toMoneyNumber(grossProfit),
      grossMarginPct: computePercentRatio(grossProfit, operatingRevenueTotal),
      operatingExpenses: toMoneyNumber(operatingExpensesTotal),
      operatingIncome: toMoneyNumber(operatingIncome),
      otherIncome: toMoneyNumber(otherIncomeTotal),
      otherExpenses: toMoneyNumber(otherExpensesTotal),
      totalRevenue: toMoneyNumber(totalRevenue),
      totalExpenses: toMoneyNumber(totalExpenses),
      netProfit: toMoneyNumber(netProfit),
      netMarginPct: computePercentRatio(netProfit, totalRevenue),
    },
    monthlyTrend,
  };
}

export async function exportProfitAndLossDocument(
  actorUserId: string,
  companyId: string,
  format: "csv" | "html",
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const report = await getProfitAndLossReport(
    actorUserId,
    companyId,
    rawQuery,
    prismaClient
  );
  const headers = ["Section", "Code", "Account", "Amount"];
  const rows: string[][] = [
    ...report.sections.operatingRevenue.map((r) => [
      "Operating Revenue",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.sections.cogs.map((r) => [
      "Cost of Goods Sold",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.sections.operatingExpenses.map((r) => [
      "Operating Expenses",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.sections.otherIncome.map((r) => [
      "Other Income",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.sections.otherExpenses.map((r) => [
      "Other Expenses",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
  ];

  if (format === "csv") {
    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((r) => r.map(escapeCsvCell).join(",")),
      ["Gross Profit", "", "", report.summary.grossProfit.toFixed(2)]
        .map(escapeCsvCell)
        .join(","),
      ["Operating Income", "", "", report.summary.operatingIncome.toFixed(2)]
        .map(escapeCsvCell)
        .join(","),
      ["Net Profit", "", "", report.summary.netProfit.toFixed(2)]
        .map(escapeCsvCell)
        .join(","),
    ];
    return {
      content: csvLines.join("\r\n"),
      contentType: "text/csv; charset=utf-8",
      filename: `profit-and-loss-${report.filters.dateFrom}-to-${report.filters.dateTo}.csv`,
    };
  }

  return {
    content: renderPrintableHtmlDocument({
      companyName: report.company.name,
      currency: report.company.currency,
      title: "Profit & Loss Statement",
      subtitle: `Period: ${report.filters.dateFrom} to ${report.filters.dateTo}`,
      headers,
      rows,
      footerSummary: [
        {
          label: "Total Revenue",
          value: `${report.company.currency} ${report.summary.totalRevenue.toFixed(2)}`,
        },
        {
          label: "Gross Profit",
          value: `${report.company.currency} ${report.summary.grossProfit.toFixed(2)}`,
        },
        {
          label: "Operating Expenses",
          value: `${report.company.currency} ${report.summary.operatingExpenses.toFixed(2)}`,
        },
        {
          label: "Net Profit / (Loss)",
          value: `${report.company.currency} ${report.summary.netProfit.toFixed(2)}`,
        },
      ],
    }),
    contentType: "text/html; charset=utf-8",
    filename: `profit-and-loss-${report.filters.dateFrom}-to-${report.filters.dateTo}.html`,
  };
}

export async function getBalanceSheetReport(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const query = parseReportQuery(rawQuery);
  const prisma = prismaClient ?? getPrismaClient();
  await ensureReportSetup(companyId, actorUserId, prisma);

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, currency: true },
  });
  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );
  const branchLineFilter = buildBranchLineFilter(branchScope, query.branchId);
  const asOfDay = query.asOfDate ?? query.dateTo ?? new Date().toISOString().slice(0, 10);
  const asOfEnd = new Date(`${asOfDay.slice(0, 10)}T23:59:59.999Z`);

  const [allAccounts, lineAggs] = await Promise.all([
    prisma.ledgerAccount.findMany({
      where: { companyId },
      orderBy: [{ code: "asc" }],
    }),
    prisma.journalEntryLine.groupBy({
      by: ["accountId"],
      where: {
        companyId,
        ...branchLineFilter,
        journalEntry: {
          companyId,
          status: "POSTED",
          entryDate: { lte: asOfEnd },
        },
      },
      _sum: { debit: true, credit: true },
    }),
  ]);

  const aggMap = new Map(lineAggs.map((r) => [r.accountId, r._sum]));

  const currentAssets: Array<{
    accountId: string;
    code: string;
    name: string;
    amount: number;
  }> = [];
  const fixedAssets: Array<{
    accountId: string;
    code: string;
    name: string;
    amount: number;
  }> = [];
  const currentLiabilities: Array<{
    accountId: string;
    code: string;
    name: string;
    amount: number;
  }> = [];
  const longTermLiabilities: Array<{
    accountId: string;
    code: string;
    name: string;
    amount: number;
  }> = [];
  const equityAccounts: Array<{
    accountId: string;
    code: string;
    name: string;
    amount: number;
  }> = [];

  let totalCurrentAssets = ZERO_DEC;
  let totalFixedAssets = ZERO_DEC;
  let totalCurrentLiabilities = ZERO_DEC;
  let totalLongTermLiabilities = ZERO_DEC;
  let totalPostedEquity = ZERO_DEC;
  let currentUnclosedEarnings = ZERO_DEC;

  for (const acc of allAccounts) {
    const sum = aggMap.get(acc.id);
    const dr = roundMoney(toDec(sum?.debit));
    const cr = roundMoney(toDec(sum?.credit));

    if (acc.type === "REVENUE") {
      currentUnclosedEarnings = currentUnclosedEarnings.plus(cr.minus(dr));
      continue;
    }
    if (acc.type === "EXPENSE") {
      currentUnclosedEarnings = currentUnclosedEarnings.minus(dr.minus(cr));
      continue;
    }

    const net =
      acc.type === "ASSET" ? roundMoney(dr.minus(cr)) : roundMoney(cr.minus(dr));

    if (!query.includeZeroBalances && net.eq(0)) {
      continue;
    }

    const item = {
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      amount: toMoneyNumber(net),
    };

    if (acc.type === "ASSET") {
      if (acc.subType === "FIXED_ASSET") {
        totalFixedAssets = totalFixedAssets.plus(net);
        fixedAssets.push(item);
      } else {
        totalCurrentAssets = totalCurrentAssets.plus(net);
        currentAssets.push(item);
      }
    } else if (acc.type === "LIABILITY") {
      if (acc.subType === "LONG_TERM_LIABILITY") {
        totalLongTermLiabilities = totalLongTermLiabilities.plus(net);
        longTermLiabilities.push(item);
      } else {
        totalCurrentLiabilities = totalCurrentLiabilities.plus(net);
        currentLiabilities.push(item);
      }
    } else {
      totalPostedEquity = totalPostedEquity.plus(net);
      equityAccounts.push(item);
    }
  }

  totalCurrentAssets = roundMoney(totalCurrentAssets);
  totalFixedAssets = roundMoney(totalFixedAssets);
  totalCurrentLiabilities = roundMoney(totalCurrentLiabilities);
  totalLongTermLiabilities = roundMoney(totalLongTermLiabilities);
  totalPostedEquity = roundMoney(totalPostedEquity);
  currentUnclosedEarnings = roundMoney(currentUnclosedEarnings);

  const totalAssets = roundMoney(totalCurrentAssets.plus(totalFixedAssets));
  const totalLiabilities = roundMoney(
    totalCurrentLiabilities.plus(totalLongTermLiabilities)
  );
  const totalEquity = roundMoney(totalPostedEquity.plus(currentUnclosedEarnings));
  const totalLiabilitiesAndEquity = roundMoney(totalLiabilities.plus(totalEquity));
  const difference = roundMoney(totalAssets.minus(totalLiabilitiesAndEquity));

  return {
    company,
    filters: {
      asOfDate: asOfDay,
      branchId: query.branchId ?? null,
    },
    assets: {
      currentAssets,
      fixedAssets,
      totalCurrentAssets: toMoneyNumber(totalCurrentAssets),
      totalFixedAssets: toMoneyNumber(totalFixedAssets),
      totalAssets: toMoneyNumber(totalAssets),
    },
    liabilities: {
      currentLiabilities,
      longTermLiabilities,
      totalCurrentLiabilities: toMoneyNumber(totalCurrentLiabilities),
      totalLongTermLiabilities: toMoneyNumber(totalLongTermLiabilities),
      totalLiabilities: toMoneyNumber(totalLiabilities),
    },
    equity: {
      accounts: equityAccounts,
      currentEarnings: toMoneyNumber(currentUnclosedEarnings),
      totalEquity: toMoneyNumber(totalEquity),
    },
    summary: {
      totalAssets: toMoneyNumber(totalAssets),
      totalLiabilities: toMoneyNumber(totalLiabilities),
      totalEquity: toMoneyNumber(totalEquity),
      totalLiabilitiesAndEquity: toMoneyNumber(totalLiabilitiesAndEquity),
      difference: toMoneyNumber(difference),
      isBalanced: difference.eq(0),
    },
  };
}

export async function exportBalanceSheetDocument(
  actorUserId: string,
  companyId: string,
  format: "csv" | "html",
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const report = await getBalanceSheetReport(
    actorUserId,
    companyId,
    rawQuery,
    prismaClient
  );
  const headers = ["Group", "Code", "Account", "Balance"];
  const rows: string[][] = [
    ...report.assets.currentAssets.map((r) => [
      "Current Assets",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.assets.fixedAssets.map((r) => [
      "Fixed Assets",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.liabilities.currentLiabilities.map((r) => [
      "Current Liabilities",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.liabilities.longTermLiabilities.map((r) => [
      "Long-Term Liabilities",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.equity.accounts.map((r) => ["Equity", r.code, r.name, r.amount.toFixed(2)]),
    [
      "Equity",
      "UNCLOSED",
      "Current Period Unclosed Earnings",
      report.equity.currentEarnings.toFixed(2),
    ],
  ];

  if (format === "csv") {
    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((r) => r.map(escapeCsvCell).join(",")),
      ["TOTAL ASSETS", "", "", report.summary.totalAssets.toFixed(2)]
        .map(escapeCsvCell)
        .join(","),
      [
        "TOTAL LIABILITIES & EQUITY",
        "",
        "",
        report.summary.totalLiabilitiesAndEquity.toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(","),
    ];
    return {
      content: csvLines.join("\r\n"),
      contentType: "text/csv; charset=utf-8",
      filename: `balance-sheet-${report.filters.asOfDate}.csv`,
    };
  }

  return {
    content: renderPrintableHtmlDocument({
      companyName: report.company.name,
      currency: report.company.currency,
      title: "Balance Sheet",
      subtitle: `As of ${report.filters.asOfDate}`,
      headers,
      rows,
      footerSummary: [
        {
          label: "Total Assets",
          value: `${report.company.currency} ${report.summary.totalAssets.toFixed(2)}`,
        },
        {
          label: "Total Liabilities",
          value: `${report.company.currency} ${report.summary.totalLiabilities.toFixed(2)}`,
        },
        {
          label: "Total Equity",
          value: `${report.company.currency} ${report.summary.totalEquity.toFixed(2)}`,
        },
        {
          label: "Liabilities + Equity",
          value: `${report.company.currency} ${report.summary.totalLiabilitiesAndEquity.toFixed(2)}`,
        },
      ],
    }),
    contentType: "text/html; charset=utf-8",
    filename: `balance-sheet-${report.filters.asOfDate}.html`,
  };
}

export async function getCashFlowReport(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const query = parseReportQuery(rawQuery);
  const prisma = prismaClient ?? getPrismaClient();
  await ensureReportSetup(companyId, actorUserId, prisma);

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, currency: true },
  });
  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );
  const branchLineFilter = buildBranchLineFilter(branchScope, query.branchId);
  const range = defaultYtdRange(query.dateFrom, query.dateTo);

  const cashAccounts = await prisma.ledgerAccount.findMany({
    where: {
      companyId,
      OR: [{ cashFlowCategory: "CASH" }, { subType: { in: ["CASH", "BANK"] } }],
    },
    select: { id: true, code: true, name: true },
    orderBy: { code: "asc" },
  });
  const cashAccountIdSet = new Set(cashAccounts.map((c) => c.id));
  const cashIds = Array.from(cashAccountIdSet);

  const [openingAgg, cashEntries] = await Promise.all([
    cashIds.length > 0
      ? prisma.journalEntryLine.aggregate({
          where: {
            companyId,
            accountId: { in: cashIds },
            ...branchLineFilter,
            journalEntry: {
              companyId,
              status: "POSTED",
              entryDate: { lt: range.start },
            },
          },
          _sum: { debit: true, credit: true },
        })
      : Promise.resolve({ _sum: { debit: null, credit: null } }),
    cashIds.length > 0
      ? prisma.journalEntry.findMany({
          where: {
            companyId,
            status: "POSTED",
            entryDate: { gte: range.start, lte: range.end },
            lines: {
              some: {
                accountId: { in: cashIds },
                ...branchLineFilter,
              },
            },
          },
          orderBy: [{ entryDate: "asc" }, { createdAt: "asc" }],
          include: {
            lines: {
              include: {
                account: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    type: true,
                    subType: true,
                    cashFlowCategory: true,
                  },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const beginningCash = roundMoney(
    toDec(openingAgg._sum.debit).minus(toDec(openingAgg._sum.credit))
  );

  const operatingMap = new Map<
    string,
    { label: string; accountCode: string; accountName: string; amount: Prisma.Decimal }
  >();
  const investingMap = new Map<
    string,
    { label: string; accountCode: string; accountName: string; amount: Prisma.Decimal }
  >();
  const financingMap = new Map<
    string,
    { label: string; accountCode: string; accountName: string; amount: Prisma.Decimal }
  >();

  let internalTransferVolume = ZERO_DEC;

  for (const entry of cashEntries) {
    // Non-cash lines summed by (credit - debit) always equal Cash lines (debit - credit)
    const nonCashLines = entry.lines.filter((l) => !cashAccountIdSet.has(l.accountId));
    if (nonCashLines.length === 0) {
      const grossMoved = entry.lines.reduce((s, l) => s.plus(toDec(l.debit)), ZERO_DEC);
      internalTransferVolume = internalTransferVolume.plus(grossMoved);
      continue;
    }

    for (const line of nonCashLines) {
      const cashImpact = roundMoney(toDec(line.credit).minus(toDec(line.debit)));
      if (cashImpact.eq(0)) continue;

      const targetMap =
        line.account.cashFlowCategory === "INVESTING"
          ? investingMap
          : line.account.cashFlowCategory === "FINANCING"
            ? financingMap
            : operatingMap;

      const key = line.account.id;
      const existing = targetMap.get(key) ?? {
        label: `${line.account.code} - ${line.account.name}`,
        accountCode: line.account.code,
        accountName: line.account.name,
        amount: ZERO_DEC,
      };
      existing.amount = roundMoney(existing.amount.plus(cashImpact));
      targetMap.set(key, existing);
    }
  }

  const mapToSortedRows = (
    map: Map<
      string,
      { label: string; accountCode: string; accountName: string; amount: Prisma.Decimal }
    >
  ) =>
    Array.from(map.entries())
      .map(([accountId, v]) => ({
        accountId,
        code: v.accountCode,
        name: v.accountName,
        label: v.label,
        amount: toMoneyNumber(v.amount),
      }))
      .sort((a, b) => a.code.localeCompare(b.code));

  const operatingRows = mapToSortedRows(operatingMap);
  const investingRows = mapToSortedRows(investingMap);
  const financingRows = mapToSortedRows(financingMap);

  const operatingNet = roundMoney(
    Array.from(operatingMap.values()).reduce((s, v) => s.plus(v.amount), ZERO_DEC)
  );
  const investingNet = roundMoney(
    Array.from(investingMap.values()).reduce((s, v) => s.plus(v.amount), ZERO_DEC)
  );
  const financingNet = roundMoney(
    Array.from(financingMap.values()).reduce((s, v) => s.plus(v.amount), ZERO_DEC)
  );
  const netCashChange = roundMoney(operatingNet.plus(investingNet).plus(financingNet));
  const endingCash = roundMoney(beginningCash.plus(netCashChange));

  return {
    company,
    filters: {
      dateFrom: range.dateFromIso,
      dateTo: range.dateToIso,
      branchId: query.branchId ?? null,
    },
    operating: {
      items: operatingRows,
      netCashFlow: toMoneyNumber(operatingNet),
    },
    investing: {
      items: investingRows,
      netCashFlow: toMoneyNumber(investingNet),
    },
    financing: {
      items: financingRows,
      netCashFlow: toMoneyNumber(financingNet),
    },
    summary: {
      beginningCash: toMoneyNumber(beginningCash),
      operatingNet: toMoneyNumber(operatingNet),
      investingNet: toMoneyNumber(investingNet),
      financingNet: toMoneyNumber(financingNet),
      netCashChange: toMoneyNumber(netCashChange),
      endingCash: toMoneyNumber(endingCash),
      internalTransferVolume: toMoneyNumber(roundMoney(internalTransferVolume)),
    },
  };
}

export async function exportCashFlowDocument(
  actorUserId: string,
  companyId: string,
  format: "csv" | "html",
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const report = await getCashFlowReport(actorUserId, companyId, rawQuery, prismaClient);
  const headers = ["Activity", "Code", "Counterparty / Category", "Cash Impact"];
  const rows: string[][] = [
    ...report.operating.items.map((r) => [
      "Operating",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.investing.items.map((r) => [
      "Investing",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
    ...report.financing.items.map((r) => [
      "Financing",
      r.code,
      r.name,
      r.amount.toFixed(2),
    ]),
  ];

  if (format === "csv") {
    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((r) => r.map(escapeCsvCell).join(",")),
      ["Beginning Cash", "", "", report.summary.beginningCash.toFixed(2)]
        .map(escapeCsvCell)
        .join(","),
      ["Net Change in Cash", "", "", report.summary.netCashChange.toFixed(2)]
        .map(escapeCsvCell)
        .join(","),
      ["Ending Cash", "", "", report.summary.endingCash.toFixed(2)]
        .map(escapeCsvCell)
        .join(","),
    ];
    return {
      content: csvLines.join("\r\n"),
      contentType: "text/csv; charset=utf-8",
      filename: `cash-flow-${report.filters.dateFrom}-to-${report.filters.dateTo}.csv`,
    };
  }

  return {
    content: renderPrintableHtmlDocument({
      companyName: report.company.name,
      currency: report.company.currency,
      title: "Statement of Cash Flows",
      subtitle: `Period: ${report.filters.dateFrom} to ${report.filters.dateTo}`,
      headers,
      rows,
      footerSummary: [
        {
          label: "Beginning Cash",
          value: `${report.company.currency} ${report.summary.beginningCash.toFixed(2)}`,
        },
        {
          label: "Operating Cash Flow",
          value: `${report.company.currency} ${report.summary.operatingNet.toFixed(2)}`,
        },
        {
          label: "Net Change in Cash",
          value: `${report.company.currency} ${report.summary.netCashChange.toFixed(2)}`,
        },
        {
          label: "Ending Cash",
          value: `${report.company.currency} ${report.summary.endingCash.toFixed(2)}`,
        },
      ],
    }),
    contentType: "text/html; charset=utf-8",
    filename: `cash-flow-${report.filters.dateFrom}-to-${report.filters.dateTo}.html`,
  };
}

interface AgingBucketAccumulator {
  partyId: string;
  partyCode: string | null;
  partyName: string;
  current: Prisma.Decimal;
  days1To30: Prisma.Decimal;
  days31To60: Prisma.Decimal;
  days61To90: Prisma.Decimal;
  days90Plus: Prisma.Decimal;
  total: Prisma.Decimal;
  docCount: number;
}

function addAmountToBuckets(
  target: AgingBucketAccumulator,
  amount: Prisma.Decimal,
  daysPastDue: number
) {
  target.total = roundMoney(target.total.plus(amount));
  target.docCount += 1;
  if (daysPastDue <= 0) {
    target.current = roundMoney(target.current.plus(amount));
  } else if (daysPastDue <= 30) {
    target.days1To30 = roundMoney(target.days1To30.plus(amount));
  } else if (daysPastDue <= 60) {
    target.days31To60 = roundMoney(target.days31To60.plus(amount));
  } else if (daysPastDue <= 90) {
    target.days61To90 = roundMoney(target.days61To90.plus(amount));
  } else {
    target.days90Plus = roundMoney(target.days90Plus.plus(amount));
  }
}

export async function getArApAgingReport(
  actorUserId: string,
  companyId: string,
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const query = parseReportQuery(rawQuery);
  const prisma = prismaClient ?? getPrismaClient();
  await ensureReportSetup(companyId, actorUserId, prisma);

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, currency: true },
  });
  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const branchScope = await resolveAccessibleBranchScope(
    companyId,
    membership,
    prisma,
    query.branchId
  );
  const branchDocFilter = query.branchId
    ? { branchId: query.branchId }
    : branchScope !== null
      ? { branchId: { in: branchScope } }
      : {};
  const branchLineFilter = buildBranchLineFilter(branchScope, query.branchId);

  const asOfDay = query.asOfDate ?? query.dateTo ?? new Date().toISOString().slice(0, 10);
  const asOfDate = new Date(`${asOfDay.slice(0, 10)}T23:59:59.999Z`);

  const [
    openInvoices,
    legacyReceivables,
    openBills,
    openAccruedExpenses,
    controlAccounts,
    stockBalanceAgg,
  ] = await Promise.all([
    prisma.salesInvoice.findMany({
      where: {
        companyId,
        ...branchDocFilter,
        status: { in: ["ISSUED", "PARTIAL"] },
        balanceDue: { gt: 0 },
      },
      include: {
        customer: { select: { id: true, code: true, name: true } },
        branch: { select: { name: true } },
      },
      orderBy: [{ dueDate: "asc" }, { issueDate: "asc" }],
    }),
    prisma.customerTransaction.findMany({
      where: {
        companyId,
        ...(branchScope !== null
          ? {
              OR: [{ branchId: { in: branchScope } }, { branchId: null }],
            }
          : {}),
        salesInvoiceId: null,
        customerPaymentId: null,
        type: "INVOICE",
        status: { in: ["PENDING", "PARTIAL", "OVERDUE"] },
      },
      include: {
        customer: { select: { id: true, code: true, name: true } },
        branch: { select: { name: true } },
      },
      orderBy: [{ dueDate: "asc" }, { transactionDate: "asc" }],
    }),
    prisma.supplierBill.findMany({
      where: {
        companyId,
        ...branchDocFilter,
        status: { in: ["POSTED", "PARTIAL"] },
        balanceDue: { gt: 0 },
      },
      include: {
        supplier: { select: { id: true, code: true, name: true } },
        branch: { select: { name: true } },
      },
      orderBy: [{ dueDate: "asc" }, { billDate: "asc" }],
    }),
    prisma.expense.findMany({
      where: {
        companyId,
        ...branchDocFilter,
        status: { in: ["POSTED", "PARTIAL"] },
        balanceDue: { gt: 0 },
      },
      include: {
        supplier: { select: { id: true, code: true, name: true } },
        branch: { select: { name: true } },
      },
      orderBy: [{ dueDate: "asc" }, { expenseDate: "asc" }],
    }),
    prisma.ledgerAccount.findMany({
      where: {
        companyId,
        systemCode: {
          in: [
            "ACCOUNTS_RECEIVABLE",
            "ACCOUNTS_PAYABLE",
            "GRNI_ACCRUED",
            "INVENTORY_ASSET",
          ],
        },
      },
      select: { id: true, systemCode: true, normalBalance: true },
    }),
    prisma.stockBalance.aggregate({
      where: {
        companyId,
        ...(query.branchId
          ? { warehouseId: query.branchId }
          : branchScope !== null
            ? { warehouseId: { in: branchScope } }
            : {}),
      },
      _sum: { totalValue: true },
    }),
  ]);

  const controlIds = controlAccounts.map((c) => c.id);
  const controlGlAggs =
    controlIds.length > 0
      ? await prisma.journalEntryLine.groupBy({
          by: ["accountId"],
          where: {
            companyId,
            accountId: { in: controlIds },
            ...branchLineFilter,
            journalEntry: { companyId, status: "POSTED" },
          },
          _sum: { debit: true, credit: true },
        })
      : [];
  const glSumByAcc = new Map(controlGlAggs.map((g) => [g.accountId, g._sum]));

  const glBySystemCode = new Map<string, Prisma.Decimal>();
  for (const acc of controlAccounts) {
    const sum = glSumByAcc.get(acc.id);
    const bal = computeSignedBalance(
      acc.normalBalance,
      roundMoney(toDec(sum?.debit)),
      roundMoney(toDec(sum?.credit))
    );
    if (acc.systemCode) {
      glBySystemCode.set(acc.systemCode, bal);
    }
  }

  // Build AR aging
  const arCustomerMap = new Map<string, AgingBucketAccumulator>();
  const arDocuments: Array<{
    id: string;
    documentType: "SALES_INVOICE" | "LEGACY_RECEIVABLE";
    documentNumber: string;
    partyId: string;
    partyName: string;
    branchName: string | null;
    issueDate: string;
    dueDate: string | null;
    daysPastDue: number;
    bucket: string;
    balanceDue: number;
    currency: string;
  }> = [];

  const getBucketLabel = (days: number) =>
    days <= 0
      ? "Current"
      : days <= 30
        ? "1-30 Days"
        : days <= 60
          ? "31-60 Days"
          : days <= 90
            ? "61-90 Days"
            : "90+ Days";

  for (const inv of openInvoices) {
    const bal = roundMoney(toDec(inv.balanceDue));
    const days = formatIsoDayDiff(inv.dueDate ?? inv.issueDate, asOfDate);
    const existing = arCustomerMap.get(inv.customer.id) ?? {
      partyId: inv.customer.id,
      partyCode: inv.customer.code,
      partyName: inv.customer.name,
      current: ZERO_DEC,
      days1To30: ZERO_DEC,
      days31To60: ZERO_DEC,
      days61To90: ZERO_DEC,
      days90Plus: ZERO_DEC,
      total: ZERO_DEC,
      docCount: 0,
    };
    addAmountToBuckets(existing, bal, days);
    arCustomerMap.set(inv.customer.id, existing);
    arDocuments.push({
      id: inv.id,
      documentType: "SALES_INVOICE",
      documentNumber: inv.invoiceNumber,
      partyId: inv.customer.id,
      partyName: inv.customer.name,
      branchName: inv.branch.name,
      issueDate: inv.issueDate.toISOString(),
      dueDate: inv.dueDate ? inv.dueDate.toISOString() : null,
      daysPastDue: Math.max(0, days),
      bucket: getBucketLabel(days),
      balanceDue: toMoneyNumber(bal),
      currency: inv.currency,
    });
  }

  for (const legacy of legacyReceivables) {
    const bal = roundMoney(toDec(legacy.amount));
    const days = formatIsoDayDiff(legacy.dueDate ?? legacy.transactionDate, asOfDate);
    const existing = arCustomerMap.get(legacy.customer.id) ?? {
      partyId: legacy.customer.id,
      partyCode: legacy.customer.code,
      partyName: legacy.customer.name,
      current: ZERO_DEC,
      days1To30: ZERO_DEC,
      days31To60: ZERO_DEC,
      days61To90: ZERO_DEC,
      days90Plus: ZERO_DEC,
      total: ZERO_DEC,
      docCount: 0,
    };
    addAmountToBuckets(existing, bal, days);
    arCustomerMap.set(legacy.customer.id, existing);
    arDocuments.push({
      id: legacy.id,
      documentType: "LEGACY_RECEIVABLE",
      documentNumber: legacy.reference,
      partyId: legacy.customer.id,
      partyName: legacy.customer.name,
      branchName: legacy.branch?.name ?? null,
      issueDate: legacy.transactionDate.toISOString(),
      dueDate: legacy.dueDate ? legacy.dueDate.toISOString() : null,
      daysPastDue: Math.max(0, days),
      bucket: getBucketLabel(days),
      balanceDue: toMoneyNumber(bal),
      currency: legacy.currency,
    });
  }

  // Build AP aging
  const apVendorMap = new Map<string, AgingBucketAccumulator>();
  const apDocuments: Array<{
    id: string;
    documentType: "SUPPLIER_BILL" | "ACCRUED_EXPENSE";
    documentNumber: string;
    partyId: string;
    partyName: string;
    branchName: string | null;
    issueDate: string;
    dueDate: string | null;
    daysPastDue: number;
    bucket: string;
    balanceDue: number;
    currency: string;
  }> = [];

  for (const bill of openBills) {
    const bal = roundMoney(toDec(bill.balanceDue));
    const days = formatIsoDayDiff(bill.dueDate ?? bill.billDate, asOfDate);
    const existing = apVendorMap.get(bill.supplier.id) ?? {
      partyId: bill.supplier.id,
      partyCode: bill.supplier.code,
      partyName: bill.supplier.name,
      current: ZERO_DEC,
      days1To30: ZERO_DEC,
      days31To60: ZERO_DEC,
      days61To90: ZERO_DEC,
      days90Plus: ZERO_DEC,
      total: ZERO_DEC,
      docCount: 0,
    };
    addAmountToBuckets(existing, bal, days);
    apVendorMap.set(bill.supplier.id, existing);
    apDocuments.push({
      id: bill.id,
      documentType: "SUPPLIER_BILL",
      documentNumber: bill.billNumber,
      partyId: bill.supplier.id,
      partyName: bill.supplier.name,
      branchName: bill.branch.name,
      issueDate: bill.billDate.toISOString(),
      dueDate: bill.dueDate ? bill.dueDate.toISOString() : null,
      daysPastDue: Math.max(0, days),
      bucket: getBucketLabel(days),
      balanceDue: toMoneyNumber(bal),
      currency: bill.currency,
    });
  }

  for (const exp of openAccruedExpenses) {
    const bal = roundMoney(toDec(exp.balanceDue));
    const days = formatIsoDayDiff(exp.dueDate ?? exp.expenseDate, asOfDate);
    const partyKey = exp.supplier?.id ?? `VENDOR:${exp.vendorName.toUpperCase()}`;
    const existing = apVendorMap.get(partyKey) ?? {
      partyId: partyKey,
      partyCode: exp.supplier?.code ?? "EXP",
      partyName: exp.supplier?.name ?? exp.vendorName,
      current: ZERO_DEC,
      days1To30: ZERO_DEC,
      days31To60: ZERO_DEC,
      days61To90: ZERO_DEC,
      days90Plus: ZERO_DEC,
      total: ZERO_DEC,
      docCount: 0,
    };
    addAmountToBuckets(existing, bal, days);
    apVendorMap.set(partyKey, existing);
    apDocuments.push({
      id: exp.id,
      documentType: "ACCRUED_EXPENSE",
      documentNumber: exp.expenseNumber,
      partyId: partyKey,
      partyName: existing.partyName,
      branchName: exp.branch.name,
      issueDate: exp.expenseDate.toISOString(),
      dueDate: exp.dueDate ? exp.dueDate.toISOString() : null,
      daysPastDue: Math.max(0, days),
      bucket: getBucketLabel(days),
      balanceDue: toMoneyNumber(bal),
      currency: exp.currency,
    });
  }

  const formatBucketSummary = (map: Map<string, AgingBucketAccumulator>) => {
    const list = Array.from(map.values()).sort((a, b) => b.total.comparedTo(a.total));
    let current = ZERO_DEC;
    let d30 = ZERO_DEC;
    let d60 = ZERO_DEC;
    let d90 = ZERO_DEC;
    let d90Plus = ZERO_DEC;
    let total = ZERO_DEC;
    for (const row of list) {
      current = current.plus(row.current);
      d30 = d30.plus(row.days1To30);
      d60 = d60.plus(row.days31To60);
      d90 = d90.plus(row.days61To90);
      d90Plus = d90Plus.plus(row.days90Plus);
      total = total.plus(row.total);
    }
    return {
      byParty: list.map((r) => ({
        partyId: r.partyId,
        partyCode: r.partyCode,
        partyName: r.partyName,
        current: toMoneyNumber(r.current),
        days1To30: toMoneyNumber(r.days1To30),
        days31To60: toMoneyNumber(r.days31To60),
        days61To90: toMoneyNumber(r.days61To90),
        days90Plus: toMoneyNumber(r.days90Plus),
        total: toMoneyNumber(r.total),
        docCount: r.docCount,
      })),
      totals: {
        current: toMoneyNumber(roundMoney(current)),
        days1To30: toMoneyNumber(roundMoney(d30)),
        days31To60: toMoneyNumber(roundMoney(d60)),
        days61To90: toMoneyNumber(roundMoney(d90)),
        days90Plus: toMoneyNumber(roundMoney(d90Plus)),
        total: toMoneyNumber(roundMoney(total)),
      },
      totalDecimal: roundMoney(total),
    };
  };

  const arSummary = formatBucketSummary(arCustomerMap);
  const apSummary = formatBucketSummary(apVendorMap);

  const glAr = roundMoney(glBySystemCode.get("ACCOUNTS_RECEIVABLE") ?? ZERO_DEC);
  const glAp = roundMoney(glBySystemCode.get("ACCOUNTS_PAYABLE") ?? ZERO_DEC);
  const glGrni = roundMoney(glBySystemCode.get("GRNI_ACCRUED") ?? ZERO_DEC);
  const glInventory = roundMoney(glBySystemCode.get("INVENTORY_ASSET") ?? ZERO_DEC);
  const stockValuation = roundMoney(toDec(stockBalanceAgg._sum.totalValue));

  return {
    company,
    asOfDate: asOfDay,
    receivables: {
      byCustomer: arSummary.byParty,
      documents: arDocuments,
      totals: arSummary.totals,
      glControlBalance: toMoneyNumber(glAr),
      reconciliationDifference: toMoneyNumber(
        roundMoney(arSummary.totalDecimal.minus(glAr))
      ),
    },
    payables: {
      bySupplier: apSummary.byParty,
      documents: apDocuments,
      totals: apSummary.totals,
      glControlBalance: toMoneyNumber(glAp),
      reconciliationDifference: toMoneyNumber(
        roundMoney(apSummary.totalDecimal.minus(glAp))
      ),
    },
    reconciliation: {
      grniAccruedBalance: toMoneyNumber(glGrni),
      glInventoryBalance: toMoneyNumber(glInventory),
      stockValuationTotal: toMoneyNumber(stockValuation),
      inventoryDifference: toMoneyNumber(roundMoney(glInventory.minus(stockValuation))),
    },
  };
}

export async function exportArApAgingCsv(
  actorUserId: string,
  companyId: string,
  kind: "ar" | "ap" | "all",
  rawQuery?: Partial<FinancialReportQueryInput>,
  prismaClient?: PrismaClient
) {
  const report = await getArApAgingReport(actorUserId, companyId, rawQuery, prismaClient);
  const header = [
    "Ledger",
    "Document Type",
    "Document Number",
    "Party",
    "Branch",
    "Issue Date",
    "Due Date",
    "Days Past Due",
    "Bucket",
    "Balance Due",
    "Currency",
  ].join(",");

  const docs = [
    ...(kind === "ar" || kind === "all"
      ? report.receivables.documents.map((d) => ({ ledger: "Accounts Receivable", ...d }))
      : []),
    ...(kind === "ap" || kind === "all"
      ? report.payables.documents.map((d) => ({ ledger: "Accounts Payable", ...d }))
      : []),
  ];

  const rows = docs.map((d) =>
    [
      escapeCsvCell(d.ledger),
      escapeCsvCell(d.documentType),
      escapeCsvCell(d.documentNumber),
      escapeCsvCell(d.partyName),
      escapeCsvCell(d.branchName ?? ""),
      escapeCsvCell(d.issueDate.slice(0, 10)),
      escapeCsvCell(d.dueDate ? d.dueDate.slice(0, 10) : ""),
      escapeCsvCell(String(d.daysPastDue)),
      escapeCsvCell(d.bucket),
      escapeCsvCell(d.balanceDue.toFixed(2)),
      escapeCsvCell(d.currency),
    ].join(",")
  );

  return [header, ...rows].join("\r\n");
}

export async function getAccountingOverviewMetrics(
  actorUserId: string,
  companyId: string,
  prismaClient?: PrismaClient
) {
  const membership = await requireCompanyPermission(
    actorUserId,
    companyId,
    "accounting:read"
  );
  const prisma = prismaClient ?? getPrismaClient();
  await ensureReportSetup(companyId, actorUserId, prisma);

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, currency: true, fiscalYearStartMonth: true },
  });
  if (!company) {
    throw new AccountingServiceError("NOT_FOUND", "Company not found.", 404);
  }

  const branchScope = await resolveAccessibleBranchScope(companyId, membership, prisma);
  const branchLineFilter = buildBranchLineFilter(branchScope);

  const now = new Date();
  const twelveMonthsAgo = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1, 0, 0, 0, 0)
  );
  const currentMonthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0)
  );
  const previousMonthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0)
  );
  const previousMonthEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999)
  );

  const [
    accounts,
    allTimeAggs,
    recentPnlLines,
    recentJournals,
    recentInvoices,
    recentBills,
    recentExpenses,
    recentCustomerPayments,
    recentSupplierPayments,
    recentAuditLogs,
    openPeriods,
  ] = await Promise.all([
    prisma.ledgerAccount.findMany({
      where: { companyId },
      orderBy: { code: "asc" },
    }),
    prisma.journalEntryLine.groupBy({
      by: ["accountId"],
      where: {
        companyId,
        ...branchLineFilter,
        journalEntry: { companyId, status: "POSTED" },
      },
      _sum: { debit: true, credit: true },
    }),
    prisma.journalEntryLine.findMany({
      where: {
        companyId,
        ...branchLineFilter,
        account: { type: { in: ["REVENUE", "EXPENSE"] } },
        journalEntry: {
          companyId,
          status: "POSTED",
          sourceType: { not: "PERIOD_CLOSING" },
          entryDate: { gte: twelveMonthsAgo, lte: now },
        },
      },
      select: {
        debit: true,
        credit: true,
        account: {
          select: { id: true, code: true, name: true, type: true, subType: true },
        },
        journalEntry: { select: { entryDate: true } },
      },
    }),
    prisma.journalEntry.findMany({
      where: { companyId },
      orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
      take: 8,
      select: {
        id: true,
        entryNumber: true,
        entryDate: true,
        sourceType: true,
        description: true,
        totalDebit: true,
        status: true,
      },
    }),
    prisma.salesInvoice.findMany({
      where: { companyId, status: { not: "VOID" } },
      orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
      take: 6,
      select: {
        id: true,
        invoiceNumber: true,
        customerNameSnapshot: true,
        totalAmount: true,
        status: true,
        issueDate: true,
        currency: true,
      },
    }),
    prisma.supplierBill.findMany({
      where: { companyId, status: { not: "VOID" } },
      orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
      take: 6,
      select: {
        id: true,
        billNumber: true,
        supplierNameSnapshot: true,
        totalAmount: true,
        status: true,
        billDate: true,
        currency: true,
      },
    }),
    prisma.expense.findMany({
      where: { companyId, status: { not: "VOID" } },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      take: 6,
      select: {
        id: true,
        expenseNumber: true,
        vendorName: true,
        totalAmount: true,
        status: true,
        expenseDate: true,
        currency: true,
        expenseAccount: { select: { name: true } },
      },
    }),
    prisma.customerPayment.findMany({
      where: { companyId, voidedAt: null },
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      take: 4,
      select: {
        id: true,
        paymentNumber: true,
        amount: true,
        paymentDate: true,
        currency: true,
        customer: { select: { name: true } },
        salesInvoice: { select: { id: true, invoiceNumber: true } },
      },
    }),
    prisma.supplierPayment.findMany({
      where: { companyId, voidedAt: null },
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      take: 4,
      select: {
        id: true,
        paymentNumber: true,
        amount: true,
        paymentDate: true,
        currency: true,
        supplier: { select: { name: true } },
        supplierBill: { select: { id: true, billNumber: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { actor: { select: { name: true, email: true } } },
    }),
    prisma.accountingPeriod.findMany({
      where: { companyId },
      orderBy: [{ fiscalYear: "desc" }, { periodNumber: "desc" }],
      take: 6,
      select: { id: true, name: true, status: true },
    }),
  ]);

  const aggMap = new Map(allTimeAggs.map((a) => [a.accountId, a._sum]));

  let cashAndBankTotal = ZERO_DEC;
  let accountsReceivableTotal = ZERO_DEC;
  let inventoryAssetTotal = ZERO_DEC;
  let accountsPayableTotal = ZERO_DEC;
  let grniAccruedTotal = ZERO_DEC;
  let totalAllTimeRevenue = ZERO_DEC;
  let totalAllTimeCogs = ZERO_DEC;
  let totalAllTimeExpenses = ZERO_DEC;

  for (const acc of accounts) {
    const sum = aggMap.get(acc.id);
    const dr = roundMoney(toDec(sum?.debit));
    const cr = roundMoney(toDec(sum?.credit));
    const bal = computeSignedBalance(acc.normalBalance, dr, cr);

    if (acc.subType === "CASH" || acc.subType === "BANK") {
      cashAndBankTotal = cashAndBankTotal.plus(bal);
    } else if (acc.systemCode === "ACCOUNTS_RECEIVABLE") {
      accountsReceivableTotal = accountsReceivableTotal.plus(bal);
    } else if (acc.systemCode === "INVENTORY_ASSET") {
      inventoryAssetTotal = inventoryAssetTotal.plus(bal);
    } else if (acc.systemCode === "ACCOUNTS_PAYABLE") {
      accountsPayableTotal = accountsPayableTotal.plus(bal);
    } else if (acc.systemCode === "GRNI_ACCRUED") {
      grniAccruedTotal = grniAccruedTotal.plus(bal);
    } else if (acc.type === "REVENUE") {
      totalAllTimeRevenue = totalAllTimeRevenue.plus(bal);
    } else if (acc.type === "EXPENSE" && acc.subType === "COGS") {
      totalAllTimeCogs = totalAllTimeCogs.plus(bal);
    } else if (acc.type === "EXPENSE") {
      totalAllTimeExpenses = totalAllTimeExpenses.plus(bal);
    }
  }

  let currentMonthRevenue = ZERO_DEC;
  let previousMonthRevenue = ZERO_DEC;
  let currentMonthExpenses = ZERO_DEC;
  let previousMonthExpenses = ZERO_DEC;

  const expenseCategoryTotals = new Map<
    string,
    { accountId: string; code: string; name: string; amount: Prisma.Decimal }
  >();
  const dailyTrendMap = new Map<
    string,
    { revenue: Prisma.Decimal; expenses: Prisma.Decimal; net: Prisma.Decimal }
  >();

  for (const line of recentPnlLines) {
    const dt = line.journalEntry.entryDate;
    const dayKey = dt.toISOString().slice(0, 10);
    const dr = toDec(line.debit);
    const cr = toDec(line.credit);

    const trendBucket = dailyTrendMap.get(dayKey) ?? {
      revenue: ZERO_DEC,
      expenses: ZERO_DEC,
      net: ZERO_DEC,
    };

    if (line.account.type === "REVENUE") {
      const amt = cr.minus(dr);
      trendBucket.revenue = trendBucket.revenue.plus(amt);
      if (dt >= currentMonthStart) {
        currentMonthRevenue = currentMonthRevenue.plus(amt);
      } else if (dt >= previousMonthStart && dt <= previousMonthEnd) {
        previousMonthRevenue = previousMonthRevenue.plus(amt);
      }
    } else {
      const amt = dr.minus(cr);
      trendBucket.expenses = trendBucket.expenses.plus(amt);
      if (dt >= currentMonthStart) {
        currentMonthExpenses = currentMonthExpenses.plus(amt);
      } else if (dt >= previousMonthStart && dt <= previousMonthEnd) {
        previousMonthExpenses = previousMonthExpenses.plus(amt);
      }

      const existingCat = expenseCategoryTotals.get(line.account.id) ?? {
        accountId: line.account.id,
        code: line.account.code,
        name: line.account.name,
        amount: ZERO_DEC,
      };
      existingCat.amount = existingCat.amount.plus(amt);
      expenseCategoryTotals.set(line.account.id, existingCat);
    }

    trendBucket.net = trendBucket.revenue.minus(trendBucket.expenses);
    dailyTrendMap.set(dayKey, trendBucket);
  }

  const totalCategorySpend = Array.from(expenseCategoryTotals.values()).reduce(
    (s, c) => (c.amount.gt(0) ? s.plus(c.amount) : s),
    ZERO_DEC
  );

  const expenseBreakdown = Array.from(expenseCategoryTotals.values())
    .filter((c) => c.amount.gt(0))
    .sort((a, b) => b.amount.comparedTo(a.amount))
    .slice(0, 6)
    .map((c) => ({
      accountId: c.accountId,
      code: c.code,
      name: c.name,
      amount: toMoneyNumber(roundMoney(c.amount)),
      sharePct: computePercentRatio(c.amount, totalCategorySpend),
    }));

  const dailySeries = Array.from(dailyTrendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({
      date,
      revenue: toMoneyNumber(roundMoney(val.revenue)),
      expenses: toMoneyNumber(roundMoney(val.expenses)),
      netProfit: toMoneyNumber(roundMoney(val.net)),
    }));

  const recentFinancialTransactions = [
    ...recentInvoices.map((inv) => ({
      id: `inv-${inv.id}`,
      href: `/sales/invoices/${inv.id}`,
      kind: "INVOICE" as const,
      number: inv.invoiceNumber,
      party: inv.customerNameSnapshot,
      category: "Sales Invoice",
      date: inv.issueDate.toISOString(),
      amount: toMoneyNumber(inv.totalAmount),
      direction: "inflow" as const,
      status: inv.status,
      currency: inv.currency,
    })),
    ...recentBills.map((bill) => ({
      id: `bill-${bill.id}`,
      href: `/purchasing/bills/${bill.id}`,
      kind: "BILL" as const,
      number: bill.billNumber,
      party: bill.supplierNameSnapshot,
      category: "Supplier Bill",
      date: bill.billDate.toISOString(),
      amount: toMoneyNumber(bill.totalAmount),
      direction: "outflow" as const,
      status: bill.status,
      currency: bill.currency,
    })),
    ...recentExpenses.map((exp) => ({
      id: `exp-${exp.id}`,
      href: `/expenses`,
      kind: "EXPENSE" as const,
      number: exp.expenseNumber,
      party: exp.vendorName,
      category: exp.expenseAccount.name,
      date: exp.expenseDate.toISOString(),
      amount: toMoneyNumber(exp.totalAmount),
      direction: "outflow" as const,
      status: exp.status,
      currency: exp.currency,
    })),
    ...recentCustomerPayments.map((p) => ({
      id: `cpay-${p.id}`,
      href: `/sales/invoices/${p.salesInvoice.id}`,
      kind: "CUSTOMER_PAYMENT" as const,
      number: p.paymentNumber,
      party: p.customer.name,
      category: `Receipt (${p.salesInvoice.invoiceNumber})`,
      date: p.paymentDate.toISOString(),
      amount: toMoneyNumber(p.amount),
      direction: "inflow" as const,
      status: "PAID",
      currency: p.currency,
    })),
    ...recentSupplierPayments.map((p) => ({
      id: `spay-${p.id}`,
      href: `/purchasing/bills/${p.supplierBill.id}`,
      kind: "SUPPLIER_PAYMENT" as const,
      number: p.paymentNumber,
      party: p.supplier.name,
      category: `Payout (${p.supplierBill.billNumber})`,
      date: p.paymentDate.toISOString(),
      amount: toMoneyNumber(p.amount),
      direction: "outflow" as const,
      status: "PAID",
      currency: p.currency,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 12);

  return {
    company,
    kpis: {
      cashAndBank: toMoneyNumber(roundMoney(cashAndBankTotal)),
      accountsReceivable: toMoneyNumber(roundMoney(accountsReceivableTotal)),
      inventoryAsset: toMoneyNumber(roundMoney(inventoryAssetTotal)),
      accountsPayable: toMoneyNumber(roundMoney(accountsPayableTotal)),
      grniAccrued: toMoneyNumber(roundMoney(grniAccruedTotal)),
      totalRevenue: toMoneyNumber(roundMoney(totalAllTimeRevenue)),
      totalCogs: toMoneyNumber(roundMoney(totalAllTimeCogs)),
      totalOperatingExpenses: toMoneyNumber(roundMoney(totalAllTimeExpenses)),
      netProfit: toMoneyNumber(
        roundMoney(
          totalAllTimeRevenue.minus(totalAllTimeCogs).minus(totalAllTimeExpenses)
        )
      ),
      currentMonthRevenue: toMoneyNumber(roundMoney(currentMonthRevenue)),
      previousMonthRevenue: toMoneyNumber(roundMoney(previousMonthRevenue)),
      currentMonthExpenses: toMoneyNumber(roundMoney(currentMonthExpenses)),
      previousMonthExpenses: toMoneyNumber(roundMoney(previousMonthExpenses)),
    },
    dailySeries,
    expenseBreakdown,
    recentJournals: recentJournals.map((j) => ({
      id: j.id,
      entryNumber: j.entryNumber,
      entryDate: j.entryDate.toISOString(),
      sourceType: j.sourceType,
      description: j.description,
      amount: toMoneyNumber(j.totalDebit),
      status: j.status,
    })),
    recentTransactions: recentFinancialTransactions,
    recentActivity: recentAuditLogs.map((log) => ({
      id: log.id,
      action: log.action,
      targetType: log.targetType,
      targetId: log.targetId,
      actorName: log.actor?.name ?? log.actor?.email ?? "System",
      createdAt: log.createdAt.toISOString(),
    })),
    periods: openPeriods,
  };
}

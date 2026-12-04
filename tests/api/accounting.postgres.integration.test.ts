import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPrismaClient } from "@/db/prisma";
import { Prisma } from "@/generated/prisma/client";
import { TenantAuthorizationError } from "@/lib/auth/tenant";
import {
  createCompanyBranch,
  createCompanyWithOwner,
  updateCompanyProfile,
} from "@/services/company.service";
import { recordStockAdjustment, createStockTransfer } from "@/services/inventory.service";
import {
  actOnPurchaseOrderStatus,
  createPurchaseOrder,
  generateSupplierBillFromPurchaseOrder,
  receivePurchaseOrderGoods,
  recordSupplierPayment,
  reverseSupplierPayment,
} from "@/services/purchasing.service";
import {
  createDirectSalesInvoice,
  recordCustomerPayment,
  reverseCustomerPayment,
  voidSalesInvoice,
} from "@/services/sales.service";
import {
  createExpense,
  createManualJournalEntry,
  listAccountingPeriods,
  listFinancialAccounts,
  listLedgerAccounts,
  postDraftJournalEntry,
  recordExpensePayment,
  reverseJournalEntry,
  transitionAccountingPeriod,
  createCashTransfer,
  voidExpense,
} from "@/services/accounting.service";
import { postSystemJournalEntryInTx } from "@/services/accounting-posting.service";
import {
  getArApAgingReport,
  getBalanceSheetReport,
  getCashFlowReport,
  getProfitAndLossReport,
  getTrialBalanceReport,
} from "@/services/financial-reports.service";

const prisma = getPrismaClient();

describe("Double-entry accounting PostgreSQL integration", () => {
  const runId = randomUUID().slice(0, 8);
  let ownerUserId = "";
  let staffUserId = "";
  let companyId = "";
  let mainBranchId = "";
  let secondBranchId = "";
  let supplierId = "";
  let customerId = "";
  let productId = "";
  let cashAccountId = "";
  let bankAccountId = "";
  let expenseAccountId = "";
  let arAccountId = "";

  beforeAll(async () => {
    const owner = await prisma.user.create({
      data: {
        email: `acct-owner-${runId}@test.local`,
        name: "Accounting Owner",
        emailVerified: true,
      },
    });
    const staff = await prisma.user.create({
      data: {
        email: `acct-staff-${runId}@test.local`,
        name: "Accounting Staff",
        emailVerified: true,
      },
    });
    ownerUserId = owner.id;
    staffUserId = staff.id;

    const created = await createCompanyWithOwner(
      ownerUserId,
      {
        name: `Accounting Test Co ${runId}`,
        industry: "Wholesale",
        currency: "EUR",
        timezone: "UTC",
        branchName: "Main Warehouse",
        branchCode: "MAIN",
      },
      { prisma }
    );
    companyId = created.company.id;
    mainBranchId = created.branch.id;

    await prisma.companyMembership.create({
      data: {
        companyId,
        userId: staffUserId,
        role: "STAFF",
        allBranches: true,
        status: "ACTIVE",
      },
    });

    const branch2 = await createCompanyBranch(
      ownerUserId,
      companyId,
      {
        name: "South Depot",
        code: "SOUTH",
        city: "Munich",
        country: "DE",
        isWarehouse: true,
        isHeadquarters: false,
      },
      prisma
    );
    secondBranchId = branch2.id;

    const unit = await prisma.productUnit.findFirst({
      where: { companyId },
      select: { id: true },
    });
    const product = await prisma.product.create({
      data: {
        companyId,
        sku: `SKU-ACCT-${runId}`,
        skuNormalized: `SKU-ACCT-${runId}`.toUpperCase(),
        name: "Industrial Valve",
        status: "ACTIVE",
        trackInventory: true,
        sellingPrice: new Prisma.Decimal("150.00"),
        purchasePrice: new Prisma.Decimal("80.00"),
        taxRate: new Prisma.Decimal("10.00"),
        unitId: unit!.id,
      },
    });
    productId = product.id;

    const customer = await prisma.customer.create({
      data: {
        companyId,
        code: `CUST-${runId}`,
        name: "EuroTech Manufacturing",
        status: "ACTIVE",
      },
    });
    customerId = customer.id;

    const supplier = await prisma.supplier.create({
      data: {
        companyId,
        code: `SUP-${runId}`,
        name: "Rhein Components GmbH",
        status: "ACTIVE",
      },
    });
    supplierId = supplier.id;

    const coa = await listLedgerAccounts(ownerUserId, companyId, {}, prisma);
    const fin = await listFinancialAccounts(ownerUserId, companyId, prisma);
    expenseAccountId = coa.accounts.find((a) => a.code === "6200")!.id;
    arAccountId = coa.accounts.find((a) => a.code === "1100")!.id;
    cashAccountId = fin.accounts.find((a) => a.accountType === "CASH")!.id;
    bankAccountId = fin.accounts.find((a) => a.accountType === "BANK")!.id;
  });

  afterAll(async () => {
    if (companyId) {
      await prisma.company.deleteMany({ where: { id: companyId } });
    }
    if (ownerUserId || staffUserId) {
      await prisma.user.deleteMany({
        where: { id: { in: [ownerUserId, staffUserId].filter(Boolean) } },
      });
    }
    await prisma.$disconnect();
  });

  it("maintains double-entry integrity across inventory, purchasing, sales, expenses, periods, and statements", async () => {
    // 1. Opening inventory + transfer
    await recordStockAdjustment(
      ownerUserId,
      companyId,
      {
        warehouseId: mainBranchId,
        productId,
        adjustmentType: "OPENING_STOCK",
        quantity: 20,
        unitCost: 80,
        reason: "Initial stock count",
      },
      prisma
    );

    await createStockTransfer(
      ownerUserId,
      companyId,
      {
        sourceWarehouseId: mainBranchId,
        destinationWarehouseId: secondBranchId,
        reason: "Rebalance South depot",
        items: [{ productId, quantity: 4 }],
      },
      prisma
    );

    // 2. Purchasing PO -> Goods Receipt -> Supplier Bill -> Payment -> Reversal -> Re-payment
    const po = await createPurchaseOrder(
      ownerUserId,
      companyId,
      {
        supplierId,
        branchId: mainBranchId,
        items: [
          {
            productId,
            quantity: 10,
            unitCost: 90,
            discountType: "PERCENTAGE",
            discountValue: 0,
            taxRate: 10,
          },
        ],
      },
      prisma
    );
    await actOnPurchaseOrderStatus(
      ownerUserId,
      companyId,
      po.id,
      { action: "ISSUE" },
      prisma
    );
    await receivePurchaseOrderGoods(
      ownerUserId,
      companyId,
      po.id,
      {
        items: [{ purchaseOrderItemId: po.items[0]!.id, quantityReceived: 10 }],
      },
      prisma
    );

    const bill = await generateSupplierBillFromPurchaseOrder(
      ownerUserId,
      companyId,
      po.id,
      {},
      prisma
    );
    const paidBill = await recordSupplierPayment(
      ownerUserId,
      companyId,
      bill.id,
      {
        paymentMethod: "BANK_TRANSFER",
        financialAccountId: bankAccountId,
        amount: 400,
      },
      prisma
    );
    expect(paidBill.balanceDue).toBe(590);

    const reversedBill = await reverseSupplierPayment(
      ownerUserId,
      companyId,
      paidBill.payments[0]!.id,
      { reason: "Bounced wire transfer" },
      prisma
    );
    expect(reversedBill.balanceDue).toBe(990);

    // 3. Direct Sales Invoice -> Payment -> Reversal -> Void -> Second Live Invoice
    const inv1 = await createDirectSalesInvoice(
      ownerUserId,
      companyId,
      {
        customerId,
        branchId: mainBranchId,
        items: [
          {
            productId,
            quantity: 5,
            unitPrice: 150,
            discountType: "PERCENTAGE",
            discountValue: 0,
            taxRate: 10,
          },
        ],
      },
      prisma
    );
    const paidInv1 = await recordCustomerPayment(
      ownerUserId,
      companyId,
      inv1.id,
      {
        paymentMethod: "CASH",
        financialAccountId: cashAccountId,
        amount: 300,
      },
      prisma
    );
    await expect(
      voidSalesInvoice(ownerUserId, companyId, inv1.id, { reason: "Should fail" }, prisma)
    ).rejects.toThrow(/payments/i);

    await reverseCustomerPayment(
      ownerUserId,
      companyId,
      paidInv1.payments[0]!.id,
      { reason: "Check NSF" },
      prisma
    );
    const voidedInv1 = await voidSalesInvoice(
      ownerUserId,
      companyId,
      inv1.id,
      { reason: "Cancelled by customer" },
      prisma
    );
    expect(voidedInv1.status).toBe("VOID");

    const inv2 = await createDirectSalesInvoice(
      ownerUserId,
      companyId,
      {
        customerId,
        branchId: mainBranchId,
        items: [
          {
            productId,
            quantity: 6,
            unitPrice: 160,
            discountType: "PERCENTAGE",
            discountValue: 0,
            taxRate: 10,
          },
        ],
      },
      prisma
    );
    await recordCustomerPayment(
      ownerUserId,
      companyId,
      inv2.id,
      {
        paymentMethod: "BANK_TRANSFER",
        financialAccountId: bankAccountId,
        amount: 500,
      },
      prisma
    );

    // 4. Expenses: ACCRUE + PAY + VOID, plus PAY_NOW expense
    const accruedExp = await createExpense(
      ownerUserId,
      companyId,
      {
        branchId: mainBranchId,
        vendorName: "City Power Co",
        expenseAccountId,
        mode: "ACCRUE",
        subtotal: 200,
        taxAmount: 20,
        description: "Monthly warehouse electricity",
      },
      prisma
    );
    await recordExpensePayment(
      ownerUserId,
      companyId,
      accruedExp.id,
      { paymentMethod: "BANK_TRANSFER", financialAccountId: bankAccountId, amount: 100 },
      prisma
    );
    const voidedExp = await voidExpense(
      ownerUserId,
      companyId,
      accruedExp.id,
      "Duplicate billing",
      prisma
    );
    expect(voidedExp.status).toBe("VOID");

    await createExpense(
      ownerUserId,
      companyId,
      {
        branchId: mainBranchId,
        vendorName: "Warehouse Lease Corp",
        expenseAccountId,
        mode: "PAY_NOW",
        financialAccountId: bankAccountId,
        paymentMethod: "BANK_TRANSFER",
        subtotal: 1200,
        taxAmount: 0,
        description: "November warehouse rent",
      },
      prisma
    );

    // 5. Cash Transfer
    await createCashTransfer(
      ownerUserId,
      companyId,
      {
        fromFinancialAccountId: bankAccountId,
        toFinancialAccountId: cashAccountId,
        amount: 250,
        notes: "Petty cash float",
      },
      prisma
    );

    // 6. Manual JE (control account rejection, draft -> post, reversal & double-reversal rejection)
    await expect(
      createManualJournalEntry(
        ownerUserId,
        companyId,
        {
          entryDate: new Date().toISOString().slice(0, 10),
          description: "Illegal direct AR posting",
          status: "POSTED",
          lines: [
            { accountId: arAccountId, debit: 100, credit: 0 },
            { accountId: expenseAccountId, debit: 0, credit: 100 },
          ],
        },
        prisma
      )
    ).rejects.toThrow(/control account/i);

    const coa = await listLedgerAccounts(ownerUserId, companyId, {}, prisma);
    const bankLedgerId = coa.accounts.find((a) => a.code === "1020")!.id;
    const equityLedgerId = coa.accounts.find((a) => a.code === "3000")!.id;

    const draftJe = await createManualJournalEntry(
      ownerUserId,
      companyId,
      {
        entryDate: new Date().toISOString().slice(0, 10),
        description: "Owner capital injection",
        status: "DRAFT",
        lines: [
          { accountId: bankLedgerId, debit: 10000, credit: 0 },
          { accountId: equityLedgerId, debit: 0, credit: 10000 },
        ],
      },
      prisma
    );
    const postedJe = await postDraftJournalEntry(
      ownerUserId,
      companyId,
      draftJe.id,
      prisma
    );
    expect(postedJe.status).toBe("POSTED");

    const manualAdj = await createManualJournalEntry(
      ownerUserId,
      companyId,
      {
        entryDate: new Date().toISOString().slice(0, 10),
        description: "Temporary accrual",
        status: "POSTED",
        lines: [
          { accountId: expenseAccountId, debit: 50, credit: 0 },
          { accountId: bankLedgerId, debit: 0, credit: 50 },
        ],
      },
      prisma
    );
    await reverseJournalEntry(
      ownerUserId,
      companyId,
      manualAdj.id,
      { reason: "Accrual reversed" },
      prisma
    );
    await expect(
      reverseJournalEntry(
        ownerUserId,
        companyId,
        manualAdj.id,
        { reason: "Double reverse" },
        prisma
      )
    ).rejects.toThrow(/already reversed/i);

    // 7. PostgreSQL Immutability Trigger Verification
    await expect(
      prisma.$executeRaw`UPDATE "journal_entries" SET "description" = 'Tampered' WHERE "id" = ${postedJe.id}`
    ).rejects.toThrow(/immutable/i);

    await expect(
      prisma.$executeRaw`DELETE FROM "journal_entries" WHERE "id" = ${postedJe.id}`
    ).rejects.toThrow(/immutable|cannot be deleted/i);

    // 8. Duplicate Posting Protection
    await expect(
      prisma.$transaction((tx) =>
        postSystemJournalEntryInTx(tx, {
          companyId,
          entryDate: new Date(),
          sourceType: "SALES_INVOICE",
          sourceId: inv2.id,
          description: "Duplicate invoice posting attempt",
          lines: [
            { accountId: bankLedgerId, debit: 10, credit: 0 },
            { accountId: equityLedgerId, debit: 0, credit: 10 },
          ],
        })
      )
    ).rejects.toThrow(/already posted/i);

    // 9. Currency Lock & RBAC
    await expect(
      updateCompanyProfile(
        ownerUserId,
        companyId,
        {
          name: `Accounting Test Co ${runId}`,
          currency: "USD",
          timezone: "UTC",
          fiscalYearStartMonth: 1,
        },
        prisma
      )
    ).rejects.toThrow(/locked/i);

    await expect(
      listLedgerAccounts(staffUserId, companyId, {}, prisma)
    ).rejects.toThrowError(TenantAuthorizationError);

    // 10. Financial Reports & Exact Reconciliations
    const [tb, bs, pnl, cf, aging] = await Promise.all([
      getTrialBalanceReport(ownerUserId, companyId, {}, prisma),
      getBalanceSheetReport(ownerUserId, companyId, {}, prisma),
      getProfitAndLossReport(ownerUserId, companyId, {}, prisma),
      getCashFlowReport(ownerUserId, companyId, {}, prisma),
      getArApAgingReport(ownerUserId, companyId, {}, prisma),
    ]);

    expect(tb.totals.isBalanced).toBe(true);
    expect(tb.totals.endingDebit).toBe(tb.totals.endingCredit);
    expect(bs.summary.isBalanced).toBe(true);
    expect(bs.summary.difference).toBe(0);
    expect(bs.summary.totalAssets).toBe(bs.summary.totalLiabilitiesAndEquity);
    expect(pnl.summary.operatingRevenue).toBe(960);
    expect(cf.summary.beginningCash + cf.summary.netCashChange).toBeCloseTo(
      cf.summary.endingCash,
      2
    );
    expect(aging.receivables.reconciliationDifference).toBe(0);
    expect(aging.payables.reconciliationDifference).toBe(0);
    expect(aging.reconciliation.inventoryDifference).toBe(0);
    expect(aging.reconciliation.grniAccruedBalance).toBe(0);

    // 11. Accounting Period Close & Lock Enforcement
    const periods = await listAccountingPeriods(ownerUserId, companyId, prisma);
    const currentPeriod = periods.periods[0]!;
    await transitionAccountingPeriod(
      ownerUserId,
      companyId,
      currentPeriod.id,
      { action: "CLOSE", closeYearEndToRetainedEarnings: false },
      prisma
    );

    await expect(
      createManualJournalEntry(
        ownerUserId,
        companyId,
        {
          entryDate: currentPeriod.startDate.slice(0, 10),
          description: "Posting into closed period",
          status: "POSTED",
          lines: [
            { accountId: bankLedgerId, debit: 25, credit: 0 },
            { accountId: equityLedgerId, debit: 0, credit: 25 },
          ],
        },
        prisma
      )
    ).rejects.toThrow(/closed/i);

    await transitionAccountingPeriod(
      ownerUserId,
      companyId,
      currentPeriod.id,
      { action: "LOCK", closeYearEndToRetainedEarnings: false },
      prisma
    );
    await expect(
      transitionAccountingPeriod(
        ownerUserId,
        companyId,
        currentPeriod.id,
        { action: "REOPEN", closeYearEndToRetainedEarnings: false },
        prisma
      )
    ).rejects.toThrow(/locked/i);
  }, 30_000);
});

import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { DEMO_COMPANY_SLUGS } from "@/lib/demo-accounts";
import {
  normalizeAccountingCode,
  roundMoney,
  toDec,
  ZERO_DEC,
} from "@/services/accounting.shared";
import {
  getSystemAccountsMapInTx,
  postSystemJournalEntryInTx,
  resolveFinancialAccountInTx,
} from "@/services/accounting-posting.service";

/**
 * Idempotently initializes Chart of Accounts, Financial Accounts, Fiscal Periods,
 * operational Expense/Cash-Transfer fixtures, and full double-entry Journal Entry
 * backfills for seeded companies so all subledgers and GL control accounts reconcile.
 */
export async function seedAccountingForCompanyInTx(
  tx: Prisma.TransactionClient,
  params: {
    companyId: string;
    actorUserId?: string | null;
    includeDemoExpenses?: boolean;
  }
) {
  const { companyId, actorUserId = null, includeDemoExpenses = true } = params;
  const setup = await getSystemAccountsMapInTx(tx, companyId, actorUserId);
  const currency = setup.company.currency;

  const cashAcc = setup.requireBySystemCode("PETTY_CASH");
  const bankAcc = setup.requireBySystemCode("OPERATING_BANK");
  const arAcc = setup.requireBySystemCode("ACCOUNTS_RECEIVABLE");
  const invAcc = setup.requireBySystemCode("INVENTORY_ASSET");
  const inputTaxAcc = setup.requireBySystemCode("INPUT_TAX_RECOVERABLE");
  const apAcc = setup.requireBySystemCode("ACCOUNTS_PAYABLE");
  const grniAcc = setup.requireBySystemCode("GRNI_ACCRUED");
  const outputTaxAcc = setup.requireBySystemCode("SALES_TAX_PAYABLE");
  const ownersCapAcc = setup.requireBySystemCode("OWNERS_CAPITAL");
  const openingEqAcc = setup.requireBySystemCode("OPENING_BALANCE_EQUITY");
  const salesRevAcc = setup.requireBySystemCode("SALES_REVENUE");
  const cogsAcc = setup.requireBySystemCode("COGS");
  const directPurchAcc = setup.requireBySystemCode("DIRECT_PURCHASES");
  const invAdjAcc = setup.requireBySystemCode("INVENTORY_ADJUSTMENT");
  const varianceAcc = setup.requireBySystemCode("PURCHASE_VARIANCE");

  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const earliestPeriodDate = new Date(Date.UTC(currentYear, 0, 2, 12, 0, 0, 0));

  // Ensure periods exist for current fiscal year
  for (let m = 0; m < 12; m += 1) {
    const startDate = new Date(Date.UTC(currentYear, m, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(currentYear, m + 1, 0, 23, 59, 59, 999));
    const shortMonth = startDate.toLocaleString("en-US", {
      month: "short",
      timeZone: "UTC",
    });
    const fiscalYear = currentYear;
    const periodNumber = m + 1;
    await tx.accountingPeriod.upsert({
      where: {
        companyId_fiscalYear_periodNumber: {
          companyId,
          fiscalYear,
          periodNumber,
        },
      },
      update: {},
      create: {
        companyId,
        name: `${shortMonth} ${currentYear}`,
        fiscalYear,
        periodNumber,
        startDate,
        endDate,
        status: "OPEN",
      },
    });
  }

  // 1. Seed initial capital / cash deposit for live companies
  const defaultBranch = await tx.branch.findFirst({
    where: { companyId, isActive: true },
    orderBy: [{ isHeadquarters: "desc" }, { createdAt: "asc" }],
    select: { id: true, code: true, name: true },
  });

  if (includeDemoExpenses) {
    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: defaultBranch?.id ?? null,
      entryDate: earliestPeriodDate,
      sourceType: "OPENING_BALANCE",
      sourceId: `${companyId}-OPENING-CAPITAL`,
      reference: "OB-CAP-2026",
      description: "Opening working capital and bank funding deposit",
      currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: [
        {
          accountId: bankAcc.id,
          debit: new Prisma.Decimal("85000.00"),
          description: "Initial operating checking deposit",
        },
        {
          accountId: cashAcc.id,
          debit: new Prisma.Decimal("4500.00"),
          description: "Initial branch petty cash float",
        },
        {
          accountId: ownersCapAcc.id,
          credit: new Prisma.Decimal("89500.00"),
          description: "Paid-in owner capital",
        },
      ],
    });
  }

  // 2. Backfill missing SALE_OUT stock movements for any non-void seeded invoice (e.g. INV-2026-0102)
  const seededInvoices = await tx.salesInvoice.findMany({
    where: { companyId, status: { not: "VOID" } },
    orderBy: [{ issueDate: "asc" }, { createdAt: "asc" }],
    include: {
      customer: { select: { id: true, name: true } },
      items: {
        orderBy: { lineNumber: "asc" },
        include: {
          product: {
            select: {
              id: true,
              sku: true,
              trackInventory: true,
              purchasePrice: true,
            },
          },
        },
      },
      stockMovements: {
        where: { movementType: "SALE_OUT" },
        select: { id: true, totalCost: true },
      },
    },
  });

  for (const inv of seededInvoices) {
    if (inv.stockMovements.length === 0) {
      for (const item of inv.items) {
        if (!item.product.trackInventory) continue;

        const existingBalance = await tx.stockBalance.findUnique({
          where: {
            companyId_productId_warehouseId: {
              companyId,
              productId: item.productId,
              warehouseId: inv.branchId,
            },
          },
        });
        if (!existingBalance) continue;

        const qty = item.quantity;
        const unitCost = existingBalance.averageCost.gt(0)
          ? existingBalance.averageCost
          : toDec(item.unitCostAtSale ?? item.product.purchasePrice);
        const qtyBefore = existingBalance.quantityOnHand;
        const qtyAfter = qtyBefore.minus(qty);
        const moveCost = roundMoney(qty.times(unitCost));
        const nextTotalValue = qtyAfter.lte(0)
          ? ZERO_DEC
          : roundMoney(qtyAfter.times(existingBalance.averageCost));

        await tx.stockBalance.update({
          where: { id: existingBalance.id },
          data: {
            quantityOnHand: qtyAfter,
            totalValue: nextTotalValue,
            lastMovementAt: inv.issueDate,
          },
        });

        await tx.stockMovement.create({
          data: {
            companyId,
            productId: item.productId,
            warehouseId: inv.branchId,
            movementType: "SALE_OUT",
            quantity: qty,
            quantityDelta: qty.negated(),
            quantityBefore: qtyBefore,
            quantityAfter: qtyAfter,
            unitCost,
            totalCost: moveCost,
            referenceNumber: inv.invoiceNumber,
            reason: `Backfilled inventory issue for seeded invoice ${inv.invoiceNumber}`,
            salesInvoiceId: inv.id,
            createdById: actorUserId,
            occurredAt: inv.issueDate,
          },
        });

        if (!item.unitCostAtSale) {
          await tx.salesInvoiceItem.update({
            where: { id: item.id },
            data: { unitCostAtSale: unitCost },
          });
        }
      }
    }
  }

  // 3. Backfill Stock Adjustments
  const adjustments = await tx.stockAdjustment.findMany({
    where: { companyId },
    orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    include: {
      product: { select: { sku: true, trackInventory: true } },
    },
  });

  for (const adj of adjustments) {
    if (!adj.product.trackInventory) continue;
    const val = roundMoney(toDec(adj.totalCost));
    if (val.eq(0)) continue;
    const offsetAcc = adj.adjustmentType === "OPENING_STOCK" ? openingEqAcc : invAdjAcc;
    const isDecrease = adj.adjustmentType === "DECREASE";

    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: adj.warehouseId,
      entryDate: adj.occurredAt,
      sourceType: "STOCK_ADJUSTMENT",
      sourceId: adj.id,
      reference: adj.referenceNumber,
      description: `Stock adjustment ${adj.referenceNumber} (${adj.adjustmentType}) - ${adj.product.sku}`,
      currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: isDecrease
        ? [
            { accountId: offsetAcc.id, branchId: adj.warehouseId, debit: val },
            { accountId: invAcc.id, branchId: adj.warehouseId, credit: val },
          ]
        : [
            { accountId: invAcc.id, branchId: adj.warehouseId, debit: val },
            { accountId: offsetAcc.id, branchId: adj.warehouseId, credit: val },
          ],
    });
  }

  // 4. Backfill Stock Transfers
  const transfers = await tx.stockTransfer.findMany({
    where: { companyId, status: "COMPLETED" },
    orderBy: [{ transferredAt: "asc" }, { createdAt: "asc" }],
    include: {
      sourceWarehouse: { select: { code: true } },
      destinationWarehouse: { select: { code: true } },
      items: { select: { totalCost: true } },
    },
  });

  for (const trf of transfers) {
    const totalVal = roundMoney(
      trf.items.reduce((s, i) => s.plus(toDec(i.totalCost)), ZERO_DEC)
    );
    if (totalVal.eq(0)) continue;
    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: trf.sourceWarehouseId,
      entryDate: trf.transferredAt,
      sourceType: "STOCK_TRANSFER",
      sourceId: trf.id,
      reference: trf.referenceNumber,
      description: `Stock transfer ${trf.referenceNumber}: ${trf.sourceWarehouse.code} -> ${trf.destinationWarehouse.code}`,
      currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: [
        {
          accountId: invAcc.id,
          branchId: trf.destinationWarehouseId,
          debit: totalVal,
          description: `Transfer in (${trf.destinationWarehouse.code})`,
        },
        {
          accountId: invAcc.id,
          branchId: trf.sourceWarehouseId,
          credit: totalVal,
          description: `Transfer out (${trf.sourceWarehouse.code})`,
        },
      ],
    });
  }

  // 5. Backfill Purchase Receipts (GRNI)
  const receipts = await tx.purchaseReceipt.findMany({
    where: { companyId },
    orderBy: [{ receivedAt: "asc" }, { createdAt: "asc" }],
    include: {
      purchaseOrder: { select: { poNumber: true, currency: true } },
      items: {
        include: { product: { select: { trackInventory: true } } },
      },
    },
  });

  for (const rec of receipts) {
    let tracked = ZERO_DEC;
    let nonTracked = ZERO_DEC;
    for (const ri of rec.items) {
      const c = roundMoney(toDec(ri.totalCost));
      if (ri.product.trackInventory) {
        tracked = tracked.plus(c);
      } else {
        nonTracked = nonTracked.plus(c);
      }
    }
    tracked = roundMoney(tracked);
    nonTracked = roundMoney(nonTracked);
    const total = roundMoney(tracked.plus(nonTracked));
    if (total.eq(0)) continue;

    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: rec.warehouseId,
      entryDate: rec.receivedAt,
      sourceType: "PURCHASE_RECEIPT",
      sourceId: rec.id,
      reference: rec.receiptNumber,
      description: `Goods receipt ${rec.receiptNumber} for PO ${rec.purchaseOrder.poNumber}`,
      currency: rec.purchaseOrder.currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: [
        ...(tracked.gt(0)
          ? [{ accountId: invAcc.id, branchId: rec.warehouseId, debit: tracked }]
          : []),
        ...(nonTracked.gt(0)
          ? [
              {
                accountId: directPurchAcc.id,
                branchId: rec.warehouseId,
                supplierId: rec.supplierId,
                debit: nonTracked,
              },
            ]
          : []),
        {
          accountId: grniAcc.id,
          branchId: rec.warehouseId,
          supplierId: rec.supplierId,
          credit: total,
        },
      ],
    });
  }

  // 6. Backfill Supplier Bills & Supplier Payments
  const bills = await tx.supplierBill.findMany({
    where: { companyId, status: { not: "VOID" } },
    orderBy: [{ billDate: "asc" }, { createdAt: "asc" }],
    include: {
      items: {
        select: {
          quantity: true,
          grossAmount: true,
          discountAmount: true,
          purchaseOrderItemId: true,
        },
      },
      purchaseOrder: { select: { poNumber: true } },
    },
  });

  for (const bill of bills) {
    const netBeforeTax = roundMoney(toDec(bill.totalAmount).minus(toDec(bill.taxTotal)));
    const debitAccount = bill.purchaseOrderId ? grniAcc : directPurchAcc;
    let primaryDebit = netBeforeTax;
    let variance = ZERO_DEC;

    if (bill.purchaseOrderId) {
      const poLineSum = roundMoney(
        bill.items.reduce(
          (s, i) => s.plus(toDec(i.grossAmount).minus(toDec(i.discountAmount))),
          ZERO_DEC
        )
      );
      if (poLineSum.gt(0)) {
        primaryDebit = poLineSum;
        variance = roundMoney(netBeforeTax.minus(poLineSum));
      }
    }

    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: bill.branchId,
      entryDate: bill.billDate,
      sourceType: "SUPPLIER_BILL",
      sourceId: bill.id,
      reference: bill.billNumber,
      description: bill.purchaseOrder
        ? `Supplier bill ${bill.billNumber} against PO ${bill.purchaseOrder.poNumber}`
        : `Direct supplier bill ${bill.billNumber}`,
      currency: bill.currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: [
        ...(primaryDebit.gt(0)
          ? [
              {
                accountId: debitAccount.id,
                branchId: bill.branchId,
                supplierId: bill.supplierId,
                debit: primaryDebit,
              },
            ]
          : []),
        ...(toDec(bill.taxTotal).gt(0)
          ? [
              {
                accountId: inputTaxAcc.id,
                branchId: bill.branchId,
                debit: roundMoney(toDec(bill.taxTotal)),
              },
            ]
          : []),
        ...(variance.gt(0)
          ? [{ accountId: varianceAcc.id, branchId: bill.branchId, debit: variance }]
          : variance.lt(0)
            ? [
                {
                  accountId: varianceAcc.id,
                  branchId: bill.branchId,
                  credit: variance.abs(),
                },
              ]
            : []),
        {
          accountId: apAcc.id,
          branchId: bill.branchId,
          supplierId: bill.supplierId,
          credit: roundMoney(toDec(bill.totalAmount)),
        },
      ],
    });
  }

  const supplierPayments = await tx.supplierPayment.findMany({
    where: { companyId, voidedAt: null },
    orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }],
    include: { supplierBill: { select: { billNumber: true } } },
  });

  for (const sp of supplierPayments) {
    const finAcc = await resolveFinancialAccountInTx(tx, companyId, {
      financialAccountId: sp.financialAccountId,
      paymentMethod: sp.paymentMethod,
      currency: sp.currency,
      actorUserId,
    });
    if (!sp.financialAccountId) {
      await tx.supplierPayment.update({
        where: { id_companyId: { id: sp.id, companyId } },
        data: { financialAccountId: finAcc.id },
      });
    }
    const amt = roundMoney(toDec(sp.amount));
    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: sp.branchId,
      entryDate: sp.paymentDate,
      sourceType: "SUPPLIER_PAYMENT",
      sourceId: sp.id,
      reference: sp.paymentNumber,
      description: `Supplier payment ${sp.paymentNumber} for ${sp.supplierBill.billNumber}`,
      currency: sp.currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: [
        {
          accountId: apAcc.id,
          branchId: sp.branchId,
          supplierId: sp.supplierId,
          debit: amt,
        },
        {
          accountId: finAcc.ledgerAccountId,
          branchId: sp.branchId,
          supplierId: sp.supplierId,
          credit: amt,
        },
      ],
    });
  }

  // 7. Backfill Sales Invoices (refreshing movements if any just created) & Customer Payments
  const refreshedInvoices = await tx.salesInvoice.findMany({
    where: { companyId, status: { not: "VOID" } },
    orderBy: [{ issueDate: "asc" }, { createdAt: "asc" }],
    include: {
      customer: { select: { name: true } },
      stockMovements: {
        where: { movementType: "SALE_OUT" },
        select: { totalCost: true },
      },
    },
  });

  for (const inv of refreshedInvoices) {
    const totalAmount = roundMoney(toDec(inv.totalAmount));
    const taxTotal = roundMoney(toDec(inv.taxTotal));
    const netRevenue = roundMoney(totalAmount.minus(taxTotal));
    const cogsTotal = roundMoney(
      inv.stockMovements.reduce((s, m) => s.plus(toDec(m.totalCost)), ZERO_DEC)
    );

    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: inv.branchId,
      entryDate: inv.issueDate,
      sourceType: "SALES_INVOICE",
      sourceId: inv.id,
      reference: inv.invoiceNumber,
      description: `Sales invoice ${inv.invoiceNumber} (${inv.customer.name})`,
      currency: inv.currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: [
        {
          accountId: arAcc.id,
          branchId: inv.branchId,
          customerId: inv.customerId,
          debit: totalAmount,
        },
        ...(netRevenue.gt(0)
          ? [
              {
                accountId: salesRevAcc.id,
                branchId: inv.branchId,
                customerId: inv.customerId,
                credit: netRevenue,
              },
            ]
          : []),
        ...(taxTotal.gt(0)
          ? [{ accountId: outputTaxAcc.id, branchId: inv.branchId, credit: taxTotal }]
          : []),
        ...(cogsTotal.gt(0)
          ? [
              {
                accountId: cogsAcc.id,
                branchId: inv.branchId,
                customerId: inv.customerId,
                debit: cogsTotal,
              },
              { accountId: invAcc.id, branchId: inv.branchId, credit: cogsTotal },
            ]
          : []),
      ],
    });
  }

  const customerPayments = await tx.customerPayment.findMany({
    where: { companyId, voidedAt: null },
    orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }],
    include: { salesInvoice: { select: { invoiceNumber: true } } },
  });

  for (const cp of customerPayments) {
    const finAcc = await resolveFinancialAccountInTx(tx, companyId, {
      financialAccountId: cp.financialAccountId,
      paymentMethod: cp.paymentMethod,
      currency: cp.currency,
      actorUserId,
    });
    if (!cp.financialAccountId) {
      await tx.customerPayment.update({
        where: { id_companyId: { id: cp.id, companyId } },
        data: { financialAccountId: finAcc.id },
      });
    }
    const amt = roundMoney(toDec(cp.amount));
    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: cp.branchId,
      entryDate: cp.paymentDate,
      sourceType: "CUSTOMER_PAYMENT",
      sourceId: cp.id,
      reference: cp.paymentNumber,
      description: `Customer payment ${cp.paymentNumber} for ${cp.salesInvoice.invoiceNumber}`,
      currency: cp.currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: [
        {
          accountId: finAcc.ledgerAccountId,
          branchId: cp.branchId,
          customerId: cp.customerId,
          debit: amt,
        },
        {
          accountId: arAcc.id,
          branchId: cp.branchId,
          customerId: cp.customerId,
          credit: amt,
        },
      ],
    });
  }

  // 8. Standalone legacy AR receivables opening entry (e.g. INV-NS-944, INV-NS-912)
  const legacyArRows = await tx.customerTransaction.findMany({
    where: {
      companyId,
      salesInvoiceId: null,
      customerPaymentId: null,
      type: "INVOICE",
      status: { in: ["PENDING", "PARTIAL", "OVERDUE"] },
    },
  });
  const legacyArTotal = roundMoney(
    legacyArRows.reduce((s, r) => s.plus(toDec(r.amount)), ZERO_DEC)
  );
  if (legacyArTotal.gt(0)) {
    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: defaultBranch?.id ?? null,
      entryDate: earliestPeriodDate,
      sourceType: "OPENING_BALANCE",
      sourceId: `${companyId}-LEGACY-AR`,
      reference: "OB-AR-LEGACY",
      description: "Opening accounts receivable balances carried forward",
      currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: [
        {
          accountId: arAcc.id,
          debit: legacyArTotal,
          description: "Legacy open customer invoices carried forward",
        },
        {
          accountId: openingEqAcc.id,
          credit: legacyArTotal,
          description: "Opening balance equity offset",
        },
      ],
    });
  }

  // 9. Ensure exact GL Inventory === SUM(StockBalance.totalValue) after legacy seed backfill
  const stockAgg = await tx.stockBalance.aggregate({
    where: { companyId },
    _sum: { totalValue: true },
  });
  const invGlAgg = await tx.journalEntryLine.aggregate({
    where: {
      companyId,
      accountId: invAcc.id,
      journalEntry: { companyId, status: "POSTED" },
    },
    _sum: { debit: true, credit: true },
  });
  const stockValuationTotal = roundMoney(toDec(stockAgg._sum.totalValue));
  const invGlBalance = roundMoney(
    toDec(invGlAgg._sum.debit).minus(toDec(invGlAgg._sum.credit))
  );
  const invReconDiff = roundMoney(stockValuationTotal.minus(invGlBalance));
  if (!invReconDiff.eq(0)) {
    await postSystemJournalEntryInTx(tx, {
      companyId,
      branchId: defaultBranch?.id ?? null,
      entryDate: earliestPeriodDate,
      sourceType: "OPENING_BALANCE",
      sourceId: `${companyId}-INVENTORY-RECON`,
      reference: "OB-INV-RECON",
      description: "Seed inventory subledger valuation reconciliation to GL",
      currency,
      postedById: actorUserId,
      createdById: actorUserId,
      onDuplicate: "RETURN_EXISTING",
      lines: invReconDiff.gt(0)
        ? [
            { accountId: invAcc.id, debit: invReconDiff },
            { accountId: openingEqAcc.id, credit: invReconDiff },
          ]
        : [
            { accountId: openingEqAcc.id, debit: invReconDiff.abs() },
            { accountId: invAcc.id, credit: invReconDiff.abs() },
          ],
    });
  }

  // 10. Seed sample Cash Transfer & Expense records for live /expenses and /accounting views
  if (includeDemoExpenses && defaultBranch) {
    const bankFinancial = setup.financialAccounts.find((f) => f.accountType === "BANK");
    const cashFinancial = setup.financialAccounts.find((f) => f.accountType === "CASH");

    if (bankFinancial && cashFinancial) {
      const existingTransfer = await tx.cashTransfer.findUnique({
        where: {
          companyId_transferNumberNormalized: {
            companyId,
            transferNumberNormalized: "CTR-2026-001",
          },
        },
        select: { id: true },
      });

      if (!existingTransfer) {
        const transferDate = new Date(
          Date.UTC(currentYear, now.getUTCMonth(), 3, 10, 0, 0)
        );
        const transferAmount = new Prisma.Decimal("1200.00");
        const transfer = await tx.cashTransfer.create({
          data: {
            companyId,
            branchId: defaultBranch.id,
            transferNumber: "CTR-2026-001",
            transferNumberNormalized: "CTR-2026-001",
            transferDate,
            fromFinancialAccountId: bankFinancial.id,
            toFinancialAccountId: cashFinancial.id,
            amount: transferAmount,
            currency,
            referenceNumber: "XFER-BANK-PETTY-01",
            notes: "Monthly petty cash register replenishment",
            createdById: actorUserId,
          },
        });

        await postSystemJournalEntryInTx(tx, {
          companyId,
          branchId: defaultBranch.id,
          entryDate: transferDate,
          sourceType: "CASH_TRANSFER",
          sourceId: transfer.id,
          reference: transfer.transferNumber,
          description: `Cash transfer ${transfer.transferNumber}: ${bankFinancial.name} -> ${cashFinancial.name}`,
          currency,
          postedById: actorUserId,
          createdById: actorUserId,
          onDuplicate: "RETURN_EXISTING",
          lines: [
            { accountId: cashFinancial.ledgerAccountId, debit: transferAmount },
            { accountId: bankFinancial.ledgerAccountId, credit: transferAmount },
          ],
        });
      }
    }

    const demoExpenses: Array<{
      expenseNumber: string;
      dayOfMonth: number;
      vendorName: string;
      accountCode: string;
      subtotal: string;
      tax: string;
      mode: "PAY_NOW" | "ACCRUE";
      method: PaymentMethod;
      description: string;
    }> = [
      {
        expenseNumber: "EXP-2026-001",
        dayOfMonth: 4,
        vendorName: "Apex Cloud Infrastructure",
        accountCode: "6300",
        subtotal: "640.00",
        tax: "0.00",
        mode: "PAY_NOW",
        method: "CARD",
        description: "ERP hosting, PostgreSQL clusters, and telemetry backups",
      },
      {
        expenseNumber: "EXP-2026-002",
        dayOfMonth: 7,
        vendorName: "Seattle Logistics Park LLC",
        accountCode: "6200",
        subtotal: "3800.00",
        tax: "0.00",
        mode: "PAY_NOW",
        method: "BANK_TRANSFER",
        description: "Main hub warehouse lease and utilities",
      },
      {
        expenseNumber: "EXP-2026-003",
        dayOfMonth: 12,
        vendorName: "Cascade Freight Carriers",
        accountCode: "6100",
        subtotal: "1450.00",
        tax: "116.00",
        mode: "ACCRUE",
        method: "BANK_TRANSFER",
        description: "Regional outbound LTL pallet shipments",
      },
      {
        expenseNumber: "EXP-2026-004",
        dayOfMonth: 15,
        vendorName: "Northstar Benefits & Payroll",
        accountCode: "6400",
        subtotal: "9200.00",
        tax: "0.00",
        mode: "PAY_NOW",
        method: "BANK_TRANSFER",
        description: "Warehouse fulfillment & operations biweekly payroll",
      },
      {
        expenseNumber: "EXP-2026-005",
        dayOfMonth: 18,
        vendorName: "Pacific Packaging & Labels",
        accountCode: "6600",
        subtotal: "310.00",
        tax: "24.80",
        mode: "PAY_NOW",
        method: "CASH",
        description: "Thermal shipping labels, strapping, and corrugated cartons",
      },
    ];

    const fallbackBank = bankFinancial ?? cashFinancial;
    for (const def of demoExpenses) {
      const normalized = normalizeAccountingCode(def.expenseNumber);
      const exists = await tx.expense.findUnique({
        where: {
          companyId_expenseNumberNormalized: {
            companyId,
            expenseNumberNormalized: normalized,
          },
        },
        select: { id: true },
      });
      if (exists) continue;

      const categoryAcc =
        setup.byCode.get(def.accountCode) ??
        setup.requireBySystemCode("OPERATING_EXPENSES");
      const subtotal = new Prisma.Decimal(def.subtotal);
      const taxAmount = new Prisma.Decimal(def.tax);
      const totalAmount = roundMoney(subtotal.plus(taxAmount));
      const expenseDate = new Date(
        Date.UTC(
          currentYear,
          now.getUTCMonth(),
          Math.min(def.dayOfMonth, now.getUTCDate()),
          14,
          0,
          0
        )
      );
      const dueDate = new Date(expenseDate.getTime() + 15 * 86_400_000);

      const chosenFinancial =
        def.mode === "PAY_NOW"
          ? def.method === "CASH"
            ? (cashFinancial ?? fallbackBank)
            : fallbackBank
          : null;

      const expense = await tx.expense.create({
        data: {
          companyId,
          branchId: defaultBranch.id,
          expenseNumber: def.expenseNumber,
          expenseNumberNormalized: normalized,
          expenseDate,
          dueDate,
          status: def.mode === "PAY_NOW" ? "PAID" : "POSTED",
          vendorName: def.vendorName,
          expenseAccountId: categoryAcc.id,
          financialAccountId: chosenFinancial?.id ?? null,
          paymentMethod: def.mode === "PAY_NOW" ? def.method : null,
          currency,
          subtotal,
          taxAmount,
          totalAmount,
          paidAmount: def.mode === "PAY_NOW" ? totalAmount : ZERO_DEC,
          balanceDue: def.mode === "PAY_NOW" ? ZERO_DEC : totalAmount,
          description: def.description,
          approvedAt: expenseDate,
          approvedById: actorUserId,
          createdById: actorUserId,
        },
      });

      if (def.mode === "PAY_NOW" && chosenFinancial) {
        await tx.expensePayment.create({
          data: {
            companyId,
            expenseId: expense.id,
            branchId: defaultBranch.id,
            financialAccountId: chosenFinancial.id,
            paymentNumber: `EXPP-${def.expenseNumber.slice(4)}`,
            paymentNumberNormalized: `EXPP-${def.expenseNumber.slice(4)}`,
            paymentDate: expenseDate,
            paymentMethod: def.method,
            amount: totalAmount,
            currency,
            recordedById: actorUserId,
          },
        });
      }

      const creditTargetId =
        def.mode === "PAY_NOW" && chosenFinancial
          ? chosenFinancial.ledgerAccountId
          : apAcc.id;

      await postSystemJournalEntryInTx(tx, {
        companyId,
        branchId: defaultBranch.id,
        entryDate: expenseDate,
        sourceType: "EXPENSE",
        sourceId: expense.id,
        reference: expense.expenseNumber,
        description: `Expense ${expense.expenseNumber} - ${def.vendorName}: ${def.description}`,
        currency,
        postedById: actorUserId,
        createdById: actorUserId,
        onDuplicate: "RETURN_EXISTING",
        lines: [
          { accountId: categoryAcc.id, branchId: defaultBranch.id, debit: subtotal },
          ...(taxAmount.gt(0)
            ? [
                {
                  accountId: inputTaxAcc.id,
                  branchId: defaultBranch.id,
                  debit: taxAmount,
                },
              ]
            : []),
          { accountId: creditTargetId, branchId: defaultBranch.id, credit: totalAmount },
        ],
      });
    }
  }
}

export async function runSeedAccountingBackfill(prisma: PrismaClient) {
  const companies = await prisma.company.findMany({
    where: { slug: { in: [...DEMO_COMPANY_SLUGS] } },
    select: { id: true, slug: true, name: true },
  });

  for (const company of companies) {
    const owner = await prisma.companyMembership.findFirst({
      where: { companyId: company.id, role: "OWNER" },
      select: { userId: true },
    });
    const isDemoNorthstar =
      company.slug === "northstar-supply" || company.name.includes("Northstar");

    await prisma.$transaction(
      (tx) =>
        seedAccountingForCompanyInTx(tx, {
          companyId: company.id,
          actorUserId: owner?.userId ?? null,
          includeDemoExpenses: isDemoNorthstar,
        }),
      {
        maxWait: 15_000,
        timeout: 60_000,
      }
    );
  }
}

import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import {
  AccountingServiceError,
  allocateProportionallyByWeight,
  assertBalancedJournalLines,
  computePercentRatio,
  computeSignedBalance,
  roundMoney,
  toDec,
  toMoneyNumber,
  toMoneyString,
} from "@/services/accounting.shared";
import {
  cashTransferInputSchema,
  expenseInputSchema,
  manualJournalEntryInputSchema,
} from "@/validation/accounting.schema";

describe("accounting.shared decimal math & double-entry invariants", () => {
  it("rounds and formats Prisma.Decimal money values accurately", () => {
    expect(toMoneyNumber(new Prisma.Decimal("12.345"))).toBe(12.35);
    expect(toMoneyString(new Prisma.Decimal("12.3"))).toBe("12.30");
    expect(roundMoney(toDec("0.1").plus(toDec("0.2"))).toFixed(2)).toBe("0.30");
  });

  it("allocates document discounts proportionally without losing a cent", () => {
    const allocations = allocateProportionallyByWeight(new Prisma.Decimal("10.00"), [
      new Prisma.Decimal("100.00"),
      new Prisma.Decimal("100.00"),
      new Prisma.Decimal("100.00"),
    ]);
    expect(allocations.map((a) => a.toFixed(2))).toEqual(["3.33", "3.33", "3.34"]);
    const sum = allocations.reduce((s, a) => s.plus(a), new Prisma.Decimal(0));
    expect(sum.toFixed(2)).toBe("10.00");
  });

  it("computes signed balances according to normal balance side", () => {
    expect(
      computeSignedBalance(
        "DEBIT",
        new Prisma.Decimal("500.00"),
        new Prisma.Decimal("125.00")
      ).toFixed(2)
    ).toBe("375.00");
    expect(
      computeSignedBalance(
        "CREDIT",
        new Prisma.Decimal("100.00"),
        new Prisma.Decimal("450.00")
      ).toFixed(2)
    ).toBe("350.00");
    expect(computePercentRatio(new Prisma.Decimal("25"), new Prisma.Decimal("200"))).toBe(
      12.5
    );
  });

  it("enforces double-entry balance equality and line validity", () => {
    const balanced = assertBalancedJournalLines([
      { debit: new Prisma.Decimal("250.25"), credit: new Prisma.Decimal("0") },
      { debit: new Prisma.Decimal("0"), credit: new Prisma.Decimal("250.25") },
    ]);
    expect(balanced.totalDebit.toFixed(2)).toBe("250.25");
    expect(balanced.totalCredit.toFixed(2)).toBe("250.25");

    expect(() =>
      assertBalancedJournalLines([
        { debit: new Prisma.Decimal("100"), credit: new Prisma.Decimal("0") },
      ])
    ).toThrowError(AccountingServiceError);

    expect(() =>
      assertBalancedJournalLines([
        { debit: new Prisma.Decimal("100"), credit: new Prisma.Decimal("0") },
        { debit: new Prisma.Decimal("0"), credit: new Prisma.Decimal("99.99") },
      ])
    ).toThrowError(/out of balance/i);

    expect(() =>
      assertBalancedJournalLines([
        { debit: new Prisma.Decimal("50"), credit: new Prisma.Decimal("50") },
        { debit: new Prisma.Decimal("0"), credit: new Prisma.Decimal("0") },
      ])
    ).toThrowError(AccountingServiceError);
  });
});

describe("accounting Zod schemas", () => {
  it("rejects unbalanced manual journal entries", () => {
    const res = manualJournalEntryInputSchema.safeParse({
      entryDate: "2026-11-20",
      description: "Test unbalanced",
      lines: [
        { accountId: "acc1", debit: 100, credit: 0 },
        { accountId: "acc2", debit: 0, credit: 90 },
      ],
    });
    expect(res.success).toBe(false);
  });

  it("rejects transfers to the same financial account", () => {
    const res = cashTransferInputSchema.safeParse({
      fromFinancialAccountId: "fa1",
      toFinancialAccountId: "fa1",
      amount: 100,
    });
    expect(res.success).toBe(false);
  });

  it("requires payment method or financial account for PAY_NOW expenses", () => {
    const res = expenseInputSchema.safeParse({
      branchId: "b1",
      vendorName: "Test Vendor",
      expenseAccountId: "acc1",
      mode: "PAY_NOW",
      subtotal: 50,
      description: "Office supplies",
    });
    expect(res.success).toBe(false);
  });
});

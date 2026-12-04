import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  CommercialServiceError,
  computeCommercialDocumentTotals,
  escapeCsvCell,
  escapeHtml,
  normalizeDocumentNumber,
} from "@/services/commercial.shared";
import {
  customerPaymentInputSchema,
  salesOrderInputSchema,
} from "@/validation/sales.schema";
import {
  purchaseOrderInputSchema,
  receivePurchaseGoodsSchema,
} from "@/validation/purchasing.schema";

describe("commercial.shared calculations and helpers", () => {
  it("computes line discounts, proportional document discount, and line taxes accurately", () => {
    const result = computeCommercialDocumentTotals({
      discountType: "PERCENTAGE",
      discountValue: 10,
      lines: [
        {
          quantity: 2,
          unitAmount: 100,
          discountType: "FIXED",
          discountValue: 20, // net before doc = 180
          taxRate: 10,
        },
        {
          quantity: 1,
          unitAmount: 100,
          discountType: "PERCENTAGE",
          discountValue: 10, // net before doc = 90
          taxRate: 5,
        },
      ],
    });

    // subtotal = 200 + 100 = 300
    // lineDiscountTotal = 20 + 10 = 30; net after line = 270
    // documentDiscount = 10% of 270 = 27 (allocated 18 and 9)
    // taxable lines = (180 - 18 = 162 @ 10% = 16.20), (90 - 9 = 81 @ 5% = 4.05) => tax = 20.25
    // total = 300 - (30 + 27) + 20.25 = 263.25
    expect(result.subtotal.toFixed(2)).toBe("300.00");
    expect(result.lineDiscountTotal.toFixed(2)).toBe("30.00");
    expect(result.documentDiscountAmount.toFixed(2)).toBe("27.00");
    expect(result.discountTotal.toFixed(2)).toBe("57.00");
    expect(result.taxTotal.toFixed(2)).toBe("20.25");
    expect(result.totalAmount.toFixed(2)).toBe("263.25");
    expect(result.lines[0]?.taxAmount.toFixed(2)).toBe("16.20");
    expect(result.lines[1]?.taxAmount.toFixed(2)).toBe("4.05");
  });

  it("handles fixed document discount remainder across lines without cent drift", () => {
    const result = computeCommercialDocumentTotals({
      discountType: "FIXED",
      discountValue: 10,
      lines: [
        {
          quantity: 1,
          unitAmount: 100,
          discountType: "PERCENTAGE",
          discountValue: 0,
          taxRate: 10,
        },
        {
          quantity: 1,
          unitAmount: 100,
          discountType: "PERCENTAGE",
          discountValue: 0,
          taxRate: 10,
        },
        {
          quantity: 1,
          unitAmount: 100,
          discountType: "PERCENTAGE",
          discountValue: 0,
          taxRate: 10,
        },
      ],
    });

    // 300 gross - 10 doc disc = 290 net; allocated 3.33, 3.33, 3.34 => taxable 96.67, 96.67, 96.66
    // tax: 9.67 + 9.67 + 9.67 = 29.01; total = 300 - 10 + 29.01 = 319.01
    expect(result.documentDiscountAmount.toFixed(2)).toBe("10.00");
    expect(result.taxTotal.toFixed(2)).toBe("29.01");
    expect(result.totalAmount.toFixed(2)).toBe("319.01");
  });

  it("rejects excessive line or document discounts", () => {
    expect(() =>
      computeCommercialDocumentTotals({
        discountType: "PERCENTAGE",
        discountValue: 110,
        lines: [
          {
            quantity: 1,
            unitAmount: 50,
            discountType: "FIXED",
            discountValue: 0,
            taxRate: 0,
          },
        ],
      })
    ).toThrowError(CommercialServiceError);

    expect(() =>
      computeCommercialDocumentTotals({
        discountType: "FIXED",
        discountValue: 60,
        lines: [
          {
            quantity: 1,
            unitAmount: 50,
            discountType: "FIXED",
            discountValue: 0,
            taxRate: 0,
          },
        ],
      })
    ).toThrowError(CommercialServiceError);

    expect(() =>
      computeCommercialDocumentTotals({
        lines: [
          {
            quantity: 1,
            unitAmount: 50,
            discountType: "FIXED",
            discountValue: 60,
            taxRate: 0,
          },
        ],
      })
    ).toThrowError(CommercialServiceError);
  });

  it("normalizes document numbers and escapes CSV and HTML safely", () => {
    expect(normalizeDocumentNumber("  inv-2026-001  ")).toBe("INV-2026-001");
    expect(escapeCsvCell("=CMD()")).toBe('"\'=CMD()"');
    expect(escapeCsvCell('Acme, "Supply"')).toBe('"Acme, ""Supply"""');
    expect(escapeHtml(`<script>alert("x")</script> & Co`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co"
    );
  });
});

describe("sales & purchasing Zod validation schemas", () => {
  it("validates customer payments and rejects zero/negative or >2 decimals", () => {
    const valid = customerPaymentInputSchema.safeParse({
      paymentMethod: "CARD",
      amount: "125.5",
      referenceNumber: "TXN-001",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.amount).toBe(125.5);
    }

    expect(
      customerPaymentInputSchema.safeParse({ paymentMethod: "CASH", amount: 0 }).success
    ).toBe(false);
    expect(
      customerPaymentInputSchema.safeParse({ paymentMethod: "CASH", amount: -10 }).success
    ).toBe(false);
    expect(
      customerPaymentInputSchema.safeParse({ paymentMethod: "CASH", amount: 10.123 })
        .success
    ).toBe(false);
  });

  it("rejects line fixed discounts exceeding gross amount on sales and purchase orders", () => {
    const badSales = salesOrderInputSchema.safeParse({
      customerId: "cust_1",
      branchId: "br_1",
      items: [
        {
          productId: "prod_1",
          quantity: 2,
          unitPrice: 25,
          discountType: "FIXED",
          discountValue: 60,
          taxRate: 5,
        },
      ],
    });
    expect(badSales.success).toBe(false);

    const badPo = purchaseOrderInputSchema.safeParse({
      supplierId: "sup_1",
      branchId: "br_1",
      items: [
        {
          productId: "prod_1",
          quantity: 1,
          unitCost: 40,
          discountType: "FIXED",
          discountValue: 45,
          taxRate: 5,
        },
      ],
    });
    expect(badPo.success).toBe(false);
  });

  it("rejects duplicate PO line items inside a single goods receipt", () => {
    const duplicate = receivePurchaseGoodsSchema.safeParse({
      items: [
        { purchaseOrderItemId: "item_1", quantityReceived: 2 },
        { purchaseOrderItemId: "item_1", quantityReceived: 3 },
      ],
    });
    expect(duplicate.success).toBe(false);
  });
});

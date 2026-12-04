import { describe, expect, it } from "vitest";
import {
  createCustomerSchema,
  createExpenseSchema,
  createInventoryItemSchema,
  createOrderSchema,
  createWorkspaceSchema,
} from "@/validation/business.schema";

describe("business validation schemas", () => {
  it("validates workspace creation input", () => {
    const valid = createWorkspaceSchema.safeParse({
      name: "Summit Logistics Inc.",
      industry: "Freight & Supply",
      memberCount: 12,
    });
    expect(valid.success).toBe(true);

    const invalid = createWorkspaceSchema.safeParse({
      name: "A",
      industry: "",
      memberCount: 0,
    });
    expect(invalid.success).toBe(false);
  });

  it("validates order creation input", () => {
    const valid = createOrderSchema.safeParse({
      customerName: "Alder Creek Hardware",
      customerEmail: "ap@aldercreek.example",
      itemsCount: 12,
      total: 4250,
      channel: "Direct B2B",
      status: "paid",
    });
    expect(valid.success).toBe(true);

    const invalid = createOrderSchema.safeParse({
      customerName: "A",
      customerEmail: "not-an-email",
      itemsCount: 0,
      total: -10,
      channel: "Direct B2B",
      status: "paid",
    });
    expect(invalid.success).toBe(false);
  });

  it("validates expense creation input", () => {
    const valid = createExpenseSchema.safeParse({
      vendor: "Cascade Freight",
      category: "Logistics & Freight",
      amount: 1240,
      status: "approved",
      notes: "Weekly pallet shipment",
    });
    expect(valid.success).toBe(true);
  });

  it("normalizes SKU to uppercase on inventory creation", () => {
    const result = createInventoryItemSchema.safeParse({
      sku: "ns-9040",
      name: "Heavy-Duty Pallet Wrap",
      category: "Packaging",
      unitPrice: 48,
      stockQty: 30,
      reorderPoint: 10,
      warehouse: "North Hub",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.sku).toBe("NS-9040");
    }
  });

  it("validates customer creation input", () => {
    const valid = createCustomerSchema.safeParse({
      name: "Jordan Ellis",
      company: "Pacific Supply",
      email: "jordan@pacific.example",
      segment: "Enterprise",
    });
    expect(valid.success).toBe(true);
  });
});

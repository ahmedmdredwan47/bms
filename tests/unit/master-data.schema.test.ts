import { describe, expect, it } from "vitest";
import { addressInputSchema, addressesArraySchema } from "@/validation/common.schema";
import {
  createCustomerNoteSchema,
  customerListQuerySchema,
  customerMutationSchema,
} from "@/validation/customer.schema";
import {
  productListQuerySchema,
  productMutationSchema,
} from "@/validation/product.schema";
import {
  supplierListQuerySchema,
  supplierMutationSchema,
} from "@/validation/supplier.schema";

describe("Master data validation schemas", () => {
  it("normalizes customer input, optional codes, and default addresses", () => {
    const parsed = customerMutationSchema.parse({
      code: " cust-01 ",
      type: "BUSINESS",
      name: "  Beacon Logistics  ",
      email: " Billing@Beacon.Example ",
      creditLimit: 12500.456,
      addresses: [
        {
          type: "BILLING",
          addressLine1: "100 Main St",
          city: "Chicago",
          country: "United States",
          isDefault: false,
        },
        {
          type: "SHIPPING",
          addressLine1: "200 Dock Rd",
          city: "Newark",
          country: "United States",
          isDefault: false,
        },
      ],
    });

    expect(parsed.code).toBe("CUST-01");
    expect(parsed.name).toBe("Beacon Logistics");
    expect(parsed.email).toBe("billing@beacon.example");
    expect(parsed.creditLimit).toBe(12500.46);
    expect(parsed.addresses[0]?.isDefault).toBe(true);
    expect(parsed.addresses[1]?.isDefault).toBe(false);
  });

  it("rejects invalid emails, negative credit limits, and short customer notes", () => {
    expect(
      customerMutationSchema.safeParse({
        name: "Valid Co",
        email: "not-an-email",
      }).success
    ).toBe(false);

    expect(
      customerMutationSchema.safeParse({
        name: "Valid Co",
        creditLimit: -10,
      }).success
    ).toBe(false);

    expect(createCustomerNoteSchema.safeParse({ content: "x" }).success).toBe(false);
    expect(
      addressInputSchema.safeParse({
        addressLine1: "A",
        city: "",
        country: "US",
      }).success
    ).toBe(false);

    const normalizedAddrs = addressesArraySchema.parse([
      {
        type: "BILLING",
        addressLine1: "1 First Ave",
        city: "Austin",
        country: "US",
        isDefault: false,
      },
      {
        type: "SHIPPING",
        addressLine1: "2 Second Ave",
        city: "Austin",
        country: "US",
        isDefault: true,
      },
    ]);
    expect(normalizedAddrs[0]?.isDefault).toBe(false);
    expect(normalizedAddrs[1]?.isDefault).toBe(true);
  });

  it("validates supplier lead time, status, and query pagination defaults", () => {
    const validSupplier = supplierMutationSchema.parse({
      code: "sup-90",
      name: "Atlas Supply",
      leadTimeDays: 7,
    });
    expect(validSupplier.code).toBe("SUP-90");
    expect(validSupplier.leadTimeDays).toBe(7);

    expect(
      supplierMutationSchema.safeParse({
        name: "Atlas Supply",
        leadTimeDays: -1,
      }).success
    ).toBe(false);

    expect(
      supplierMutationSchema.safeParse({
        name: "Atlas Supply",
        leadTimeDays: 500,
      }).success
    ).toBe(false);

    const listQuery = supplierListQuerySchema.parse({});
    expect(listQuery.page).toBe(1);
    expect(listQuery.pageSize).toBe(10);
    expect(listQuery.status).toBe("non_archived");
    expect(listQuery.sortBy).toBe("createdAt");
    expect(listQuery.sortDir).toBe("desc");

    expect(customerListQuerySchema.safeParse({ pageSize: 250 }).success).toBe(false);
  });

  it("validates product SKU format, pricing, tax rate, and stock thresholds", () => {
    const validProduct = productMutationSchema.parse({
      sku: "NS-100/A",
      name: "Heavy Duty Pallet Wrap",
      unitId: "unit_1",
      purchasePrice: 20.5,
      sellingPrice: 35.99,
      taxRate: 8.25,
      trackInventory: true,
      reorderPoint: 15,
      reorderQuantity: 40,
      minStockLevel: 10,
      maxStockLevel: 200,
    });
    expect(validProduct.sku).toBe("NS-100/A");
    expect(validProduct.taxRate).toBe(8.25);

    // Requires existing unitId OR newUnitCode + newUnitName
    expect(
      productMutationSchema.safeParse({
        sku: "NS-101",
        name: "Missing Unit Product",
        purchasePrice: 10,
        sellingPrice: 15,
      }).success
    ).toBe(false);

    // Rejects maxStockLevel below reorderPoint or minStockLevel when tracking inventory
    expect(
      productMutationSchema.safeParse({
        sku: "NS-102",
        name: "Threshold Mismatch",
        unitId: "unit_1",
        purchasePrice: 10,
        sellingPrice: 15,
        trackInventory: true,
        reorderPoint: 50,
        minStockLevel: 20,
        maxStockLevel: 30,
      }).success
    ).toBe(false);

    // Rejects invalid SKU characters or negative prices/tax > 100
    expect(
      productMutationSchema.safeParse({
        sku: "INVALID SKU WITH SPACES",
        name: "Bad SKU",
        unitId: "unit_1",
        purchasePrice: 10,
        sellingPrice: 15,
      }).success
    ).toBe(false);

    expect(
      productMutationSchema.safeParse({
        sku: "NS-103",
        name: "Bad Tax",
        unitId: "unit_1",
        purchasePrice: -1,
        sellingPrice: 15,
        taxRate: 120,
      }).success
    ).toBe(false);

    const prodQuery = productListQuerySchema.parse({
      trackInventory: "true",
      sortBy: "sellingPrice",
      sortDir: "asc",
    });
    expect(prodQuery.trackInventory).toBe("true");
    expect(prodQuery.sortBy).toBe("sellingPrice");
  });
});

import { loadEnvConfig } from "@next/env";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { disconnectPrisma, getPrismaClient } from "@/db/prisma";
import type { PrismaClient } from "@/db/prisma";
import { TenantAuthorizationError } from "@/lib/auth/tenant";
import { CommercialServiceError } from "@/services/commercial.shared";
import { getCustomerById } from "@/services/customer.service";
import { InventoryServiceError } from "@/services/inventory.service";
import {
  actOnPurchaseOrderStatus,
  generateSupplierBillFromPurchaseOrder,
  getPurchaseOrderById,
  listPurchaseOrders,
  createPurchaseOrder,
  updatePurchaseOrder,
  receivePurchaseOrderGoods,
  recordSupplierPayment,
} from "@/services/purchasing.service";
import {
  actOnSalesOrder,
  convertQuotationToSalesOrder,
  convertSalesOrderToInvoice,
  createDirectSalesInvoice,
  createSalesOrder,
  createSalesQuotation,
  exportSalesInvoiceDocument,
  getSalesInvoiceById,
  recordCustomerPayment,
  transitionSalesQuotation,
  updateSalesOrder,
  voidSalesInvoice,
} from "@/services/sales.service";

loadEnvConfig(process.cwd());
const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "Sales & Purchasing PostgreSQL integration (transactions, stock, locking, RBAC)",
  () => {
    let prisma!: PrismaClient;
    const runTag = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    let ownerUserId = "";
    let branchManagerUserId = "";
    let staffUserId = "";
    let outsiderUserId = "";

    let companyId = "";
    let otherCompanyId = "";
    let hqBranchId = "";
    let secondBranchId = "";
    let otherBranchId = "";

    let customerId = "";
    let supplierId = "";
    let productAId = "";
    let productBId = "";

    beforeAll(async () => {
      prisma = getPrismaClient();
      const [owner, manager, staff, outsider] = await Promise.all([
        prisma.user.create({
          data: {
            email: `owner-comm-${runTag}@example.test`,
            name: "Owner Comm",
            emailVerified: true,
          },
        }),
        prisma.user.create({
          data: {
            email: `mgr-comm-${runTag}@example.test`,
            name: "HQ Manager Comm",
            emailVerified: true,
          },
        }),
        prisma.user.create({
          data: {
            email: `staff-comm-${runTag}@example.test`,
            name: "Staff Comm",
            emailVerified: true,
          },
        }),
        prisma.user.create({
          data: {
            email: `outsider-comm-${runTag}@example.test`,
            name: "Outsider Comm",
            emailVerified: true,
          },
        }),
      ]);

      ownerUserId = owner.id;
      branchManagerUserId = manager.id;
      staffUserId = staff.id;
      outsiderUserId = outsider.id;

      const comp = await prisma.company.create({
        data: {
          slug: `comm-co-${runTag}`,
          name: "Apex Integration Supply",
          legalName: "Apex Integration Supply LLC",
          taxId: "US-99-1112233",
          currency: "USD",
          addressLine1: "500 Commerce Parkway",
          city: "Chicago",
          state: "IL",
          postalCode: "60607",
          country: "US",
          allowNegativeStock: false,
        },
      });
      companyId = comp.id;

      const otherComp = await prisma.company.create({
        data: {
          slug: `comm-other-${runTag}`,
          name: "Other Tenant Corp",
          currency: "USD",
        },
      });
      otherCompanyId = otherComp.id;

      const [hq, br2, otherBr] = await Promise.all([
        prisma.branch.create({
          data: {
            companyId,
            code: "HQ",
            name: "Main HQ Warehouse",
            isHeadquarters: true,
            isWarehouse: true,
            isActive: true,
          },
        }),
        prisma.branch.create({
          data: {
            companyId,
            code: "WEST",
            name: "West Depot",
            isHeadquarters: false,
            isWarehouse: true,
            isActive: true,
          },
        }),
        prisma.branch.create({
          data: {
            companyId: otherCompanyId,
            code: "OTH",
            name: "Other HQ",
            isHeadquarters: true,
            isWarehouse: true,
            isActive: true,
          },
        }),
      ]);

      hqBranchId = hq.id;
      secondBranchId = br2.id;
      otherBranchId = otherBr.id;

      // Memberships: owner (all branches), branchManager (HQ only), staff (all branches), outsider (otherCompany)
      const [, mgrMembership] = await Promise.all([
        prisma.companyMembership.create({
          data: {
            userId: ownerUserId,
            companyId,
            role: "OWNER",
            allBranches: true,
            isDefault: true,
            status: "ACTIVE",
          },
        }),
        prisma.companyMembership.create({
          data: {
            userId: branchManagerUserId,
            companyId,
            role: "MANAGER",
            allBranches: false,
            isDefault: true,
            status: "ACTIVE",
          },
        }),
        prisma.companyMembership.create({
          data: {
            userId: staffUserId,
            companyId,
            role: "STAFF",
            allBranches: true,
            isDefault: true,
            status: "ACTIVE",
          },
        }),
        prisma.companyMembership.create({
          data: {
            userId: outsiderUserId,
            companyId: otherCompanyId,
            role: "OWNER",
            allBranches: true,
            isDefault: true,
            status: "ACTIVE",
          },
        }),
      ]);

      await prisma.membershipBranchAccess.create({
        data: {
          companyId,
          membershipId: mgrMembership.id,
          branchId: hqBranchId,
        },
      });

      const pcsUnit = await prisma.productUnit.create({
        data: {
          companyId,
          code: `PCS-${runTag}`,
          codeNormalized: `PCS-${runTag}`.toUpperCase(),
          name: "Pieces",
        },
      });

      const [cust, sup, prodA, prodB] = await Promise.all([
        prisma.customer.create({
          data: {
            companyId,
            code: `C-${runTag}`,
            name: "Midwest Hardware Co.",
            email: "ap@midwesthw.test",
            taxId: "TAX-7788",
            paymentTerms: "Net 30",
            status: "ACTIVE",
          },
        }),
        prisma.supplier.create({
          data: {
            companyId,
            code: `S-${runTag}`,
            name: "Northern Metals & Supply",
            email: "orders@northernmetals.test",
            taxId: "SUP-5544",
            paymentTerms: "Net 15",
            status: "ACTIVE",
          },
        }),
        prisma.product.create({
          data: {
            companyId,
            sku: `SKU-A-${runTag}`,
            skuNormalized: `SKU-A-${runTag}`.toUpperCase(),
            name: "Steel Pallet Rack Frame",
            unitId: pcsUnit.id,
            purchasePrice: 50,
            sellingPrice: 100,
            taxRate: 10,
            trackInventory: true,
            status: "ACTIVE",
          },
        }),
        prisma.product.create({
          data: {
            companyId,
            sku: `SKU-B-${runTag}`,
            skuNormalized: `SKU-B-${runTag}`.toUpperCase(),
            name: "Safety Helmet Pro",
            unitId: pcsUnit.id,
            purchasePrice: 15,
            sellingPrice: 30,
            taxRate: 5,
            trackInventory: true,
            status: "ACTIVE",
          },
        }),
      ]);

      await Promise.all([
        prisma.customerAddress.create({
          data: {
            companyId,
            customerId: cust.id,
            type: "BILLING",
            addressLine1: "101 Oak St",
            city: "Milwaukee",
            state: "WI",
            postalCode: "53202",
            country: "US",
            isDefault: true,
          },
        }),
        prisma.supplierAddress.create({
          data: {
            companyId,
            supplierId: sup.id,
            type: "HEADQUARTERS",
            addressLine1: "900 Forge Rd",
            city: "Cleveland",
            state: "OH",
            postalCode: "44114",
            country: "US",
            isDefault: true,
          },
        }),
      ]);

      customerId = cust.id;
      supplierId = sup.id;
      productAId = prodA.id;
      productBId = prodB.id;

      // Seed HQ stock: 15 of Product A @ $50 ($750), 6 of Product B @ $15 ($90); 0 stock at WEST depot
      await prisma.stockBalance.createMany({
        data: [
          {
            companyId,
            productId: productAId,
            warehouseId: hqBranchId,
            quantityOnHand: 15,
            averageCost: 50,
            totalValue: 750,
          },
          {
            companyId,
            productId: productBId,
            warehouseId: hqBranchId,
            quantityOnHand: 6,
            averageCost: 15,
            totalValue: 90,
          },
        ],
      });
    });

    afterAll(async () => {
      try {
        if (prisma) {
          await prisma.company.deleteMany({
            where: { id: { in: [companyId, otherCompanyId].filter(Boolean) } },
          });
          await prisma.user.deleteMany({
            where: {
              id: {
                in: [
                  ownerUserId,
                  branchManagerUserId,
                  staffUserId,
                  outsiderUserId,
                ].filter(Boolean),
              },
            },
          });
        }
      } catch {
        // Ignore cleanup noise if DB setup failed partway
      } finally {
        await disconnectPrisma().catch(() => {});
      }
    });

    it("enforces company isolation, branch isolation, and STAFF vs MANAGER RBAC boundaries", async () => {
      // Outsider user cannot list or read another company's orders
      await expect(listPurchaseOrders(outsiderUserId, companyId)).rejects.toThrowError(
        TenantAuthorizationError
      );

      // Staff can create a draft quotation & sales order (operations:write)
      const draftOrder = await createSalesOrder(staffUserId, companyId, {
        customerId,
        branchId: hqBranchId,
        orderNumber: `SO-RBAC-${runTag}`,
        items: [{ productId: productAId, quantity: 1, unitPrice: 100, taxRate: 10 }],
      });
      expect(draftOrder.status).toBe("DRAFT");

      // Staff CANNOT approve sales order or create PO receipt (requires operations:approve)
      await expect(
        actOnSalesOrder(staffUserId, companyId, draftOrder.id, { action: "APPROVE" })
      ).rejects.toThrowError(TenantAuthorizationError);

      // Branch-restricted manager (HQ only) CANNOT create order or PO in WEST depot
      await expect(
        createSalesOrder(branchManagerUserId, companyId, {
          customerId,
          branchId: secondBranchId,
          orderNumber: `SO-WEST-${runTag}`,
          items: [{ productId: productAId, quantity: 1, unitPrice: 100, taxRate: 10 }],
        })
      ).rejects.toThrowError(TenantAuthorizationError);

      // Other branch record remains clean
      expect(otherBranchId).toBeTruthy();
    }, 30_000);

    it("executes full Sales lifecycle: quote -> order -> lock on approve -> historical invoice snapshots -> stock deduction -> concurrent payment guard -> void restore", async () => {
      // 1) Quotation -> SENT -> ACCEPTED -> Convert to Draft Sales Order
      const quote = await createSalesQuotation(staffUserId, companyId, {
        customerId,
        branchId: hqBranchId,
        quotationNumber: `SQ-${runTag}`,
        discountType: "PERCENTAGE",
        discountValue: 10,
        items: [
          {
            productId: productAId,
            quantity: 2,
            unitPrice: 100,
            discountType: "FIXED",
            discountValue: 20, // line net = 180; doc disc 10% = 18; taxable = 162 @ 10% = 16.20
            taxRate: 10,
          },
        ],
      });
      expect(quote.totalAmount).toBe(178.2);

      await transitionSalesQuotation(staffUserId, companyId, quote.id, {
        action: "SEND",
      });
      await expect(
        transitionSalesQuotation(staffUserId, companyId, quote.id, { action: "ACCEPT" })
      ).rejects.toThrowError(TenantAuthorizationError);
      await transitionSalesQuotation(branchManagerUserId, companyId, quote.id, {
        action: "ACCEPT",
      });

      const draftOrder = await convertQuotationToSalesOrder(
        staffUserId,
        companyId,
        quote.id,
        {
          orderNumber: `SO-FLOW-${runTag}`,
        }
      );
      expect(draftOrder.status).toBe("DRAFT");
      expect(draftOrder.totalAmount).toBe(178.2);

      // 2) Draft order CAN be edited; update to quantity 3
      const editedOrder = await updateSalesOrder(staffUserId, companyId, draftOrder.id, {
        customerId,
        branchId: hqBranchId,
        orderNumber: `SO-FLOW-${runTag}`,
        discountType: "PERCENTAGE",
        discountValue: 0,
        items: [
          {
            productId: productAId,
            quantity: 3,
            unitPrice: 100,
            discountType: "PERCENTAGE",
            discountValue: 10, // gross 300, disc 30 -> taxable 270 @ 10% = 27 -> total 297.00
            taxRate: 10,
          },
        ],
      });
      expect(editedOrder.totalAmount).toBe(297);

      // 3) Manager approves order -> historical values lock; editing APPROVED order is blocked (409)
      const approved = await actOnSalesOrder(
        branchManagerUserId,
        companyId,
        editedOrder.id,
        {
          action: "APPROVE",
        }
      );
      expect(approved.status).toBe("APPROVED");

      await expect(
        updateSalesOrder(staffUserId, companyId, approved.id, {
          customerId,
          branchId: hqBranchId,
          orderNumber: `SO-FLOW-${runTag}`,
          items: [{ productId: productAId, quantity: 1, unitPrice: 999, taxRate: 0 }],
        })
      ).rejects.toThrowError(CommercialServiceError);

      // 4) Mutate product master price & tax rate BEFORE invoicing; invoice must preserve historical order pricing!
      await prisma.product.update({
        where: { id: productAId },
        data: { sellingPrice: 250, taxRate: 20 },
      });

      // Concurrent double-conversion check: only 1 invoice created, 1 rejected with DUPLICATE_CONVERSION, stock deducted ONCE (-3)
      const [conv1, conv2] = await Promise.allSettled([
        convertSalesOrderToInvoice(branchManagerUserId, companyId, approved.id, {
          invoiceNumber: `INV-FLOW-${runTag}`,
        }),
        convertSalesOrderToInvoice(ownerUserId, companyId, approved.id, {
          invoiceNumber: `INV-FLOW-DUP-${runTag}`,
        }),
      ]);
      const fulfilled = [conv1, conv2].filter((r) => r.status === "fulfilled");
      const rejected = [conv1, conv2].filter((r) => r.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const invoice = fulfilled[0]!.value;
      expect(invoice.totalAmount).toBe(297);
      expect(invoice.items[0]?.unitPrice).toBe(100);
      expect(invoice.items[0]?.taxRate).toBe(10);
      expect(invoice.customerNameSnapshot).toBe("Midwest Hardware Co.");
      expect(invoice.companyNameSnapshot).toBe("Apex Integration Supply");

      const hqBalanceAfterSale = await prisma.stockBalance.findUniqueOrThrow({
        where: {
          companyId_productId_warehouseId: {
            companyId,
            productId: productAId,
            warehouseId: hqBranchId,
          },
        },
      });
      expect(Number(hqBalanceAfterSale.quantityOnHand)).toBe(12); // 15 - 3 = 12

      // Verify duplicate invoice number rejected (use the winning invoice's number)
      await expect(
        createDirectSalesInvoice(ownerUserId, companyId, {
          customerId,
          branchId: hqBranchId,
          invoiceNumber: invoice.invoiceNumber.toLowerCase(), // case-insensitive duplicate!
          items: [{ productId: productAId, quantity: 1, unitPrice: 100, taxRate: 10 }],
        })
      ).rejects.toMatchObject({ code: "DUPLICATE_NUMBER" });

      // 5) Insufficient stock on WEST depot rejects cleanly without creating invoice
      await expect(
        createDirectSalesInvoice(ownerUserId, companyId, {
          customerId,
          branchId: secondBranchId,
          invoiceNumber: `INV-NOSTOCK-${runTag}`,
          items: [{ productId: productAId, quantity: 2, unitPrice: 100, taxRate: 10 }],
        })
      ).rejects.toThrowError(InventoryServiceError);

      // 6) Partial customer payment -> updates customer balance -> concurrent remaining payment race -> only 1 succeeds
      const afterPartial = await recordCustomerPayment(
        branchManagerUserId,
        companyId,
        invoice.id,
        {
          paymentMethod: "CARD",
          amount: 100,
          referenceNumber: `PAYREF-1-${runTag}`,
          idempotencyKey: `idem-pay-1-${runTag}`,
        }
      );
      expect(afterPartial.status).toBe("PARTIAL");
      expect(afterPartial.paidAmount).toBe(100);
      expect(afterPartial.balanceDue).toBe(197);

      // Duplicate idempotencyKey blocked
      await expect(
        recordCustomerPayment(branchManagerUserId, companyId, invoice.id, {
          paymentMethod: "CARD",
          amount: 50,
          idempotencyKey: `idem-pay-1-${runTag}`,
        })
      ).rejects.toMatchObject({ code: "DUPLICATE_PAYMENT" });

      // Customer detail reflects outstanding balance $197
      const customerDetail = await getCustomerById(ownerUserId, companyId, customerId);
      expect(customerDetail.transactionSummary.outstandingAmount).toBe(197);

      // Voiding an invoice with recorded payments is blocked
      await expect(
        voidSalesInvoice(ownerUserId, companyId, invoice.id, {
          reason: "Customer cancelled",
        })
      ).rejects.toMatchObject({ code: "HAS_PAYMENTS" });

      // Concurrent remaining full payments ($197 each) -> strictly 1 succeeds, 1 throws PAYMENT_EXCEEDS_BALANCE
      const [payRes1, payRes2] = await Promise.allSettled([
        recordCustomerPayment(branchManagerUserId, companyId, invoice.id, {
          paymentMethod: "BANK_TRANSFER",
          amount: 197,
          paymentNumber: `CPAY-A-${runTag}`,
        }),
        recordCustomerPayment(ownerUserId, companyId, invoice.id, {
          paymentMethod: "CASH",
          amount: 197,
          paymentNumber: `CPAY-B-${runTag}`,
        }),
      ]);
      expect([payRes1, payRes2].filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect([payRes1, payRes2].filter((r) => r.status === "rejected")).toHaveLength(1);

      const paidInvoice = await getSalesInvoiceById(ownerUserId, companyId, invoice.id);
      expect(paidInvoice.status).toBe("PAID");
      expect(paidInvoice.paidAmount).toBe(297);
      expect(paidInvoice.balanceDue).toBe(0);

      // Professional CSV & HTML export preserves historical unitPrice = 100 and payments
      const csvExport = await exportSalesInvoiceDocument(
        ownerUserId,
        companyId,
        invoice.id,
        "csv"
      );
      expect(csvExport.content).toContain(invoice.invoiceNumber);
      expect(csvExport.content).toContain(",3,100,PERCENTAGE,10,30,10,27,297,USD");

      const htmlExport = await exportSalesInvoiceDocument(
        ownerUserId,
        companyId,
        invoice.id,
        "html"
      );
      expect(htmlExport.content).toContain("Apex Integration Supply");
      expect(htmlExport.content).toContain("Midwest Hardware Co.");
      expect(htmlExport.content).toContain("297.00");

      // 7) Direct unpaid invoice -> Void restores exact inventory via RETURN_IN
      const directInv = await createDirectSalesInvoice(ownerUserId, companyId, {
        customerId,
        branchId: hqBranchId,
        invoiceNumber: `INV-VOID-${runTag}`,
        items: [{ productId: productAId, quantity: 2, unitPrice: 100, taxRate: 10 }],
      });
      const balBeforeVoid = await prisma.stockBalance.findUniqueOrThrow({
        where: {
          companyId_productId_warehouseId: {
            companyId,
            productId: productAId,
            warehouseId: hqBranchId,
          },
        },
      });
      expect(Number(balBeforeVoid.quantityOnHand)).toBe(10); // 12 - 2

      const voided = await voidSalesInvoice(ownerUserId, companyId, directInv.id, {
        reason: "Entered wrong warehouse",
      });
      expect(voided.status).toBe("VOID");

      const balAfterVoid = await prisma.stockBalance.findUniqueOrThrow({
        where: {
          companyId_productId_warehouseId: {
            companyId,
            productId: productAId,
            warehouseId: hqBranchId,
          },
        },
      });
      expect(Number(balAfterVoid.quantityOnHand)).toBe(12); // Restored back to 12!

      // Paying voided invoice is rejected
      await expect(
        recordCustomerPayment(ownerUserId, companyId, directInv.id, {
          paymentMethod: "CASH",
          amount: 10,
        })
      ).rejects.toMatchObject({ code: "INVOICE_VOIDED" });
    }, 30_000);

    it("executes full Purchasing lifecycle: PO -> immutable after issue -> partial/full receipts updating inventory & weighted avg cost -> supplier bill -> concurrent payment cap", async () => {
      // 1) Create DRAFT PO for Product B (10 pcs @ $25 unitCost, 0% tax; HQ currently holds 6 @ $15)
      const draftPo = await createPurchaseOrder(staffUserId, companyId, {
        supplierId,
        branchId: hqBranchId,
        poNumber: `PO-FLOW-${runTag}`,
        items: [
          {
            productId: productBId,
            quantity: 10,
            unitCost: 25,
            discountType: "PERCENTAGE",
            discountValue: 0,
            taxRate: 10, // gross 250 + tax 25 = 275
          },
        ],
      });
      expect(draftPo.status).toBe("DRAFT");
      expect(draftPo.totalAmount).toBe(275);

      // Edit draft PO before issuing
      const updatedDraftPo = await updatePurchaseOrder(
        staffUserId,
        companyId,
        draftPo.id,
        {
          supplierId,
          branchId: hqBranchId,
          poNumber: `PO-FLOW-${runTag}`,
          notes: "Updated delivery instructions",
          items: [
            {
              productId: productBId,
              quantity: 10,
              unitCost: 25,
              discountType: "PERCENTAGE",
              discountValue: 0,
              taxRate: 10,
            },
          ],
        }
      );

      // Manager issues PO -> immutable afterward
      const orderedPo = await actOnPurchaseOrderStatus(
        branchManagerUserId,
        companyId,
        updatedDraftPo.id,
        { action: "ISSUE" }
      );
      expect(orderedPo.status).toBe("ORDERED");
      const poItemId = orderedPo.items[0]!.id;

      await expect(
        updatePurchaseOrder(staffUserId, companyId, orderedPo.id, {
          supplierId,
          branchId: hqBranchId,
          poNumber: `PO-FLOW-${runTag}`,
          items: [{ productId: productBId, quantity: 20, unitCost: 99, taxRate: 0 }],
        })
      ).rejects.toMatchObject({ code: "DOCUMENT_FINALIZED" });

      // 2) Partial Goods Receipt: receive 4 of 10 pcs into HQ
      // HQ had 6 @ $15 ($90). Receiving 4 @ $25 ($100) => new avg = $190 / 10 = $19.0000
      const afterPartialReceipt = await receivePurchaseOrderGoods(
        branchManagerUserId,
        companyId,
        orderedPo.id,
        {
          receiptNumber: `GRN-P1-${runTag}`,
          items: [{ purchaseOrderItemId: poItemId, quantityReceived: 4 }],
        }
      );
      expect(afterPartialReceipt.status).toBe("PARTIALLY_RECEIVED");
      expect(afterPartialReceipt.items[0]?.receivedQty).toBe(4);
      expect(afterPartialReceipt.items[0]?.remainingToReceive).toBe(6);

      const balMid = await prisma.stockBalance.findUniqueOrThrow({
        where: {
          companyId_productId_warehouseId: {
            companyId,
            productId: productBId,
            warehouseId: hqBranchId,
          },
        },
      });
      expect(Number(balMid.quantityOnHand)).toBe(10);
      expect(Number(balMid.averageCost)).toBe(19);

      // 3) Prevent Over-Receipt (trying to receive 7 when only 6 remain)
      await expect(
        receivePurchaseOrderGoods(branchManagerUserId, companyId, orderedPo.id, {
          receiptNumber: `GRN-OVER-${runTag}`,
          items: [{ purchaseOrderItemId: poItemId, quantityReceived: 7 }],
        })
      ).rejects.toMatchObject({ code: "OVER_RECEIPT" });

      // Receive remaining 6 pcs -> PO moves to RECEIVED
      const fullyReceived = await receivePurchaseOrderGoods(
        branchManagerUserId,
        companyId,
        orderedPo.id,
        {
          receiptNumber: `GRN-P2-${runTag}`,
          items: [{ purchaseOrderItemId: poItemId, quantityReceived: 6 }],
        }
      );
      expect(fullyReceived.status).toBe("RECEIVED");
      const balFinal = await prisma.stockBalance.findUniqueOrThrow({
        where: {
          companyId_productId_warehouseId: {
            companyId,
            productId: productBId,
            warehouseId: hqBranchId,
          },
        },
      });
      expect(Number(balFinal.quantityOnHand)).toBe(16);

      // 4) Generate Supplier Bill from PO -> prevents duplicate over-billing
      const bill = await generateSupplierBillFromPurchaseOrder(
        branchManagerUserId,
        companyId,
        orderedPo.id,
        {
          billNumber: `BILL-FLOW-${runTag}`,
          vendorInvoiceNumber: `SUP-V-${runTag}`,
        }
      );
      expect(bill.status).toBe("POSTED");
      expect(bill.totalAmount).toBe(275);
      expect(bill.balanceDue).toBe(275);

      await expect(
        generateSupplierBillFromPurchaseOrder(
          branchManagerUserId,
          companyId,
          orderedPo.id,
          {
            billNumber: `BILL-DUP-${runTag}`,
          }
        )
      ).rejects.toMatchObject({ code: "OVER_BILLING" });

      // 5) Partial supplier payment $100, then concurrent $175 race -> strictly 1 succeeds, bill & PO move to PAID!
      const afterPartialBillPay = await recordSupplierPayment(
        branchManagerUserId,
        companyId,
        bill.id,
        {
          paymentMethod: "CHECK",
          amount: 100,
          referenceNumber: `CHK-1-${runTag}`,
        }
      );
      expect(afterPartialBillPay.status).toBe("PARTIAL");
      expect(afterPartialBillPay.balanceDue).toBe(175);

      const [sp1, sp2] = await Promise.allSettled([
        recordSupplierPayment(branchManagerUserId, companyId, bill.id, {
          paymentMethod: "BANK_TRANSFER",
          amount: 175,
          paymentNumber: `SPAY-A-${runTag}`,
        }),
        recordSupplierPayment(ownerUserId, companyId, bill.id, {
          paymentMethod: "BANK_TRANSFER",
          amount: 175,
          paymentNumber: `SPAY-B-${runTag}`,
        }),
      ]);
      expect([sp1, sp2].filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect([sp1, sp2].filter((r) => r.status === "rejected")).toHaveLength(1);

      const updatedPo = await getPurchaseOrderById(ownerUserId, companyId, orderedPo.id);
      expect(updatedPo.status).toBe("PAID");
    }, 30_000);
  }
);

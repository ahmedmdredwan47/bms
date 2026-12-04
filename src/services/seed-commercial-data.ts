import { Prisma } from "@/generated/prisma/client";
import type { PrismaClient } from "@/db/prisma";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 86_400_000);
}

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 86_400_000);
}

function joinAddress(parts: Array<string | null | undefined>): string | null {
  const cleaned = parts.map((p) => (p ?? "").trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned.join(", ") : null;
}

function formatAddressList(
  addresses: Array<{
    type: string;
    isDefault: boolean;
    addressLine1: string;
    city: string;
    state: string | null;
    postalCode: string | null;
    country: string;
  }>,
  preferredType?: string
): string | null {
  const match =
    (preferredType
      ? (addresses.find((a) => a.type === preferredType && a.isDefault) ??
        addresses.find((a) => a.type === preferredType))
      : undefined) ??
    addresses.find((a) => a.isDefault) ??
    addresses[0];
  if (!match) return null;
  return joinAddress([
    match.addressLine1,
    match.city,
    match.state,
    match.postalCode,
    match.country,
  ]);
}

interface SeedLineSpec {
  productId: string;
  productSku: string;
  productName: string;
  unitCode: string | null;
  description: string | null;
  quantity: number;
  unitPrice: number;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: number;
  taxRate: number;
}

function computeSeedTotals(
  items: SeedLineSpec[],
  docDiscountType: "PERCENTAGE" | "FIXED" = "PERCENTAGE",
  docDiscountValue = 0
) {
  let subtotal = 0;
  let lineDiscountTotal = 0;

  const intermediate = items.map((item, idx) => {
    const grossAmount = round2(item.quantity * item.unitPrice);
    const discountAmount =
      item.discountType === "PERCENTAGE"
        ? round2((grossAmount * item.discountValue) / 100)
        : round2(Math.min(grossAmount, item.discountValue));
    const netBeforeDoc = round2(grossAmount - discountAmount);
    subtotal = round2(subtotal + grossAmount);
    lineDiscountTotal = round2(lineDiscountTotal + discountAmount);
    return {
      ...item,
      lineNumber: idx + 1,
      grossAmount,
      discountAmount,
      netBeforeDoc,
    };
  });

  const netAfterLine = round2(subtotal - lineDiscountTotal);
  const documentDiscountAmount =
    docDiscountType === "PERCENTAGE"
      ? round2((netAfterLine * docDiscountValue) / 100)
      : round2(Math.min(netAfterLine, docDiscountValue));

  let remainingDoc = documentDiscountAmount;
  const lastPositiveIdx = intermediate.reduce(
    (acc, row, idx) => (row.netBeforeDoc > 0 ? idx : acc),
    -1
  );

  let taxTotal = 0;
  const computedItems = intermediate.map((row, idx) => {
    let allocDoc = 0;
    if (documentDiscountAmount > 0 && netAfterLine > 0 && row.netBeforeDoc > 0) {
      if (idx === lastPositiveIdx) {
        allocDoc = remainingDoc;
      } else {
        allocDoc = round2((documentDiscountAmount * row.netBeforeDoc) / netAfterLine);
        remainingDoc = round2(remainingDoc - allocDoc);
      }
    }
    const taxable = Math.max(0, round2(row.netBeforeDoc - allocDoc));
    const taxAmount = round2((taxable * row.taxRate) / 100);
    taxTotal = round2(taxTotal + taxAmount);
    const lineTotal = round2(row.netBeforeDoc + taxAmount);
    return {
      ...row,
      taxAmount,
      lineTotal,
    };
  });

  const discountTotal = round2(lineDiscountTotal + documentDiscountAmount);
  const totalAmount = round2(subtotal - discountTotal + taxTotal);

  return {
    items: computedItems,
    subtotal: new Prisma.Decimal(subtotal.toFixed(2)),
    lineDiscountTotal: new Prisma.Decimal(lineDiscountTotal.toFixed(2)),
    documentDiscountAmount: new Prisma.Decimal(documentDiscountAmount.toFixed(2)),
    discountTotal: new Prisma.Decimal(discountTotal.toFixed(2)),
    taxTotal: new Prisma.Decimal(taxTotal.toFixed(2)),
    totalAmount: new Prisma.Decimal(totalAmount.toFixed(2)),
    totalNumber: totalAmount,
  };
}

export async function seedCommercialDataForCompanies(
  prisma: PrismaClient,
  companyMap: Map<string, string>,
  branchMap: Map<string, Map<string, string>>,
  companyActorMap: Map<string, string>
): Promise<number> {
  let commercialDocsEnsured = 0;

  const nsCompanyId = companyMap.get("northstar-supply");
  if (!nsCompanyId) {
    return 0;
  }

  const nsBranches = branchMap.get("northstar-supply");
  const hqBranchId = nsBranches?.get("HQ");
  const northBranchId = nsBranches?.get("NORTH");
  const eastBranchId = nsBranches?.get("EAST");
  const actorId = companyActorMap.get(nsCompanyId) ?? null;

  const company = await prisma.company.findUnique({ where: { id: nsCompanyId } });
  if (!company || !hqBranchId || !northBranchId || !eastBranchId) {
    return 0;
  }

  const [customers, suppliers, products] = await Promise.all([
    prisma.customer.findMany({
      where: {
        companyId: nsCompanyId,
        code: { in: ["CUST-1001", "CUST-1002", "CUST-1003"] },
      },
      include: { addresses: true },
    }),
    prisma.supplier.findMany({
      where: {
        companyId: nsCompanyId,
        code: { in: ["SUP-2001", "SUP-2002", "SUP-2003"] },
      },
      include: { addresses: true },
    }),
    prisma.product.findMany({
      where: {
        companyId: nsCompanyId,
        sku: {
          in: ["NS-GLV-50L", "NS-BOX-1612", "NS-WRAP-18", "NS-STRAP-KIT", "NS-RACK-72"],
        },
      },
      include: { unit: { select: { code: true } } },
    }),
  ]);

  const customerByCode = new Map(customers.map((c) => [c.code ?? "", c]));
  const supplierByCode = new Map(suppliers.map((s) => [s.code ?? "", s]));
  const productBySku = new Map(products.map((p) => [p.sku, p]));

  const c1 = customerByCode.get("CUST-1001");
  const c2 = customerByCode.get("CUST-1002");
  const c3 = customerByCode.get("CUST-1003");
  const s1 = supplierByCode.get("SUP-2001");
  const s2 = supplierByCode.get("SUP-2002");
  const s3 = supplierByCode.get("SUP-2003");
  const pGlv = productBySku.get("NS-GLV-50L");
  const pBox = productBySku.get("NS-BOX-1612");
  const pWrap = productBySku.get("NS-WRAP-18");
  const pStrap = productBySku.get("NS-STRAP-KIT");
  const pRack = productBySku.get("NS-RACK-72");

  if (
    !c1 ||
    !c2 ||
    !c3 ||
    !s1 ||
    !s2 ||
    !s3 ||
    !pGlv ||
    !pBox ||
    !pWrap ||
    !pStrap ||
    !pRack
  ) {
    return 0;
  }

  const companyAddress = joinAddress([
    company.addressLine1,
    company.city,
    company.state,
    company.postalCode,
    company.country,
  ]);
  const c1Billing = formatAddressList(c1.addresses, "BILLING");
  const c1Shipping = formatAddressList(c1.addresses, "SHIPPING") ?? c1Billing;
  const c2Billing = formatAddressList(c2.addresses, "BILLING");
  const s1Address = formatAddressList(s1.addresses);
  const s2Address = formatAddressList(s2.addresses);
  const s3Address = formatAddressList(s3.addresses);

  // 1) Quotation SQ-2026-0101 (CONVERTED) -> Sales Order SO-2026-0101 (INVOICED) -> INV-2026-0101 (PAID)
  const sq1Calc = computeSeedTotals([
    {
      productId: pGlv.id,
      productSku: pGlv.sku,
      productName: pGlv.name,
      unitCode: pGlv.unit?.code ?? null,
      description: "Bulk PPE box pack",
      quantity: 4,
      unitPrice: Number(pGlv.sellingPrice),
      discountType: "PERCENTAGE",
      discountValue: 5,
      taxRate: Number(pGlv.taxRate),
    },
    {
      productId: pBox.id,
      productSku: pBox.sku,
      productName: pBox.name,
      unitCode: pBox.unit?.code ?? null,
      description: "Shipping cartons",
      quantity: 5,
      unitPrice: Number(pBox.sellingPrice),
      discountType: "FIXED",
      discountValue: 10,
      taxRate: Number(pBox.taxRate),
    },
  ]);

  const existingSq1 = await prisma.salesQuotation.findUnique({
    where: {
      companyId_quotationNumberNormalized: {
        companyId: nsCompanyId,
        quotationNumberNormalized: "SQ-2026-0101",
      },
    },
  });

  const sq1 =
    existingSq1 ??
    (await prisma.salesQuotation.create({
      data: {
        companyId: nsCompanyId,
        branchId: hqBranchId,
        customerId: c1.id,
        quotationNumber: "SQ-2026-0101",
        quotationNumberNormalized: "SQ-2026-0101",
        status: "CONVERTED",
        quoteDate: daysAgo(18),
        validUntil: daysFromNow(12),
        currency: company.currency,
        discountType: "PERCENTAGE",
        discountValue: new Prisma.Decimal("0"),
        subtotal: sq1Calc.subtotal,
        lineDiscountTotal: sq1Calc.lineDiscountTotal,
        documentDiscountAmount: sq1Calc.documentDiscountAmount,
        discountTotal: sq1Calc.discountTotal,
        taxTotal: sq1Calc.taxTotal,
        totalAmount: sq1Calc.totalAmount,
        notes: "Annual replenishment agreement.",
        terms: c1.paymentTerms,
        sentAt: daysAgo(17),
        acceptedAt: daysAgo(16),
        createdById: actorId,
        updatedById: actorId,
        items: {
          create: sq1Calc.items.map((item) => ({
            lineNumber: item.lineNumber,
            productId: item.productId,
            productSku: item.productSku,
            productName: item.productName,
            unitCode: item.unitCode,
            description: item.description,
            quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
            unitPrice: new Prisma.Decimal(item.unitPrice.toFixed(4)),
            grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
            discountType: item.discountType,
            discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
            discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
            taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
            taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
            lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
          })),
        },
      },
    }));
  commercialDocsEnsured += 1;

  // 2) Open Quotation SQ-2026-0102 (SENT)
  const sq2Calc = computeSeedTotals(
    [
      {
        productId: pRack.id,
        productSku: pRack.sku,
        productName: pRack.name,
        unitCode: pRack.unit?.code ?? null,
        description: "Pallet bay shelving expansion",
        quantity: 2,
        unitPrice: Number(pRack.sellingPrice),
        discountType: "PERCENTAGE",
        discountValue: 0,
        taxRate: Number(pRack.taxRate),
      },
    ],
    "PERCENTAGE",
    5
  );

  await prisma.salesQuotation.upsert({
    where: {
      companyId_quotationNumberNormalized: {
        companyId: nsCompanyId,
        quotationNumberNormalized: "SQ-2026-0102",
      },
    },
    update: {},
    create: {
      companyId: nsCompanyId,
      branchId: northBranchId,
      customerId: c2.id,
      quotationNumber: "SQ-2026-0102",
      quotationNumberNormalized: "SQ-2026-0102",
      status: "SENT",
      quoteDate: daysAgo(5),
      validUntil: daysFromNow(25),
      currency: company.currency,
      discountType: "PERCENTAGE",
      discountValue: new Prisma.Decimal("5.0000"),
      subtotal: sq2Calc.subtotal,
      lineDiscountTotal: sq2Calc.lineDiscountTotal,
      documentDiscountAmount: sq2Calc.documentDiscountAmount,
      discountTotal: sq2Calc.discountTotal,
      taxTotal: sq2Calc.taxTotal,
      totalAmount: sq2Calc.totalAmount,
      notes: "Quoted with 5% volume loyalty discount.",
      terms: c2.paymentTerms,
      sentAt: daysAgo(4),
      createdById: actorId,
      updatedById: actorId,
      items: {
        create: sq2Calc.items.map((item) => ({
          lineNumber: item.lineNumber,
          productId: item.productId,
          productSku: item.productSku,
          productName: item.productName,
          unitCode: item.unitCode,
          description: item.description,
          quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
          unitPrice: new Prisma.Decimal(item.unitPrice.toFixed(4)),
          grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
          discountType: item.discountType,
          discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
          discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
          taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
          taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
          lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
        })),
      },
    },
  });
  commercialDocsEnsured += 1;

  // SO-2026-0101 (INVOICED) + INV-2026-0101 (PAID)
  const existingSo1 = await prisma.salesOrder.findUnique({
    where: {
      companyId_orderNumberNormalized: {
        companyId: nsCompanyId,
        orderNumberNormalized: "SO-2026-0101",
      },
    },
  });

  const so1 =
    existingSo1 ??
    (await prisma.salesOrder.create({
      data: {
        companyId: nsCompanyId,
        branchId: hqBranchId,
        customerId: c1.id,
        quotationId: sq1.id,
        orderNumber: "SO-2026-0101",
        orderNumberNormalized: "SO-2026-0101",
        status: "INVOICED",
        orderDate: daysAgo(15),
        expectedDeliveryDate: daysAgo(11),
        currency: company.currency,
        discountType: "PERCENTAGE",
        discountValue: new Prisma.Decimal("0"),
        subtotal: sq1Calc.subtotal,
        lineDiscountTotal: sq1Calc.lineDiscountTotal,
        documentDiscountAmount: sq1Calc.documentDiscountAmount,
        discountTotal: sq1Calc.discountTotal,
        taxTotal: sq1Calc.taxTotal,
        totalAmount: sq1Calc.totalAmount,
        billingAddressSnapshot: c1Billing,
        shippingAddressSnapshot: c1Shipping,
        notes: "Converted from SQ-2026-0101",
        terms: c1.paymentTerms,
        approvedAt: daysAgo(15),
        approvedById: actorId,
        invoicedAt: daysAgo(14),
        createdById: actorId,
        updatedById: actorId,
        items: {
          create: sq1Calc.items.map((item) => ({
            lineNumber: item.lineNumber,
            productId: item.productId,
            productSku: item.productSku,
            productName: item.productName,
            unitCode: item.unitCode,
            description: item.description,
            quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
            unitPrice: new Prisma.Decimal(item.unitPrice.toFixed(4)),
            grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
            discountType: item.discountType,
            discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
            discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
            taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
            taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
            lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
          })),
        },
      },
    }));
  commercialDocsEnsured += 1;

  // Idempotently create INV-2026-0101 + full payment + SALE_OUT stock movements
  const existingInv1 = await prisma.salesInvoice.findUnique({
    where: {
      companyId_invoiceNumberNormalized: {
        companyId: nsCompanyId,
        invoiceNumberNormalized: "INV-2026-0101",
      },
    },
  });

  if (!existingInv1) {
    await prisma.$transaction(
      async (tx) => {
        const inv1 = await tx.salesInvoice.create({
          data: {
            companyId: nsCompanyId,
            branchId: hqBranchId,
            customerId: c1.id,
            salesOrderId: so1.id,
            invoiceNumber: "INV-2026-0101",
            invoiceNumberNormalized: "INV-2026-0101",
            status: "PAID",
            issueDate: daysAgo(14),
            dueDate: daysFromNow(16),
            currency: company.currency,
            customerNameSnapshot: c1.name,
            customerEmailSnapshot: c1.email,
            customerPhoneSnapshot: c1.phone,
            customerTaxIdSnapshot: c1.taxId,
            billingAddressSnapshot: c1Billing,
            shippingAddressSnapshot: c1Shipping,
            companyNameSnapshot: company.name,
            companyLegalNameSnapshot: company.legalName,
            companyTaxIdSnapshot: company.taxId,
            companyAddressSnapshot: companyAddress,
            discountType: "PERCENTAGE",
            discountValue: new Prisma.Decimal("0"),
            subtotal: sq1Calc.subtotal,
            lineDiscountTotal: sq1Calc.lineDiscountTotal,
            documentDiscountAmount: sq1Calc.documentDiscountAmount,
            discountTotal: sq1Calc.discountTotal,
            taxTotal: sq1Calc.taxTotal,
            totalAmount: sq1Calc.totalAmount,
            paidAmount: sq1Calc.totalAmount,
            balanceDue: new Prisma.Decimal("0.00"),
            notes: "Delivered from HQ dock",
            terms: c1.paymentTerms,
            createdById: actorId,
            items: {
              create: sq1Calc.items.map((item) => ({
                lineNumber: item.lineNumber,
                productId: item.productId,
                productSku: item.productSku,
                productName: item.productName,
                unitCode: item.unitCode,
                description: item.description,
                quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
                unitPrice: new Prisma.Decimal(item.unitPrice.toFixed(4)),
                unitCostAtSale: new Prisma.Decimal("12.0000"),
                grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
                discountType: item.discountType,
                discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
                discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
                taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
                taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
                lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
              })),
            },
          },
        });

        const pay1 = await tx.customerPayment.create({
          data: {
            companyId: nsCompanyId,
            customerId: c1.id,
            salesInvoiceId: inv1.id,
            branchId: hqBranchId,
            paymentNumber: "PAY-IN-2026-0101",
            paymentNumberNormalized: "PAY-IN-2026-0101",
            referenceNumber: "ACH-20260101",
            referenceNumberNormalized: "ACH-20260101",
            paymentDate: daysAgo(9),
            paymentMethod: "BANK_TRANSFER",
            amount: sq1Calc.totalAmount,
            currency: company.currency,
            notes: "Settled in full via ACH transfer",
            recordedById: actorId,
          },
        });

        await tx.customerTransaction.createMany({
          data: [
            {
              companyId: nsCompanyId,
              customerId: c1.id,
              salesInvoiceId: inv1.id,
              reference: "INV-2026-0101",
              type: "INVOICE",
              status: "PAID",
              transactionDate: daysAgo(14),
              dueDate: daysFromNow(16),
              amount: sq1Calc.totalAmount,
              currency: company.currency,
              notes: "Invoice issued from SO-2026-0101",
            },
            {
              companyId: nsCompanyId,
              customerId: c1.id,
              salesInvoiceId: inv1.id,
              customerPaymentId: pay1.id,
              reference: "PAY-IN-2026-0101",
              type: "PAYMENT",
              status: "PAID",
              transactionDate: daysAgo(9),
              amount: sq1Calc.totalAmount,
              currency: company.currency,
              notes: "Customer payment against INV-2026-0101",
            },
          ],
        });

        for (const item of sq1Calc.items) {
          const balance = await tx.stockBalance.findUnique({
            where: {
              companyId_productId_warehouseId: {
                companyId: nsCompanyId,
                productId: item.productId,
                warehouseId: hqBranchId,
              },
            },
          });
          const before = balance ? Number(balance.quantityOnHand) : 0;
          const after = Math.max(0, round4(before - item.quantity));
          const unitCost = balance ? Number(balance.averageCost) : 12;
          const totalValue = round2(after * unitCost);
          await tx.stockBalance.upsert({
            where: {
              companyId_productId_warehouseId: {
                companyId: nsCompanyId,
                productId: item.productId,
                warehouseId: hqBranchId,
              },
            },
            update: {
              quantityOnHand: new Prisma.Decimal(after.toFixed(4)),
              totalValue: new Prisma.Decimal(totalValue.toFixed(2)),
              lastMovementAt: daysAgo(14),
            },
            create: {
              companyId: nsCompanyId,
              productId: item.productId,
              warehouseId: hqBranchId,
              quantityOnHand: new Prisma.Decimal(after.toFixed(4)),
              averageCost: new Prisma.Decimal(unitCost.toFixed(4)),
              totalValue: new Prisma.Decimal(totalValue.toFixed(2)),
              lastMovementAt: daysAgo(14),
            },
          });

          await tx.stockMovement.create({
            data: {
              companyId: nsCompanyId,
              productId: item.productId,
              warehouseId: hqBranchId,
              movementType: "SALE_OUT",
              quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
              quantityDelta: new Prisma.Decimal((-item.quantity).toFixed(4)),
              quantityBefore: new Prisma.Decimal(before.toFixed(4)),
              quantityAfter: new Prisma.Decimal(after.toFixed(4)),
              unitCost: new Prisma.Decimal(unitCost.toFixed(4)),
              totalCost: new Prisma.Decimal(round2(item.quantity * unitCost).toFixed(2)),
              referenceNumber: "INV-2026-0101",
              reason: "Sales invoice INV-2026-0101 fulfillment",
              salesInvoiceId: inv1.id,
              createdById: actorId,
              occurredAt: daysAgo(14),
            },
          });
        }
      },
      { maxWait: 10_000, timeout: 30_000 }
    );
  }
  commercialDocsEnsured += 1;

  // Approved Sales Order SO-2026-0102 ready to convert + Draft Sales Order SO-2026-0103
  const so2Calc = computeSeedTotals([
    {
      productId: pBox.id,
      productSku: pBox.sku,
      productName: pBox.name,
      unitCode: pBox.unit?.code ?? null,
      description: "Corrugated pack fulfillment",
      quantity: 2,
      unitPrice: Number(pBox.sellingPrice),
      discountType: "PERCENTAGE",
      discountValue: 0,
      taxRate: Number(pBox.taxRate),
    },
    {
      productId: pStrap.id,
      productSku: pStrap.sku,
      productName: pStrap.name,
      unitCode: pStrap.unit?.code ?? null,
      description: "Banding strap kits",
      quantity: 2,
      unitPrice: Number(pStrap.sellingPrice),
      discountType: "PERCENTAGE",
      discountValue: 10,
      taxRate: Number(pStrap.taxRate),
    },
  ]);

  await prisma.salesOrder.upsert({
    where: {
      companyId_orderNumberNormalized: {
        companyId: nsCompanyId,
        orderNumberNormalized: "SO-2026-0102",
      },
    },
    update: {},
    create: {
      companyId: nsCompanyId,
      branchId: hqBranchId,
      customerId: c2.id,
      orderNumber: "SO-2026-0102",
      orderNumberNormalized: "SO-2026-0102",
      status: "APPROVED",
      orderDate: daysAgo(3),
      expectedDeliveryDate: daysFromNow(4),
      currency: company.currency,
      discountType: "PERCENTAGE",
      discountValue: new Prisma.Decimal("0"),
      subtotal: so2Calc.subtotal,
      lineDiscountTotal: so2Calc.lineDiscountTotal,
      documentDiscountAmount: so2Calc.documentDiscountAmount,
      discountTotal: so2Calc.discountTotal,
      taxTotal: so2Calc.taxTotal,
      totalAmount: so2Calc.totalAmount,
      notes: "Approved by operations manager; awaiting invoice conversion.",
      terms: c2.paymentTerms,
      approvedAt: daysAgo(2),
      approvedById: actorId,
      createdById: actorId,
      updatedById: actorId,
      items: {
        create: so2Calc.items.map((item) => ({
          lineNumber: item.lineNumber,
          productId: item.productId,
          productSku: item.productSku,
          productName: item.productName,
          unitCode: item.unitCode,
          description: item.description,
          quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
          unitPrice: new Prisma.Decimal(item.unitPrice.toFixed(4)),
          grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
          discountType: item.discountType,
          discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
          discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
          taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
          taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
          lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
        })),
      },
    },
  });
  commercialDocsEnsured += 1;

  const so3Calc = computeSeedTotals([
    {
      productId: pWrap.id,
      productSku: pWrap.sku,
      productName: pWrap.name,
      unitCode: pWrap.unit?.code ?? null,
      description: "Stretch wrap cases",
      quantity: 3,
      unitPrice: Number(pWrap.sellingPrice),
      discountType: "PERCENTAGE",
      discountValue: 0,
      taxRate: Number(pWrap.taxRate),
    },
  ]);

  await prisma.salesOrder.upsert({
    where: {
      companyId_orderNumberNormalized: {
        companyId: nsCompanyId,
        orderNumberNormalized: "SO-2026-0103",
      },
    },
    update: {},
    create: {
      companyId: nsCompanyId,
      branchId: eastBranchId,
      customerId: c3.id,
      orderNumber: "SO-2026-0103",
      orderNumberNormalized: "SO-2026-0103",
      status: "DRAFT",
      orderDate: daysAgo(1),
      expectedDeliveryDate: daysFromNow(7),
      currency: company.currency,
      discountType: "PERCENTAGE",
      discountValue: new Prisma.Decimal("0"),
      subtotal: so3Calc.subtotal,
      lineDiscountTotal: so3Calc.lineDiscountTotal,
      documentDiscountAmount: so3Calc.documentDiscountAmount,
      discountTotal: so3Calc.discountTotal,
      taxTotal: so3Calc.taxTotal,
      totalAmount: so3Calc.totalAmount,
      notes: "Pending customer PO reference before approval.",
      terms: c3.paymentTerms,
      createdById: actorId,
      updatedById: actorId,
      items: {
        create: so3Calc.items.map((item) => ({
          lineNumber: item.lineNumber,
          productId: item.productId,
          productSku: item.productSku,
          productName: item.productName,
          unitCode: item.unitCode,
          description: item.description,
          quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
          unitPrice: new Prisma.Decimal(item.unitPrice.toFixed(4)),
          grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
          discountType: item.discountType,
          discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
          discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
          taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
          taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
          lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
        })),
      },
    },
  });
  commercialDocsEnsured += 1;

  // Partial invoice INV-2026-0102 with partial payment PAY-IN-2026-0102
  const inv2Calc = computeSeedTotals([
    {
      productId: pWrap.id,
      productSku: pWrap.sku,
      productName: pWrap.name,
      unitCode: pWrap.unit?.code ?? null,
      description: "Priority East Hub dispatch",
      quantity: 3,
      unitPrice: Number(pWrap.sellingPrice),
      discountType: "PERCENTAGE",
      discountValue: 0,
      taxRate: Number(pWrap.taxRate),
    },
  ]);
  const partialInvPaid = round2(inv2Calc.totalNumber / 2);
  const partialInvBalance = round2(inv2Calc.totalNumber - partialInvPaid);

  const existingInv2 = await prisma.salesInvoice.findUnique({
    where: {
      companyId_invoiceNumberNormalized: {
        companyId: nsCompanyId,
        invoiceNumberNormalized: "INV-2026-0102",
      },
    },
  });

  if (!existingInv2) {
    await prisma.$transaction(
      async (tx) => {
        const inv2 = await tx.salesInvoice.create({
          data: {
            companyId: nsCompanyId,
            branchId: eastBranchId,
            customerId: c2.id,
            invoiceNumber: "INV-2026-0102",
            invoiceNumberNormalized: "INV-2026-0102",
            status: "PARTIAL",
            issueDate: daysAgo(8),
            dueDate: daysFromNow(22),
            currency: company.currency,
            customerNameSnapshot: c2.name,
            customerEmailSnapshot: c2.email,
            customerPhoneSnapshot: c2.phone,
            customerTaxIdSnapshot: c2.taxId,
            billingAddressSnapshot: c2Billing,
            companyNameSnapshot: company.name,
            companyLegalNameSnapshot: company.legalName,
            companyTaxIdSnapshot: company.taxId,
            companyAddressSnapshot: companyAddress,
            discountType: "PERCENTAGE",
            discountValue: new Prisma.Decimal("0"),
            subtotal: inv2Calc.subtotal,
            lineDiscountTotal: inv2Calc.lineDiscountTotal,
            documentDiscountAmount: inv2Calc.documentDiscountAmount,
            discountTotal: inv2Calc.discountTotal,
            taxTotal: inv2Calc.taxTotal,
            totalAmount: inv2Calc.totalAmount,
            paidAmount: new Prisma.Decimal(partialInvPaid.toFixed(2)),
            balanceDue: new Prisma.Decimal(partialInvBalance.toFixed(2)),
            notes: "Direct emergency dispatch; 50% deposit collected.",
            terms: c2.paymentTerms,
            createdById: actorId,
            items: {
              create: inv2Calc.items.map((item) => ({
                lineNumber: item.lineNumber,
                productId: item.productId,
                productSku: item.productSku,
                productName: item.productName,
                unitCode: item.unitCode,
                description: item.description,
                quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
                unitPrice: new Prisma.Decimal(item.unitPrice.toFixed(4)),
                unitCostAtSale: new Prisma.Decimal("35.0000"),
                grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
                discountType: item.discountType,
                discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
                discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
                taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
                taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
                lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
              })),
            },
          },
        });

        const pay2 = await tx.customerPayment.create({
          data: {
            companyId: nsCompanyId,
            customerId: c2.id,
            salesInvoiceId: inv2.id,
            branchId: eastBranchId,
            paymentNumber: "PAY-IN-2026-0102",
            paymentNumberNormalized: "PAY-IN-2026-0102",
            referenceNumber: "CARD-9811",
            referenceNumberNormalized: "CARD-9811",
            paymentDate: daysAgo(6),
            paymentMethod: "CARD",
            amount: new Prisma.Decimal(partialInvPaid.toFixed(2)),
            currency: company.currency,
            notes: "50% deposit via corporate card",
            recordedById: actorId,
          },
        });

        await tx.customerTransaction.createMany({
          data: [
            {
              companyId: nsCompanyId,
              customerId: c2.id,
              salesInvoiceId: inv2.id,
              reference: "INV-2026-0102",
              type: "INVOICE",
              status: "PARTIAL",
              transactionDate: daysAgo(8),
              dueDate: daysFromNow(22),
              amount: inv2Calc.totalAmount,
              currency: company.currency,
              notes: "Direct sales invoice",
            },
            {
              companyId: nsCompanyId,
              customerId: c2.id,
              salesInvoiceId: inv2.id,
              customerPaymentId: pay2.id,
              reference: "PAY-IN-2026-0102",
              type: "PAYMENT",
              status: "PAID",
              transactionDate: daysAgo(6),
              amount: new Prisma.Decimal(partialInvPaid.toFixed(2)),
              currency: company.currency,
              notes: "Deposit received for INV-2026-0102",
            },
          ],
        });
      },
      { maxWait: 10_000, timeout: 30_000 }
    );
  }
  commercialDocsEnsured += 1;

  // Purchasing 1: PO-2026-0201 (PAID) + Receipt GRN-2026-0201 + Bill BILL-2026-0201 (PAID) + PAY-OUT-2026-0201
  const po1Calc = computeSeedTotals([
    {
      productId: pGlv.id,
      productSku: pGlv.sku,
      productName: pGlv.name,
      unitCode: pGlv.unit?.code ?? null,
      description: "Restock nitrile glove master cases",
      quantity: 12,
      unitPrice: Number(pGlv.purchasePrice),
      discountType: "PERCENTAGE",
      discountValue: 0,
      taxRate: Number(pGlv.taxRate),
    },
  ]);

  const existingPo1 = await prisma.purchaseOrder.findUnique({
    where: {
      companyId_poNumberNormalized: {
        companyId: nsCompanyId,
        poNumberNormalized: "PO-2026-0201",
      },
    },
    include: { items: true },
  });

  if (!existingPo1) {
    await prisma.$transaction(
      async (tx) => {
        const po1 = await tx.purchaseOrder.create({
          data: {
            companyId: nsCompanyId,
            branchId: hqBranchId,
            supplierId: s1.id,
            poNumber: "PO-2026-0201",
            poNumberNormalized: "PO-2026-0201",
            status: "PAID",
            orderDate: daysAgo(20),
            expectedDate: daysAgo(13),
            orderedAt: daysAgo(19),
            receivedAt: daysAgo(13),
            currency: company.currency,
            supplierNameSnapshot: s1.name,
            supplierAddressSnapshot: s1Address,
            discountType: "PERCENTAGE",
            discountValue: new Prisma.Decimal("0"),
            subtotal: po1Calc.subtotal,
            lineDiscountTotal: po1Calc.lineDiscountTotal,
            documentDiscountAmount: po1Calc.documentDiscountAmount,
            discountTotal: po1Calc.discountTotal,
            taxTotal: po1Calc.taxTotal,
            totalAmount: po1Calc.totalAmount,
            notes: "Standard HQ safety replenishment.",
            terms: s1.paymentTerms,
            approvedById: actorId,
            createdById: actorId,
            updatedById: actorId,
            items: {
              create: po1Calc.items.map((item) => ({
                lineNumber: item.lineNumber,
                productId: item.productId,
                productSku: item.productSku,
                productName: item.productName,
                unitCode: item.unitCode,
                description: item.description,
                orderedQty: new Prisma.Decimal(item.quantity.toFixed(4)),
                receivedQty: new Prisma.Decimal(item.quantity.toFixed(4)),
                billedQty: new Prisma.Decimal(item.quantity.toFixed(4)),
                unitCost: new Prisma.Decimal(item.unitPrice.toFixed(4)),
                grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
                discountType: item.discountType,
                discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
                discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
                taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
                taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
                lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
              })),
            },
          },
          include: { items: true },
        });

        const poItem = po1.items[0]!;
        const grn1 = await tx.purchaseReceipt.create({
          data: {
            companyId: nsCompanyId,
            purchaseOrderId: po1.id,
            warehouseId: hqBranchId,
            supplierId: s1.id,
            receiptNumber: "GRN-2026-0201",
            receiptNumberNormalized: "GRN-2026-0201",
            receivedAt: daysAgo(13),
            notes: "All 12 cases inspected on HQ dock.",
            receivedById: actorId,
          },
        });

        await tx.purchaseReceiptItem.create({
          data: {
            companyId: nsCompanyId,
            receiptId: grn1.id,
            purchaseOrderItemId: poItem.id,
            productId: pGlv.id,
            productSku: pGlv.sku,
            productName: pGlv.name,
            unitCode: pGlv.unit?.code ?? null,
            quantityReceived: poItem.orderedQty,
            unitCost: poItem.unitCost,
            totalCost: new Prisma.Decimal(
              round2(12 * Number(poItem.unitCost)).toFixed(2)
            ),
          },
        });

        const balance = await tx.stockBalance.findUnique({
          where: {
            companyId_productId_warehouseId: {
              companyId: nsCompanyId,
              productId: pGlv.id,
              warehouseId: hqBranchId,
            },
          },
        });
        const before = balance ? Number(balance.quantityOnHand) : 0;
        const after = round4(before + 12);
        const unitCost = Number(poItem.unitCost);
        const totalValue = round2(after * unitCost);
        await tx.stockBalance.upsert({
          where: {
            companyId_productId_warehouseId: {
              companyId: nsCompanyId,
              productId: pGlv.id,
              warehouseId: hqBranchId,
            },
          },
          update: {
            quantityOnHand: new Prisma.Decimal(after.toFixed(4)),
            totalValue: new Prisma.Decimal(totalValue.toFixed(2)),
            lastMovementAt: daysAgo(13),
          },
          create: {
            companyId: nsCompanyId,
            productId: pGlv.id,
            warehouseId: hqBranchId,
            quantityOnHand: new Prisma.Decimal(after.toFixed(4)),
            averageCost: new Prisma.Decimal(unitCost.toFixed(4)),
            totalValue: new Prisma.Decimal(totalValue.toFixed(2)),
            lastMovementAt: daysAgo(13),
          },
        });

        await tx.stockMovement.create({
          data: {
            companyId: nsCompanyId,
            productId: pGlv.id,
            warehouseId: hqBranchId,
            movementType: "PURCHASE_RECEIPT",
            quantity: new Prisma.Decimal("12.0000"),
            quantityDelta: new Prisma.Decimal("12.0000"),
            quantityBefore: new Prisma.Decimal(before.toFixed(4)),
            quantityAfter: new Prisma.Decimal(after.toFixed(4)),
            unitCost: new Prisma.Decimal(unitCost.toFixed(4)),
            totalCost: new Prisma.Decimal(round2(12 * unitCost).toFixed(2)),
            referenceNumber: "GRN-2026-0201",
            reason: "Goods receipt for PO-2026-0201",
            goodsReceiptId: grn1.id,
            createdById: actorId,
            occurredAt: daysAgo(13),
          },
        });

        const bill1 = await tx.supplierBill.create({
          data: {
            companyId: nsCompanyId,
            purchaseOrderId: po1.id,
            supplierId: s1.id,
            branchId: hqBranchId,
            billNumber: "BILL-2026-0201",
            billNumberNormalized: "BILL-2026-0201",
            vendorInvoiceNumber: "SUP-INV-4490",
            status: "PAID",
            billDate: daysAgo(12),
            dueDate: daysFromNow(18),
            currency: company.currency,
            supplierNameSnapshot: s1.name,
            supplierEmailSnapshot: s1.email,
            supplierTaxIdSnapshot: s1.taxId,
            supplierAddressSnapshot: s1Address,
            discountType: "PERCENTAGE",
            discountValue: new Prisma.Decimal("0"),
            subtotal: po1Calc.subtotal,
            lineDiscountTotal: po1Calc.lineDiscountTotal,
            documentDiscountAmount: po1Calc.documentDiscountAmount,
            discountTotal: po1Calc.discountTotal,
            taxTotal: po1Calc.taxTotal,
            totalAmount: po1Calc.totalAmount,
            paidAmount: po1Calc.totalAmount,
            balanceDue: new Prisma.Decimal("0.00"),
            notes: "Matched 3-way against PO-2026-0201 & GRN-2026-0201",
            createdById: actorId,
            items: {
              create: po1Calc.items.map((item) => ({
                purchaseOrderItemId: poItem.id,
                lineNumber: item.lineNumber,
                productId: item.productId,
                productSku: item.productSku,
                productName: item.productName,
                unitCode: item.unitCode,
                description: item.description,
                quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
                unitCost: new Prisma.Decimal(item.unitPrice.toFixed(4)),
                grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
                discountType: item.discountType,
                discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
                discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
                taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
                taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
                lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
              })),
            },
          },
        });

        await tx.supplierPayment.create({
          data: {
            companyId: nsCompanyId,
            supplierId: s1.id,
            supplierBillId: bill1.id,
            branchId: hqBranchId,
            paymentNumber: "PAY-OUT-2026-0201",
            paymentNumberNormalized: "PAY-OUT-2026-0201",
            referenceNumber: "WIRE-88201",
            referenceNumberNormalized: "WIRE-88201",
            paymentDate: daysAgo(7),
            paymentMethod: "BANK_TRANSFER",
            amount: po1Calc.totalAmount,
            currency: company.currency,
            notes: "Wire remittance to supplier",
            recordedById: actorId,
          },
        });

        await tx.supplierPurchase.create({
          data: {
            companyId: nsCompanyId,
            supplierId: s1.id,
            purchaseOrderId: po1.id,
            reference: "PO-2026-0201",
            status: "PAID",
            orderDate: daysAgo(20),
            expectedDate: daysAgo(13),
            receivedDate: daysAgo(13),
            totalAmount: po1Calc.totalAmount,
            currency: company.currency,
            itemCount: 1,
            notes: "Paid via BILL-2026-0201",
          },
        });
      },
      { maxWait: 10_000, timeout: 30_000 }
    );
  }
  commercialDocsEnsured += 1;

  // Purchasing 2: PO-2026-0202 (PARTIALLY_RECEIVED) + GRN-2026-0202 + open BILL-2026-0202
  const po2Calc = computeSeedTotals([
    {
      productId: pBox.id,
      productSku: pBox.sku,
      productName: pBox.name,
      unitCode: pBox.unit?.code ?? null,
      description: "Heavy-wall shipping cartons",
      quantity: 20,
      unitPrice: Number(pBox.purchasePrice),
      discountType: "PERCENTAGE",
      discountValue: 0,
      taxRate: Number(pBox.taxRate),
    },
  ]);

  const existingPo2 = await prisma.purchaseOrder.findUnique({
    where: {
      companyId_poNumberNormalized: {
        companyId: nsCompanyId,
        poNumberNormalized: "PO-2026-0202",
      },
    },
  });

  if (!existingPo2) {
    const partialBillCalc = computeSeedTotals([
      {
        productId: pBox.id,
        productSku: pBox.sku,
        productName: pBox.name,
        unitCode: pBox.unit?.code ?? null,
        description: "First tranche 10 units",
        quantity: 10,
        unitPrice: Number(pBox.purchasePrice),
        discountType: "PERCENTAGE",
        discountValue: 0,
        taxRate: Number(pBox.taxRate),
      },
    ]);

    await prisma.$transaction(
      async (tx) => {
        const po2 = await tx.purchaseOrder.create({
          data: {
            companyId: nsCompanyId,
            branchId: hqBranchId,
            supplierId: s2.id,
            poNumber: "PO-2026-0202",
            poNumberNormalized: "PO-2026-0202",
            status: "PARTIALLY_RECEIVED",
            orderDate: daysAgo(9),
            expectedDate: daysFromNow(3),
            orderedAt: daysAgo(9),
            currency: company.currency,
            supplierNameSnapshot: s2.name,
            supplierAddressSnapshot: s2Address,
            discountType: "PERCENTAGE",
            discountValue: new Prisma.Decimal("0"),
            subtotal: po2Calc.subtotal,
            lineDiscountTotal: po2Calc.lineDiscountTotal,
            documentDiscountAmount: po2Calc.documentDiscountAmount,
            discountTotal: po2Calc.discountTotal,
            taxTotal: po2Calc.taxTotal,
            totalAmount: po2Calc.totalAmount,
            notes: "Split delivery: 10 units arrived, 10 units in transit.",
            terms: s2.paymentTerms,
            approvedById: actorId,
            createdById: actorId,
            updatedById: actorId,
            items: {
              create: po2Calc.items.map((item) => ({
                lineNumber: item.lineNumber,
                productId: item.productId,
                productSku: item.productSku,
                productName: item.productName,
                unitCode: item.unitCode,
                description: item.description,
                orderedQty: new Prisma.Decimal("20.0000"),
                receivedQty: new Prisma.Decimal("10.0000"),
                billedQty: new Prisma.Decimal("10.0000"),
                unitCost: new Prisma.Decimal(item.unitPrice.toFixed(4)),
                grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
                discountType: item.discountType,
                discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
                discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
                taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
                taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
                lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
              })),
            },
          },
          include: { items: true },
        });

        const poItem = po2.items[0]!;
        const grn2 = await tx.purchaseReceipt.create({
          data: {
            companyId: nsCompanyId,
            purchaseOrderId: po2.id,
            warehouseId: hqBranchId,
            supplierId: s2.id,
            receiptNumber: "GRN-2026-0202",
            receiptNumberNormalized: "GRN-2026-0202",
            receivedAt: daysAgo(4),
            notes: "First pallet of 10 cartons received.",
            receivedById: actorId,
          },
        });

        await tx.purchaseReceiptItem.create({
          data: {
            companyId: nsCompanyId,
            receiptId: grn2.id,
            purchaseOrderItemId: poItem.id,
            productId: pBox.id,
            productSku: pBox.sku,
            productName: pBox.name,
            unitCode: pBox.unit?.code ?? null,
            quantityReceived: new Prisma.Decimal("10.0000"),
            unitCost: poItem.unitCost,
            totalCost: new Prisma.Decimal(
              round2(10 * Number(poItem.unitCost)).toFixed(2)
            ),
          },
        });

        const balance = await tx.stockBalance.findUnique({
          where: {
            companyId_productId_warehouseId: {
              companyId: nsCompanyId,
              productId: pBox.id,
              warehouseId: hqBranchId,
            },
          },
        });
        const before = balance ? Number(balance.quantityOnHand) : 0;
        const after = round4(before + 10);
        const unitCost = Number(poItem.unitCost);
        const totalValue = round2(after * unitCost);
        await tx.stockBalance.upsert({
          where: {
            companyId_productId_warehouseId: {
              companyId: nsCompanyId,
              productId: pBox.id,
              warehouseId: hqBranchId,
            },
          },
          update: {
            quantityOnHand: new Prisma.Decimal(after.toFixed(4)),
            totalValue: new Prisma.Decimal(totalValue.toFixed(2)),
            lastMovementAt: daysAgo(4),
          },
          create: {
            companyId: nsCompanyId,
            productId: pBox.id,
            warehouseId: hqBranchId,
            quantityOnHand: new Prisma.Decimal(after.toFixed(4)),
            averageCost: new Prisma.Decimal(unitCost.toFixed(4)),
            totalValue: new Prisma.Decimal(totalValue.toFixed(2)),
            lastMovementAt: daysAgo(4),
          },
        });

        await tx.stockMovement.create({
          data: {
            companyId: nsCompanyId,
            productId: pBox.id,
            warehouseId: hqBranchId,
            movementType: "PURCHASE_RECEIPT",
            quantity: new Prisma.Decimal("10.0000"),
            quantityDelta: new Prisma.Decimal("10.0000"),
            quantityBefore: new Prisma.Decimal(before.toFixed(4)),
            quantityAfter: new Prisma.Decimal(after.toFixed(4)),
            unitCost: new Prisma.Decimal(unitCost.toFixed(4)),
            totalCost: new Prisma.Decimal(round2(10 * unitCost).toFixed(2)),
            referenceNumber: "GRN-2026-0202",
            reason: "Partial goods receipt for PO-2026-0202",
            goodsReceiptId: grn2.id,
            createdById: actorId,
            occurredAt: daysAgo(4),
          },
        });

        await tx.supplierBill.create({
          data: {
            companyId: nsCompanyId,
            purchaseOrderId: po2.id,
            supplierId: s2.id,
            branchId: hqBranchId,
            billNumber: "BILL-2026-0202",
            billNumberNormalized: "BILL-2026-0202",
            vendorInvoiceNumber: "MW-2026-771",
            status: "POSTED",
            billDate: daysAgo(3),
            dueDate: daysFromNow(27),
            currency: company.currency,
            supplierNameSnapshot: s2.name,
            supplierEmailSnapshot: s2.email,
            supplierTaxIdSnapshot: s2.taxId,
            supplierAddressSnapshot: s2Address,
            discountType: "PERCENTAGE",
            discountValue: new Prisma.Decimal("0"),
            subtotal: partialBillCalc.subtotal,
            lineDiscountTotal: partialBillCalc.lineDiscountTotal,
            documentDiscountAmount: partialBillCalc.documentDiscountAmount,
            discountTotal: partialBillCalc.discountTotal,
            taxTotal: partialBillCalc.taxTotal,
            totalAmount: partialBillCalc.totalAmount,
            paidAmount: new Prisma.Decimal("0.00"),
            balanceDue: partialBillCalc.totalAmount,
            notes: "Billed for first received tranche (10 units).",
            createdById: actorId,
            items: {
              create: partialBillCalc.items.map((item) => ({
                purchaseOrderItemId: poItem.id,
                lineNumber: item.lineNumber,
                productId: item.productId,
                productSku: item.productSku,
                productName: item.productName,
                unitCode: item.unitCode,
                description: item.description,
                quantity: new Prisma.Decimal(item.quantity.toFixed(4)),
                unitCost: new Prisma.Decimal(item.unitPrice.toFixed(4)),
                grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
                discountType: item.discountType,
                discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
                discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
                taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
                taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
                lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
              })),
            },
          },
        });
      },
      { maxWait: 10_000, timeout: 30_000 }
    );
  }
  commercialDocsEnsured += 1;

  // Purchasing 3: PO-2026-0203 (ORDERED, ready to receive) and PO-2026-0204 (DRAFT, editable)
  const po3Calc = computeSeedTotals([
    {
      productId: pStrap.id,
      productSku: pStrap.sku,
      productName: pStrap.name,
      unitCode: pStrap.unit?.code ?? null,
      description: "Pallet strapping kits for North Hub",
      quantity: 8,
      unitPrice: Number(pStrap.purchasePrice),
      discountType: "PERCENTAGE",
      discountValue: 0,
      taxRate: Number(pStrap.taxRate),
    },
  ]);

  await prisma.purchaseOrder.upsert({
    where: {
      companyId_poNumberNormalized: {
        companyId: nsCompanyId,
        poNumberNormalized: "PO-2026-0203",
      },
    },
    update: {},
    create: {
      companyId: nsCompanyId,
      branchId: northBranchId,
      supplierId: s3.id,
      poNumber: "PO-2026-0203",
      poNumberNormalized: "PO-2026-0203",
      status: "ORDERED",
      orderDate: daysAgo(2),
      expectedDate: daysFromNow(5),
      orderedAt: daysAgo(2),
      currency: company.currency,
      supplierNameSnapshot: s3.name,
      supplierAddressSnapshot: s3Address,
      discountType: "PERCENTAGE",
      discountValue: new Prisma.Decimal("0"),
      subtotal: po3Calc.subtotal,
      lineDiscountTotal: po3Calc.lineDiscountTotal,
      documentDiscountAmount: po3Calc.documentDiscountAmount,
      discountTotal: po3Calc.discountTotal,
      taxTotal: po3Calc.taxTotal,
      totalAmount: po3Calc.totalAmount,
      notes: "Dispatched to North Hub; ready for dock receiving.",
      terms: s3.paymentTerms,
      approvedById: actorId,
      createdById: actorId,
      updatedById: actorId,
      items: {
        create: po3Calc.items.map((item) => ({
          lineNumber: item.lineNumber,
          productId: item.productId,
          productSku: item.productSku,
          productName: item.productName,
          unitCode: item.unitCode,
          description: item.description,
          orderedQty: new Prisma.Decimal(item.quantity.toFixed(4)),
          receivedQty: new Prisma.Decimal("0"),
          billedQty: new Prisma.Decimal("0"),
          unitCost: new Prisma.Decimal(item.unitPrice.toFixed(4)),
          grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
          discountType: item.discountType,
          discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
          discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
          taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
          taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
          lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
        })),
      },
    },
  });
  commercialDocsEnsured += 1;

  const po4Calc = computeSeedTotals([
    {
      productId: pWrap.id,
      productSku: pWrap.sku,
      productName: pWrap.name,
      unitCode: pWrap.unit?.code ?? null,
      description: "East Hub film restock draft",
      quantity: 6,
      unitPrice: Number(pWrap.purchasePrice),
      discountType: "PERCENTAGE",
      discountValue: 0,
      taxRate: Number(pWrap.taxRate),
    },
  ]);

  await prisma.purchaseOrder.upsert({
    where: {
      companyId_poNumberNormalized: {
        companyId: nsCompanyId,
        poNumberNormalized: "PO-2026-0204",
      },
    },
    update: {},
    create: {
      companyId: nsCompanyId,
      branchId: eastBranchId,
      supplierId: s1.id,
      poNumber: "PO-2026-0204",
      poNumberNormalized: "PO-2026-0204",
      status: "DRAFT",
      orderDate: daysAgo(1),
      expectedDate: daysFromNow(10),
      currency: company.currency,
      supplierNameSnapshot: s1.name,
      supplierAddressSnapshot: s1Address,
      discountType: "PERCENTAGE",
      discountValue: new Prisma.Decimal("0"),
      subtotal: po4Calc.subtotal,
      lineDiscountTotal: po4Calc.lineDiscountTotal,
      documentDiscountAmount: po4Calc.documentDiscountAmount,
      discountTotal: po4Calc.discountTotal,
      taxTotal: po4Calc.taxTotal,
      totalAmount: po4Calc.totalAmount,
      notes: "Draft reorder pending manager approval.",
      terms: s1.paymentTerms,
      createdById: actorId,
      updatedById: actorId,
      items: {
        create: po4Calc.items.map((item) => ({
          lineNumber: item.lineNumber,
          productId: item.productId,
          productSku: item.productSku,
          productName: item.productName,
          unitCode: item.unitCode,
          description: item.description,
          orderedQty: new Prisma.Decimal(item.quantity.toFixed(4)),
          receivedQty: new Prisma.Decimal("0"),
          billedQty: new Prisma.Decimal("0"),
          unitCost: new Prisma.Decimal(item.unitPrice.toFixed(4)),
          grossAmount: new Prisma.Decimal(item.grossAmount.toFixed(2)),
          discountType: item.discountType,
          discountValue: new Prisma.Decimal(item.discountValue.toFixed(4)),
          discountAmount: new Prisma.Decimal(item.discountAmount.toFixed(2)),
          taxRate: new Prisma.Decimal(item.taxRate.toFixed(2)),
          taxAmount: new Prisma.Decimal(item.taxAmount.toFixed(2)),
          lineTotal: new Prisma.Decimal(item.lineTotal.toFixed(2)),
        })),
      },
    },
  });
  commercialDocsEnsured += 1;

  return commercialDocsEnsured;
}

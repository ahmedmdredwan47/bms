-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENTAGE', 'FIXED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'CARD', 'CHECK', 'MOBILE_PAYMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "SalesQuotationStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CONVERTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SalesOrderStatus" AS ENUM ('DRAFT', 'APPROVED', 'INVOICED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SalesInvoiceStatus" AS ENUM ('ISSUED', 'PARTIAL', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "SupplierBillStatus" AS ENUM ('POSTED', 'PARTIAL', 'PAID', 'VOID');

-- AlterEnum
ALTER TYPE "PurchaseOrderStatus" ADD VALUE 'PARTIALLY_RECEIVED';

-- AlterTable
ALTER TABLE "customer_transactions" ADD COLUMN     "customerPaymentId" TEXT,
ADD COLUMN     "salesInvoiceId" TEXT;

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "goodsReceiptId" TEXT,
ADD COLUMN     "salesInvoiceId" TEXT;

-- AlterTable
ALTER TABLE "supplier_purchases" ADD COLUMN     "purchaseOrderId" TEXT;

-- CreateTable
CREATE TABLE "sales_quotations" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "quotationNumber" TEXT NOT NULL,
    "quotationNumberNormalized" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "status" "SalesQuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "quoteDate" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(16,2) NOT NULL,
    "lineDiscountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "documentDiscountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "discountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(16,2) NOT NULL,
    "notes" TEXT,
    "terms" TEXT,
    "sentAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_quotation_items" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "productId" TEXT NOT NULL,
    "productSku" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitCode" TEXT,
    "description" TEXT,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unitPrice" DECIMAL(14,4) NOT NULL,
    "grossAmount" DECIMAL(16,2) NOT NULL,
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL(16,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_quotation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_orders" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "quotationId" TEXT,
    "orderNumber" TEXT NOT NULL,
    "orderNumberNormalized" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "status" "SalesOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "orderDate" TIMESTAMP(3) NOT NULL,
    "expectedDeliveryDate" TIMESTAMP(3),
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(16,2) NOT NULL,
    "lineDiscountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "documentDiscountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "discountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(16,2) NOT NULL,
    "billingAddressSnapshot" TEXT,
    "shippingAddressSnapshot" TEXT,
    "notes" TEXT,
    "terms" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "invoicedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_order_items" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "salesOrderId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "productId" TEXT NOT NULL,
    "productSku" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitCode" TEXT,
    "description" TEXT,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unitPrice" DECIMAL(14,4) NOT NULL,
    "grossAmount" DECIMAL(16,2) NOT NULL,
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL(16,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoices" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "salesOrderId" TEXT,
    "invoiceNumber" TEXT NOT NULL,
    "invoiceNumberNormalized" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "status" "SalesInvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "issueDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3),
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "customerNameSnapshot" TEXT NOT NULL,
    "customerEmailSnapshot" TEXT,
    "customerPhoneSnapshot" TEXT,
    "customerTaxIdSnapshot" TEXT,
    "billingAddressSnapshot" TEXT,
    "shippingAddressSnapshot" TEXT,
    "companyNameSnapshot" TEXT NOT NULL,
    "companyLegalNameSnapshot" TEXT,
    "companyTaxIdSnapshot" TEXT,
    "companyAddressSnapshot" TEXT,
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(16,2) NOT NULL,
    "lineDiscountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "documentDiscountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "discountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(16,2) NOT NULL,
    "paidAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "balanceDue" DECIMAL(16,2) NOT NULL,
    "notes" TEXT,
    "terms" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice_items" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "productId" TEXT NOT NULL,
    "productSku" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitCode" TEXT,
    "description" TEXT,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unitPrice" DECIMAL(14,4) NOT NULL,
    "unitCostAtSale" DECIMAL(14,4),
    "grossAmount" DECIMAL(16,2) NOT NULL,
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL(16,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_payments" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "salesInvoiceId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "paymentNumber" TEXT NOT NULL,
    "paymentNumberNormalized" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "referenceNumberNormalized" TEXT,
    "idempotencyKey" TEXT,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "notes" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "poNumber" TEXT NOT NULL,
    "poNumberNormalized" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "orderDate" TIMESTAMP(3) NOT NULL,
    "expectedDate" TIMESTAMP(3),
    "orderedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "supplierNameSnapshot" TEXT NOT NULL,
    "supplierAddressSnapshot" TEXT,
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(16,2) NOT NULL,
    "lineDiscountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "documentDiscountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "discountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(16,2) NOT NULL,
    "notes" TEXT,
    "terms" TEXT,
    "approvedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "productId" TEXT NOT NULL,
    "productSku" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitCode" TEXT,
    "description" TEXT,
    "orderedQty" DECIMAL(14,4) NOT NULL,
    "receivedQty" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "billedQty" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "grossAmount" DECIMAL(16,2) NOT NULL,
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL(16,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipts" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "receiptNumberNormalized" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "receivedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipt_items" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "purchaseOrderItemId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productSku" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitCode" TEXT,
    "quantityReceived" DECIMAL(14,4) NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "totalCost" DECIMAL(16,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_receipt_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_bills" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "purchaseOrderId" TEXT,
    "supplierId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "billNumber" TEXT NOT NULL,
    "billNumberNormalized" TEXT NOT NULL,
    "vendorInvoiceNumber" TEXT,
    "idempotencyKey" TEXT,
    "status" "SupplierBillStatus" NOT NULL DEFAULT 'POSTED',
    "billDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3),
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "supplierNameSnapshot" TEXT NOT NULL,
    "supplierEmailSnapshot" TEXT,
    "supplierTaxIdSnapshot" TEXT,
    "supplierAddressSnapshot" TEXT,
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(16,2) NOT NULL,
    "lineDiscountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "documentDiscountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "discountTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxTotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(16,2) NOT NULL,
    "paidAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "balanceDue" DECIMAL(16,2) NOT NULL,
    "notes" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplier_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_bill_items" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "purchaseOrderItemId" TEXT,
    "lineNumber" INTEGER NOT NULL,
    "productId" TEXT NOT NULL,
    "productSku" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitCode" TEXT,
    "description" TEXT,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "grossAmount" DECIMAL(16,2) NOT NULL,
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL(16,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_bill_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "supplierBillId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "paymentNumber" TEXT NOT NULL,
    "paymentNumberNormalized" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "referenceNumberNormalized" TEXT,
    "idempotencyKey" TEXT,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "notes" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_quotations_companyId_status_quoteDate_idx" ON "sales_quotations"("companyId", "status", "quoteDate");

-- CreateIndex
CREATE INDEX "sales_quotations_companyId_customerId_quoteDate_idx" ON "sales_quotations"("companyId", "customerId", "quoteDate");

-- CreateIndex
CREATE INDEX "sales_quotations_companyId_branchId_idx" ON "sales_quotations"("companyId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_quotations_id_companyId_key" ON "sales_quotations"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_quotations_companyId_quotationNumberNormalized_key" ON "sales_quotations"("companyId", "quotationNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "sales_quotations_companyId_idempotencyKey_key" ON "sales_quotations"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "sales_quotation_items_companyId_quotationId_idx" ON "sales_quotation_items"("companyId", "quotationId");

-- CreateIndex
CREATE INDEX "sales_quotation_items_companyId_productId_idx" ON "sales_quotation_items"("companyId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_quotation_items_quotationId_lineNumber_key" ON "sales_quotation_items"("quotationId", "lineNumber");

-- CreateIndex
CREATE UNIQUE INDEX "sales_orders_quotationId_key" ON "sales_orders"("quotationId");

-- CreateIndex
CREATE INDEX "sales_orders_companyId_status_orderDate_idx" ON "sales_orders"("companyId", "status", "orderDate");

-- CreateIndex
CREATE INDEX "sales_orders_companyId_customerId_orderDate_idx" ON "sales_orders"("companyId", "customerId", "orderDate");

-- CreateIndex
CREATE INDEX "sales_orders_companyId_branchId_idx" ON "sales_orders"("companyId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_orders_id_companyId_key" ON "sales_orders"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_orders_companyId_orderNumberNormalized_key" ON "sales_orders"("companyId", "orderNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "sales_orders_companyId_idempotencyKey_key" ON "sales_orders"("companyId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "sales_orders_quotationId_companyId_key" ON "sales_orders"("quotationId", "companyId");

-- CreateIndex
CREATE INDEX "sales_order_items_companyId_salesOrderId_idx" ON "sales_order_items"("companyId", "salesOrderId");

-- CreateIndex
CREATE INDEX "sales_order_items_companyId_productId_idx" ON "sales_order_items"("companyId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_order_items_salesOrderId_lineNumber_key" ON "sales_order_items"("salesOrderId", "lineNumber");

-- CreateIndex
CREATE INDEX "sales_invoices_companyId_status_issueDate_idx" ON "sales_invoices"("companyId", "status", "issueDate");

-- CreateIndex
CREATE INDEX "sales_invoices_companyId_customerId_issueDate_idx" ON "sales_invoices"("companyId", "customerId", "issueDate");

-- CreateIndex
CREATE INDEX "sales_invoices_companyId_branchId_idx" ON "sales_invoices"("companyId", "branchId");

-- CreateIndex
CREATE INDEX "sales_invoices_companyId_salesOrderId_idx" ON "sales_invoices"("companyId", "salesOrderId");

-- CreateIndex
CREATE INDEX "sales_invoices_companyId_dueDate_idx" ON "sales_invoices"("companyId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_id_companyId_key" ON "sales_invoices"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_companyId_invoiceNumberNormalized_key" ON "sales_invoices"("companyId", "invoiceNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_companyId_idempotencyKey_key" ON "sales_invoices"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "sales_invoice_items_companyId_invoiceId_idx" ON "sales_invoice_items"("companyId", "invoiceId");

-- CreateIndex
CREATE INDEX "sales_invoice_items_companyId_productId_idx" ON "sales_invoice_items"("companyId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoice_items_invoiceId_lineNumber_key" ON "sales_invoice_items"("invoiceId", "lineNumber");

-- CreateIndex
CREATE INDEX "customer_payments_companyId_salesInvoiceId_paymentDate_idx" ON "customer_payments"("companyId", "salesInvoiceId", "paymentDate");

-- CreateIndex
CREATE INDEX "customer_payments_companyId_customerId_paymentDate_idx" ON "customer_payments"("companyId", "customerId", "paymentDate");

-- CreateIndex
CREATE INDEX "customer_payments_companyId_branchId_idx" ON "customer_payments"("companyId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_payments_id_companyId_key" ON "customer_payments"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_payments_companyId_paymentNumberNormalized_key" ON "customer_payments"("companyId", "paymentNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "customer_payments_companyId_referenceNumberNormalized_key" ON "customer_payments"("companyId", "referenceNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "customer_payments_companyId_idempotencyKey_key" ON "customer_payments"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "purchase_orders_companyId_status_orderDate_idx" ON "purchase_orders"("companyId", "status", "orderDate");

-- CreateIndex
CREATE INDEX "purchase_orders_companyId_supplierId_orderDate_idx" ON "purchase_orders"("companyId", "supplierId", "orderDate");

-- CreateIndex
CREATE INDEX "purchase_orders_companyId_branchId_idx" ON "purchase_orders"("companyId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_id_companyId_key" ON "purchase_orders"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_companyId_poNumberNormalized_key" ON "purchase_orders"("companyId", "poNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_companyId_idempotencyKey_key" ON "purchase_orders"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "purchase_order_items_companyId_purchaseOrderId_idx" ON "purchase_order_items"("companyId", "purchaseOrderId");

-- CreateIndex
CREATE INDEX "purchase_order_items_companyId_productId_idx" ON "purchase_order_items"("companyId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_id_companyId_key" ON "purchase_order_items"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_purchaseOrderId_lineNumber_key" ON "purchase_order_items"("purchaseOrderId", "lineNumber");

-- CreateIndex
CREATE INDEX "purchase_receipts_companyId_purchaseOrderId_receivedAt_idx" ON "purchase_receipts"("companyId", "purchaseOrderId", "receivedAt");

-- CreateIndex
CREATE INDEX "purchase_receipts_companyId_warehouseId_receivedAt_idx" ON "purchase_receipts"("companyId", "warehouseId", "receivedAt");

-- CreateIndex
CREATE INDEX "purchase_receipts_companyId_supplierId_idx" ON "purchase_receipts"("companyId", "supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_id_companyId_key" ON "purchase_receipts"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_companyId_receiptNumberNormalized_key" ON "purchase_receipts"("companyId", "receiptNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_companyId_idempotencyKey_key" ON "purchase_receipts"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "purchase_receipt_items_companyId_receiptId_idx" ON "purchase_receipt_items"("companyId", "receiptId");

-- CreateIndex
CREATE INDEX "purchase_receipt_items_companyId_productId_idx" ON "purchase_receipt_items"("companyId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_items_receiptId_purchaseOrderItemId_key" ON "purchase_receipt_items"("receiptId", "purchaseOrderItemId");

-- CreateIndex
CREATE INDEX "supplier_bills_companyId_status_billDate_idx" ON "supplier_bills"("companyId", "status", "billDate");

-- CreateIndex
CREATE INDEX "supplier_bills_companyId_supplierId_billDate_idx" ON "supplier_bills"("companyId", "supplierId", "billDate");

-- CreateIndex
CREATE INDEX "supplier_bills_companyId_purchaseOrderId_idx" ON "supplier_bills"("companyId", "purchaseOrderId");

-- CreateIndex
CREATE INDEX "supplier_bills_companyId_branchId_idx" ON "supplier_bills"("companyId", "branchId");

-- CreateIndex
CREATE INDEX "supplier_bills_companyId_dueDate_idx" ON "supplier_bills"("companyId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_bills_id_companyId_key" ON "supplier_bills"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_bills_companyId_billNumberNormalized_key" ON "supplier_bills"("companyId", "billNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_bills_companyId_idempotencyKey_key" ON "supplier_bills"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "supplier_bill_items_companyId_billId_idx" ON "supplier_bill_items"("companyId", "billId");

-- CreateIndex
CREATE INDEX "supplier_bill_items_companyId_productId_idx" ON "supplier_bill_items"("companyId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_bill_items_billId_lineNumber_key" ON "supplier_bill_items"("billId", "lineNumber");

-- CreateIndex
CREATE INDEX "supplier_payments_companyId_supplierBillId_paymentDate_idx" ON "supplier_payments"("companyId", "supplierBillId", "paymentDate");

-- CreateIndex
CREATE INDEX "supplier_payments_companyId_supplierId_paymentDate_idx" ON "supplier_payments"("companyId", "supplierId", "paymentDate");

-- CreateIndex
CREATE INDEX "supplier_payments_companyId_branchId_idx" ON "supplier_payments"("companyId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_id_companyId_key" ON "supplier_payments"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_companyId_paymentNumberNormalized_key" ON "supplier_payments"("companyId", "paymentNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_companyId_referenceNumberNormalized_key" ON "supplier_payments"("companyId", "referenceNumberNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_companyId_idempotencyKey_key" ON "supplier_payments"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "customer_transactions_companyId_salesInvoiceId_idx" ON "customer_transactions"("companyId", "salesInvoiceId");

-- CreateIndex
CREATE INDEX "customer_transactions_companyId_customerPaymentId_idx" ON "customer_transactions"("companyId", "customerPaymentId");

-- CreateIndex
CREATE INDEX "stock_movements_companyId_salesInvoiceId_idx" ON "stock_movements"("companyId", "salesInvoiceId");

-- CreateIndex
CREATE INDEX "stock_movements_companyId_goodsReceiptId_idx" ON "stock_movements"("companyId", "goodsReceiptId");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_purchases_purchaseOrderId_key" ON "supplier_purchases"("purchaseOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_purchases_purchaseOrderId_companyId_key" ON "supplier_purchases"("purchaseOrderId", "companyId");

-- AddForeignKey
ALTER TABLE "customer_transactions" ADD CONSTRAINT "customer_transactions_salesInvoiceId_companyId_fkey" FOREIGN KEY ("salesInvoiceId", "companyId") REFERENCES "sales_invoices"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_transactions" ADD CONSTRAINT "customer_transactions_customerPaymentId_companyId_fkey" FOREIGN KEY ("customerPaymentId", "companyId") REFERENCES "customer_payments"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchases" ADD CONSTRAINT "supplier_purchases_purchaseOrderId_companyId_fkey" FOREIGN KEY ("purchaseOrderId", "companyId") REFERENCES "purchase_orders"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_salesInvoiceId_companyId_fkey" FOREIGN KEY ("salesInvoiceId", "companyId") REFERENCES "sales_invoices"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_goodsReceiptId_companyId_fkey" FOREIGN KEY ("goodsReceiptId", "companyId") REFERENCES "purchase_receipts"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_branchId_companyId_fkey" FOREIGN KEY ("branchId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_customerId_companyId_fkey" FOREIGN KEY ("customerId", "companyId") REFERENCES "customers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_quotationId_companyId_fkey" FOREIGN KEY ("quotationId", "companyId") REFERENCES "sales_quotations"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_branchId_companyId_fkey" FOREIGN KEY ("branchId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_customerId_companyId_fkey" FOREIGN KEY ("customerId", "companyId") REFERENCES "customers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_quotationId_companyId_fkey" FOREIGN KEY ("quotationId", "companyId") REFERENCES "sales_quotations"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_salesOrderId_companyId_fkey" FOREIGN KEY ("salesOrderId", "companyId") REFERENCES "sales_orders"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_branchId_companyId_fkey" FOREIGN KEY ("branchId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_customerId_companyId_fkey" FOREIGN KEY ("customerId", "companyId") REFERENCES "customers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_salesOrderId_companyId_fkey" FOREIGN KEY ("salesOrderId", "companyId") REFERENCES "sales_orders"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_invoiceId_companyId_fkey" FOREIGN KEY ("invoiceId", "companyId") REFERENCES "sales_invoices"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_customerId_companyId_fkey" FOREIGN KEY ("customerId", "companyId") REFERENCES "customers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_salesInvoiceId_companyId_fkey" FOREIGN KEY ("salesInvoiceId", "companyId") REFERENCES "sales_invoices"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_branchId_companyId_fkey" FOREIGN KEY ("branchId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_branchId_companyId_fkey" FOREIGN KEY ("branchId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplierId_companyId_fkey" FOREIGN KEY ("supplierId", "companyId") REFERENCES "suppliers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchaseOrderId_companyId_fkey" FOREIGN KEY ("purchaseOrderId", "companyId") REFERENCES "purchase_orders"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_purchaseOrderId_companyId_fkey" FOREIGN KEY ("purchaseOrderId", "companyId") REFERENCES "purchase_orders"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_warehouseId_companyId_fkey" FOREIGN KEY ("warehouseId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_supplierId_companyId_fkey" FOREIGN KEY ("supplierId", "companyId") REFERENCES "suppliers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_receiptId_companyId_fkey" FOREIGN KEY ("receiptId", "companyId") REFERENCES "purchase_receipts"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_purchaseOrderItemId_companyId_fkey" FOREIGN KEY ("purchaseOrderItemId", "companyId") REFERENCES "purchase_order_items"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_purchaseOrderId_companyId_fkey" FOREIGN KEY ("purchaseOrderId", "companyId") REFERENCES "purchase_orders"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_supplierId_companyId_fkey" FOREIGN KEY ("supplierId", "companyId") REFERENCES "suppliers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_branchId_companyId_fkey" FOREIGN KEY ("branchId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bill_items" ADD CONSTRAINT "supplier_bill_items_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bill_items" ADD CONSTRAINT "supplier_bill_items_billId_companyId_fkey" FOREIGN KEY ("billId", "companyId") REFERENCES "supplier_bills"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bill_items" ADD CONSTRAINT "supplier_bill_items_purchaseOrderItemId_companyId_fkey" FOREIGN KEY ("purchaseOrderItemId", "companyId") REFERENCES "purchase_order_items"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bill_items" ADD CONSTRAINT "supplier_bill_items_productId_companyId_fkey" FOREIGN KEY ("productId", "companyId") REFERENCES "products"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplierId_companyId_fkey" FOREIGN KEY ("supplierId", "companyId") REFERENCES "suppliers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplierBillId_companyId_fkey" FOREIGN KEY ("supplierBillId", "companyId") REFERENCES "supplier_bills"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_branchId_companyId_fkey" FOREIGN KEY ("branchId", "companyId") REFERENCES "branches"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Sales & Purchasing Integrity Constraints & Partial Unique Indexes
CREATE UNIQUE INDEX "sales_invoices_unique_active_order_key"
  ON "sales_invoices"("companyId", "salesOrderId")
  WHERE "salesOrderId" IS NOT NULL AND "status" <> 'VOID';

ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_totals_non_negative"
  CHECK ("subtotal" >= 0 AND "discountTotal" >= 0 AND "taxTotal" >= 0 AND "totalAmount" >= 0);

ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_values_valid"
  CHECK ("quantity" > 0 AND "unitPrice" >= 0 AND "discountValue" >= 0 AND "discountAmount" >= 0 AND "taxRate" >= 0 AND "taxRate" <= 100 AND "taxAmount" >= 0 AND "lineTotal" >= 0);

ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_totals_non_negative"
  CHECK ("subtotal" >= 0 AND "discountTotal" >= 0 AND "taxTotal" >= 0 AND "totalAmount" >= 0);

ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_values_valid"
  CHECK ("quantity" > 0 AND "unitPrice" >= 0 AND "discountValue" >= 0 AND "discountAmount" >= 0 AND "taxRate" >= 0 AND "taxRate" <= 100 AND "taxAmount" >= 0 AND "lineTotal" >= 0);

ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_totals_and_balance_valid"
  CHECK ("subtotal" >= 0 AND "discountTotal" >= 0 AND "taxTotal" >= 0 AND "totalAmount" >= 0 AND "paidAmount" >= 0 AND "balanceDue" >= 0 AND "paidAmount" <= "totalAmount" AND "balanceDue" = "totalAmount" - "paidAmount");

ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_values_valid"
  CHECK ("quantity" > 0 AND "unitPrice" >= 0 AND "discountValue" >= 0 AND "discountAmount" >= 0 AND "taxRate" >= 0 AND "taxRate" <= 100 AND "taxAmount" >= 0 AND "lineTotal" >= 0);

ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_amount_positive"
  CHECK ("amount" > 0);

ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_totals_non_negative"
  CHECK ("subtotal" >= 0 AND "discountTotal" >= 0 AND "taxTotal" >= 0 AND "totalAmount" >= 0);

ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_values_valid"
  CHECK ("orderedQty" > 0 AND "receivedQty" >= 0 AND "receivedQty" <= "orderedQty" AND "billedQty" >= 0 AND "billedQty" <= "orderedQty" AND "unitCost" >= 0 AND "discountValue" >= 0 AND "discountAmount" >= 0 AND "taxRate" >= 0 AND "taxRate" <= 100 AND "taxAmount" >= 0 AND "lineTotal" >= 0);

ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_values_valid"
  CHECK ("quantityReceived" > 0 AND "unitCost" >= 0 AND "totalCost" >= 0);

ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_totals_and_balance_valid"
  CHECK ("subtotal" >= 0 AND "discountTotal" >= 0 AND "taxTotal" >= 0 AND "totalAmount" >= 0 AND "paidAmount" >= 0 AND "balanceDue" >= 0 AND "paidAmount" <= "totalAmount" AND "balanceDue" = "totalAmount" - "paidAmount");

ALTER TABLE "supplier_bill_items" ADD CONSTRAINT "supplier_bill_items_values_valid"
  CHECK ("quantity" > 0 AND "unitCost" >= 0 AND "discountValue" >= 0 AND "discountAmount" >= 0 AND "taxRate" >= 0 AND "taxRate" <= 100 AND "taxAmount" >= 0 AND "lineTotal" >= 0);

ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_amount_positive"
  CHECK ("amount" > 0);

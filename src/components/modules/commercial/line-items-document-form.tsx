"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { EntityFormShell } from "@/components/shared/entity-form-shell";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency, formatQuantity } from "@/lib/format";
import type { ApiErrorPayload } from "@/lib/form-errors";

export type CommercialDocKind =
  | "sales_quotation"
  | "sales_order"
  | "sales_invoice"
  | "purchase_order"
  | "supplier_bill";

export interface DocumentCounterpartyOption {
  id: string;
  code: string | null;
  name: string;
  paymentTerms?: string | null;
}

export interface DocumentWarehouseOption {
  id: string;
  code: string;
  name: string;
}

export interface DocumentProductOption {
  id: string;
  sku: string;
  name: string;
  unitCode: string | null;
  defaultUnitPrice: number;
  taxRate: number;
  trackInventory: boolean;
  balancesByWarehouse?: Record<string, number>;
}

export interface DocumentLineFormState {
  productId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: string;
  taxRate: string;
}

export interface CommercialDocumentFormInitialData {
  id?: string;
  counterpartyId: string;
  branchId: string;
  documentNumber: string;
  vendorInvoiceNumber?: string;
  primaryDate: string;
  secondaryDate: string;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: string;
  notes: string;
  terms: string;
  items: DocumentLineFormState[];
}

export interface CommercialDocumentFormProps {
  kind: CommercialDocKind;
  mode: "create" | "edit";
  companyName: string;
  companyCurrency: string;
  allowNegativeStock?: boolean;
  backHref: string;
  backLabel: string;
  eyebrow: string;
  title: string;
  description: string;
  submitLabel: string;
  counterparties: DocumentCounterpartyOption[];
  warehouses: DocumentWarehouseOption[];
  products: DocumentProductOption[];
  initialData?: CommercialDocumentFormInitialData;
}

const DISCOUNT_TYPE_LABELS: Record<"PERCENTAGE" | "FIXED", string> = {
  PERCENTAGE: "%",
  FIXED: "Fixed",
};

function createDocIdempotencyKey(kind: CommercialDocKind): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${kind}-${rand}`;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function computePreviewTotals(
  items: DocumentLineFormState[],
  docDiscountType: "PERCENTAGE" | "FIXED",
  docDiscountValueStr: string
) {
  let subtotal = 0;
  let lineDiscountTotal = 0;

  const staged = items.map((line) => {
    const qty = Math.max(0, Number(line.quantity) || 0);
    const unit = Math.max(0, Number(line.unitPrice) || 0);
    const gross = round2(qty * unit);
    const dVal = Math.max(0, Number(line.discountValue) || 0);
    const lineDisc =
      line.discountType === "PERCENTAGE"
        ? round2((gross * Math.min(100, dVal)) / 100)
        : round2(Math.min(gross, dVal));
    const netBeforeDoc = Math.max(0, round2(gross - lineDisc));
    const taxRate = Math.min(100, Math.max(0, Number(line.taxRate) || 0));

    subtotal = round2(subtotal + gross);
    lineDiscountTotal = round2(lineDiscountTotal + lineDisc);

    return { gross, lineDisc, netBeforeDoc, taxRate };
  });

  const netAfterLine = Math.max(0, round2(subtotal - lineDiscountTotal));
  const rawDocVal = Math.max(0, Number(docDiscountValueStr) || 0);
  const docDisc =
    docDiscountType === "PERCENTAGE"
      ? round2((netAfterLine * Math.min(100, rawDocVal)) / 100)
      : round2(Math.min(netAfterLine, rawDocVal));

  let taxTotal = 0;
  let remainingDoc = docDisc;
  const lastPositiveIdx = staged.reduce(
    (acc, row, idx) => (row.netBeforeDoc > 0 ? idx : acc),
    -1
  );

  const lineTotals = staged.map((row, idx) => {
    let alloc = 0;
    if (docDisc > 0 && netAfterLine > 0 && row.netBeforeDoc > 0) {
      if (idx === lastPositiveIdx) {
        alloc = remainingDoc;
      } else {
        alloc = Math.min(
          remainingDoc,
          round2((docDisc * row.netBeforeDoc) / netAfterLine)
        );
        remainingDoc = round2(remainingDoc - alloc);
      }
    }
    const taxable = Math.max(0, round2(row.netBeforeDoc - alloc));
    const tax = round2((taxable * row.taxRate) / 100);
    taxTotal = round2(taxTotal + tax);
    return round2(row.netBeforeDoc + tax);
  });

  const discountTotal = round2(lineDiscountTotal + docDisc);
  const grandTotal = round2(subtotal - discountTotal + taxTotal);

  return {
    subtotal,
    lineDiscountTotal,
    documentDiscountAmount: docDisc,
    discountTotal,
    taxTotal,
    grandTotal,
    lineTotals,
  };
}

export function CommercialDocumentForm({
  kind,
  mode,
  companyCurrency,
  allowNegativeStock = false,
  backHref,
  backLabel,
  eyebrow,
  title,
  description,
  submitLabel,
  counterparties,
  warehouses,
  products,
  initialData,
}: CommercialDocumentFormProps) {
  const router = useRouter();
  const isPurchasing = kind === "purchase_order" || kind === "supplier_bill";
  const isInvoiceOrBill = kind === "sales_invoice" || kind === "supplier_bill";
  const today = React.useMemo(() => new Date().toISOString().slice(0, 10), []);

  const defaultProduct = products[0];
  const [idempotencyKey, setIdempotencyKey] = React.useState(() =>
    createDocIdempotencyKey(kind)
  );
  const [counterpartyId, setCounterpartyId] = React.useState(
    initialData?.counterpartyId ?? counterparties[0]?.id ?? ""
  );
  const [branchId, setBranchId] = React.useState(
    initialData?.branchId ?? warehouses[0]?.id ?? ""
  );
  const [documentNumber, setDocumentNumber] = React.useState(
    initialData?.documentNumber ?? ""
  );
  const [vendorInvoiceNumber, setVendorInvoiceNumber] = React.useState(
    initialData?.vendorInvoiceNumber ?? ""
  );
  const [primaryDate, setPrimaryDate] = React.useState(initialData?.primaryDate ?? today);
  const [secondaryDate, setSecondaryDate] = React.useState(
    initialData?.secondaryDate ?? ""
  );
  const [discountType, setDiscountType] = React.useState<"PERCENTAGE" | "FIXED">(
    initialData?.discountType ?? "PERCENTAGE"
  );
  const [discountValue, setDiscountValue] = React.useState(
    initialData?.discountValue ?? "0"
  );
  const [notes, setNotes] = React.useState(initialData?.notes ?? "");
  const [terms, setTerms] = React.useState(initialData?.terms ?? "");
  const [items, setItems] = React.useState<DocumentLineFormState[]>(
    initialData?.items.length
      ? initialData.items
      : defaultProduct
        ? [
            {
              productId: defaultProduct.id,
              description: "",
              quantity: "1",
              unitPrice: String(defaultProduct.defaultUnitPrice),
              discountType: "PERCENTAGE",
              discountValue: "0",
              taxRate: String(defaultProduct.taxRate),
            },
          ]
        : []
  );

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const counterpartyLabel = isPurchasing ? "Supplier" : "Customer";
  const warehouseLabel = isPurchasing ? "Receiving Warehouse" : "Fulfillment Warehouse";
  const docNumberLabel =
    kind === "sales_quotation"
      ? "Quotation #"
      : kind === "sales_order"
        ? "Sales Order #"
        : kind === "sales_invoice"
          ? "Invoice #"
          : kind === "purchase_order"
            ? "PO #"
            : "Bill #";
  const primaryDateLabel =
    kind === "sales_quotation"
      ? "Quote Date"
      : kind === "sales_order"
        ? "Order Date"
        : kind === "sales_invoice"
          ? "Issue Date"
          : kind === "purchase_order"
            ? "Order Date"
            : "Bill Date";
  const secondaryDateLabel =
    kind === "sales_quotation"
      ? "Valid Until"
      : kind === "sales_order"
        ? "Expected Delivery"
        : kind === "sales_invoice"
          ? "Due Date"
          : kind === "purchase_order"
            ? "Expected Delivery"
            : "Due Date";

  const counterpartyItems = React.useMemo(
    () =>
      Object.fromEntries(
        counterparties.map((c) => [c.id, c.code ? `${c.name} (${c.code})` : c.name])
      ),
    [counterparties]
  );

  const warehouseItems = React.useMemo(
    () => Object.fromEntries(warehouses.map((w) => [w.id, `${w.name} (${w.code})`])),
    [warehouses]
  );

  const productItems = React.useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, `${p.sku} — ${p.name}`])),
    [products]
  );

  const productMap = React.useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const totals = React.useMemo(
    () => computePreviewTotals(items, discountType, discountValue),
    [items, discountType, discountValue]
  );

  function addLine() {
    const prod = products[0];
    setItems((prev) => [
      ...prev,
      {
        productId: prod?.id ?? "",
        description: "",
        quantity: "1",
        unitPrice: String(prod?.defaultUnitPrice ?? 0),
        discountType: "PERCENTAGE",
        discountValue: "0",
        taxRate: String(prod?.taxRate ?? 0),
      },
    ]);
  }

  function removeLine(index: number) {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  }

  function updateLine(index: number, patch: Partial<DocumentLineFormState>) {
    setItems((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  }

  function handleProductChange(index: number, nextProductId: string) {
    const prod = productMap.get(nextProductId);
    updateLine(index, {
      productId: nextProductId,
      unitPrice: prod ? String(prod.defaultUnitPrice) : "0",
      taxRate: prod ? String(prod.taxRate) : "0",
    });
  }

  function buildPayload(): Record<string, unknown> {
    const linePayload = items.map((line) => ({
      productId: line.productId,
      description: line.description.trim() || null,
      quantity: Number(line.quantity),
      ...(isPurchasing
        ? { unitCost: Number(line.unitPrice) }
        : { unitPrice: Number(line.unitPrice) }),
      discountType: line.discountType,
      discountValue: Number(line.discountValue) || 0,
      taxRate: Number(line.taxRate) || 0,
    }));

    const shared: Record<string, unknown> = {
      branchId,
      discountType,
      discountValue: Number(discountValue) || 0,
      notes: notes.trim() || null,
      ...(kind !== "supplier_bill" ? { terms: terms.trim() || null } : {}),
      ...(mode === "create" ? { idempotencyKey } : {}),
      items: linePayload,
    };

    if (kind === "sales_quotation") {
      return {
        ...shared,
        customerId: counterpartyId,
        quotationNumber: documentNumber.trim() || null,
        quoteDate: primaryDate || null,
        validUntil: secondaryDate || null,
      };
    }
    if (kind === "sales_order") {
      return {
        ...shared,
        customerId: counterpartyId,
        orderNumber: documentNumber.trim() || null,
        orderDate: primaryDate || null,
        expectedDeliveryDate: secondaryDate || null,
      };
    }
    if (kind === "sales_invoice") {
      return {
        ...shared,
        customerId: counterpartyId,
        invoiceNumber: documentNumber.trim() || null,
        issueDate: primaryDate || null,
        dueDate: secondaryDate || null,
      };
    }
    if (kind === "purchase_order") {
      return {
        ...shared,
        supplierId: counterpartyId,
        poNumber: documentNumber.trim() || null,
        orderDate: primaryDate || null,
        expectedDate: secondaryDate || null,
      };
    }
    return {
      ...shared,
      supplierId: counterpartyId,
      billNumber: documentNumber.trim() || null,
      vendorInvoiceNumber: vendorInvoiceNumber.trim() || null,
      billDate: primaryDate || null,
      dueDate: secondaryDate || null,
    };
  }

  function resolveSubmitUrlAndDestination(): {
    endpoint: string;
    method: "POST" | "PATCH";
    redirectTarget: (payload: Record<string, unknown>) => string;
  } {
    const id = initialData?.id;
    switch (kind) {
      case "sales_quotation":
        return {
          endpoint:
            mode === "edit" && id
              ? `/api/sales/quotations/${id}`
              : "/api/sales/quotations",
          method: mode === "edit" ? "PATCH" : "POST",
          redirectTarget: (p) =>
            `/sales/quotations/${(p.quotation as { id: string }).id}`,
        };
      case "sales_order":
        return {
          endpoint:
            mode === "edit" && id ? `/api/sales/orders/${id}` : "/api/sales/orders",
          method: mode === "edit" ? "PATCH" : "POST",
          redirectTarget: (p) => `/sales/orders/${(p.order as { id: string }).id}`,
        };
      case "sales_invoice":
        return {
          endpoint: "/api/sales/invoices",
          method: "POST",
          redirectTarget: (p) => `/sales/invoices/${(p.invoice as { id: string }).id}`,
        };
      case "purchase_order":
        return {
          endpoint:
            mode === "edit" && id
              ? `/api/purchasing/orders/${id}`
              : "/api/purchasing/orders",
          method: mode === "edit" ? "PATCH" : "POST",
          redirectTarget: (p) =>
            `/purchasing/orders/${(p.purchaseOrder as { id: string }).id}`,
        };
      case "supplier_bill":
        return {
          endpoint: "/api/purchasing/bills",
          method: "POST",
          redirectTarget: (p) => `/purchasing/bills/${(p.bill as { id: string }).id}`,
        };
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setServerError(null);
    const localErrors: Record<string, string> = {};

    if (!counterpartyId) {
      localErrors.counterpartyId = `${counterpartyLabel} is required`;
    }
    if (!branchId) {
      localErrors.branchId = `${warehouseLabel} is required`;
    }
    if (items.length === 0) {
      localErrors._items = "Add at least one line item";
    }
    items.forEach((line, idx) => {
      if (!line.productId) {
        localErrors[`items.${idx}.productId`] = "Select a product";
      }
      if (!(Number(line.quantity) > 0)) {
        localErrors[`items.${idx}.quantity`] = "Quantity must be greater than 0";
      }
    });

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      setServerError(
        Object.values(localErrors)[0] ?? "Please fix the highlighted fields."
      );
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const target = resolveSubmitUrlAndDestination();
      const response = await fetch(target.endpoint, {
        method: target.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload &
        Record<string, unknown>;

      if (!response.ok) {
        const nextErrs: Record<string, string> = {};
        if (payload.issues) {
          for (const [key, messages] of Object.entries(payload.issues)) {
            if (messages?.[0]) nextErrs[key] = messages[0];
          }
        }
        setFieldErrors(nextErrs);
        setServerError(payload.error || "Unable to save document.");
        return;
      }

      setIdempotencyKey(createDocIdempotencyKey(kind));
      router.push(target.redirectTarget(payload));
      router.refresh();
    } catch {
      setServerError("Network error while saving document.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <EntityFormShell
      backHref={backHref}
      backLabel={backLabel}
      eyebrow={eyebrow}
      title={title}
      description={description}
      submitLabel={submitLabel}
      isSubmitting={isSubmitting}
      serverError={serverError}
      onSubmit={handleSubmit}
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Document Details</CardTitle>
          <CardDescription>
            {isInvoiceOrBill
              ? "Posting immediately creates an immutable financial document."
              : "Save as a draft first; commercial prices and taxes lock on approval."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField
            id="doc-counterparty"
            label={counterpartyLabel}
            required
            error={
              fieldErrors.counterpartyId ??
              fieldErrors.customerId ??
              fieldErrors.supplierId
            }
          >
            <Select
              value={counterpartyId}
              items={counterpartyItems}
              onValueChange={(val) => val && setCounterpartyId(val)}
            >
              <SelectTrigger id="doc-counterparty" className="w-full">
                <SelectValue placeholder={`Select ${counterpartyLabel.toLowerCase()}`} />
              </SelectTrigger>
              <SelectContent>
                {counterparties.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.code ? `${c.name} (${c.code})` : c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField
            id="doc-warehouse"
            label={warehouseLabel}
            required
            error={fieldErrors.branchId}
          >
            <Select
              value={branchId}
              items={warehouseItems}
              onValueChange={(val) => val && setBranchId(val)}
            >
              <SelectTrigger id="doc-warehouse" className="w-full">
                <SelectValue placeholder="Select warehouse" />
              </SelectTrigger>
              <SelectContent>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField
            id="doc-number"
            label={docNumberLabel}
            hint="Leave blank to auto-generate"
            error={
              fieldErrors.quotationNumber ??
              fieldErrors.orderNumber ??
              fieldErrors.invoiceNumber ??
              fieldErrors.poNumber ??
              fieldErrors.billNumber
            }
          >
            <Input
              id="doc-number"
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              placeholder="Auto-generated"
            />
          </FormField>

          <FormField id="doc-primary-date" label={primaryDateLabel}>
            <Input
              id="doc-primary-date"
              type="date"
              value={primaryDate}
              onChange={(e) => setPrimaryDate(e.target.value)}
            />
          </FormField>

          <FormField id="doc-secondary-date" label={secondaryDateLabel}>
            <Input
              id="doc-secondary-date"
              type="date"
              value={secondaryDate}
              onChange={(e) => setSecondaryDate(e.target.value)}
            />
          </FormField>

          {kind === "supplier_bill" ? (
            <FormField
              id="doc-vendor-inv"
              label="Vendor Invoice #"
              hint="Supplier's reference number"
            >
              <Input
                id="doc-vendor-inv"
                value={vendorInvoiceNumber}
                onChange={(e) => setVendorInvoiceNumber(e.target.value)}
                placeholder="e.g. VND-8821"
              />
            </FormField>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Line Items</CardTitle>
            <CardDescription>
              Historical unit {isPurchasing ? "costs" : "prices"}, discounts, and tax
              rates are snapshotted per line.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addLine}
            disabled={products.length === 0}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Add line
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {products.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Create at least one active product before creating documents.
            </p>
          ) : (
            <div className="space-y-3">
              {items.map((line, index) => {
                const prod = productMap.get(line.productId);
                const stockOnHand =
                  !isPurchasing && prod?.trackInventory && branchId
                    ? (prod.balancesByWarehouse?.[branchId] ?? 0)
                    : null;
                const lineTotal = totals.lineTotals[index] ?? 0;

                return (
                  <div
                    key={index}
                    className="bg-muted/20 space-y-3 rounded-xl border p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="text-muted-foreground text-xs font-medium">
                        Line #{index + 1}
                        {stockOnHand !== null ? (
                          <span
                            className={
                              stockOnHand <= 0 && !allowNegativeStock
                                ? "text-destructive ml-2"
                                : "ml-2"
                            }
                          >
                            · On hand:{" "}
                            {formatQuantity(stockOnHand, prod?.unitCode ?? null)}
                          </span>
                        ) : null}
                      </span>

                      <div className="flex items-center gap-3">
                        <span className="text-sm font-semibold tabular-nums">
                          {formatCurrency(lineTotal, {
                            currency: companyCurrency,
                            decimals: 2,
                          })}
                        </span>
                        {items.length > 1 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove line ${index + 1}`}
                            onClick={() => removeLine(index)}
                          >
                            <Trash2 className="text-destructive size-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-6">
                      <div className="md:col-span-2">
                        <FormField
                          id={`line-prod-${index}`}
                          label="Product"
                          required
                          error={fieldErrors[`items.${index}.productId`]}
                        >
                          <Select
                            value={line.productId}
                            items={productItems}
                            onValueChange={(val) =>
                              val && handleProductChange(index, val)
                            }
                          >
                            <SelectTrigger id={`line-prod-${index}`} className="w-full">
                              <SelectValue placeholder="Select product" />
                            </SelectTrigger>
                            <SelectContent>
                              {products.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.sku} — {p.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>

                      <FormField
                        id={`line-qty-${index}`}
                        label={`Qty${prod?.unitCode ? ` (${prod.unitCode})` : ""}`}
                        required
                        error={fieldErrors[`items.${index}.quantity`]}
                      >
                        <Input
                          id={`line-qty-${index}`}
                          type="number"
                          min="0.0001"
                          step="0.0001"
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(index, { quantity: e.target.value })
                          }
                        />
                      </FormField>

                      <FormField
                        id={`line-price-${index}`}
                        label={isPurchasing ? "Unit Cost" : "Unit Price"}
                        required
                        error={
                          fieldErrors[`items.${index}.unitPrice`] ??
                          fieldErrors[`items.${index}.unitCost`]
                        }
                      >
                        <Input
                          id={`line-price-${index}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.unitPrice}
                          onChange={(e) =>
                            updateLine(index, { unitPrice: e.target.value })
                          }
                        />
                      </FormField>

                      <FormField
                        id={`line-disc-${index}`}
                        label="Discount"
                        error={fieldErrors[`items.${index}.discountValue`]}
                      >
                        <div className="flex gap-1">
                          <Select
                            value={line.discountType}
                            items={DISCOUNT_TYPE_LABELS}
                            onValueChange={(val) =>
                              val &&
                              updateLine(index, {
                                discountType: val as "PERCENTAGE" | "FIXED",
                              })
                            }
                          >
                            <SelectTrigger className="w-20 shrink-0">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="PERCENTAGE">%</SelectItem>
                              <SelectItem value="FIXED">Fixed</SelectItem>
                            </SelectContent>
                          </Select>
                          <Input
                            id={`line-disc-${index}`}
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.discountValue}
                            onChange={(e) =>
                              updateLine(index, { discountValue: e.target.value })
                            }
                          />
                        </div>
                      </FormField>

                      <FormField
                        id={`line-tax-${index}`}
                        label="Tax %"
                        error={fieldErrors[`items.${index}.taxRate`]}
                      >
                        <Input
                          id={`line-tax-${index}`}
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={line.taxRate}
                          onChange={(e) => updateLine(index, { taxRate: e.target.value })}
                        />
                      </FormField>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid gap-6 border-t pt-4 lg:grid-cols-2">
            <div className="space-y-3">
              <FormField id="doc-notes" label="Notes">
                <Textarea
                  id="doc-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery instructions or customer/vendor memo..."
                />
              </FormField>
              {kind !== "supplier_bill" ? (
                <FormField id="doc-terms" label="Terms & Conditions">
                  <Textarea
                    id="doc-terms"
                    rows={2}
                    value={terms}
                    onChange={(e) => setTerms(e.target.value)}
                    placeholder="Payment terms, warranty, or validity notes..."
                  />
                </FormField>
              ) : null}
            </div>

            <div className="bg-muted/30 space-y-3 rounded-xl border p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Document Discount</span>
                <div className="flex items-center gap-1.5">
                  <Select
                    value={discountType}
                    items={DISCOUNT_TYPE_LABELS}
                    onValueChange={(val) =>
                      val && setDiscountType(val as "PERCENTAGE" | "FIXED")
                    }
                  >
                    <SelectTrigger className="h-8 w-20">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PERCENTAGE">%</SelectItem>
                      <SelectItem value="FIXED">Fixed</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    aria-label="Document discount value"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="h-8 w-24 text-right tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5 border-t pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal (Gross)</span>
                  <span className="tabular-nums">
                    {formatCurrency(totals.subtotal, {
                      currency: companyCurrency,
                      decimals: 2,
                    })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Discounts</span>
                  <span className="text-amber-700 tabular-nums dark:text-amber-300">
                    -
                    {formatCurrency(totals.discountTotal, {
                      currency: companyCurrency,
                      decimals: 2,
                    })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax Total</span>
                  <span className="tabular-nums">
                    {formatCurrency(totals.taxTotal, {
                      currency: companyCurrency,
                      decimals: 2,
                    })}
                  </span>
                </div>
                <div className="flex justify-between border-t pt-2 text-base font-semibold">
                  <span>Grand Total</span>
                  <span className="tabular-nums">
                    {formatCurrency(totals.grandTotal, {
                      currency: companyCurrency,
                      decimals: 2,
                    })}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </EntityFormShell>
  );
}

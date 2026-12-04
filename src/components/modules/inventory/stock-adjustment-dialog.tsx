"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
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
import {
  applyServerFormErrors,
  parseOptionalNumberInput,
  parseRequiredNumberInput,
  type ApiErrorPayload,
} from "@/lib/form-errors";
import type { InventoryMetadataDTO } from "@/services/inventory.service";
import {
  stockAdjustmentInputSchema,
  type StockAdjustmentInput,
  type StockAdjustmentTypeValue,
} from "@/validation/inventory.schema";

const ADJUSTMENT_TYPE_LABELS: Record<StockAdjustmentTypeValue, string> = {
  OPENING_STOCK: "Opening Stock (Initial Balance)",
  INCREASE: "Stock Increase (+)",
  DECREASE: "Stock Decrease (-)",
};

const PRESET_REASONS: Record<StockAdjustmentTypeValue, readonly string[]> = {
  OPENING_STOCK: [
    "Initial warehouse opening stock count",
    "Go-live physical stocktake balance",
  ],
  INCREASE: [
    "Cycle count positive variance",
    "Supplier replenishment / found stock",
    "Customer return restocked",
  ],
  DECREASE: [
    "Cycle count shrinkage reconciliation",
    "Damaged or expired goods write-off",
    "Internal consumption / quality sample",
  ],
};

function createClientIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `adj-${crypto.randomUUID()}`;
  }
  return `adj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface StockAdjustmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyCurrency: string;
  metadata: InventoryMetadataDTO;
  initialValues?: {
    adjustmentType?: StockAdjustmentTypeValue;
    warehouseId?: string;
    productId?: string;
    reason?: string;
  };
}

function StockAdjustmentFormBody({
  onOpenChange,
  companyCurrency,
  metadata,
  initialValues,
  titleType,
  onTypeChange,
}: Omit<StockAdjustmentDialogProps, "open"> & {
  titleType: StockAdjustmentTypeValue;
  onTypeChange: (nextType: StockAdjustmentTypeValue) => void;
}) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(
    createClientIdempotencyKey
  );

  const defaultWarehouseId =
    initialValues?.warehouseId ?? metadata.warehouses[0]?.id ?? "";
  const chosenProduct =
    metadata.products.find(
      (p) => p.id === (initialValues?.productId ?? metadata.products[0]?.id)
    ) ?? metadata.products[0];

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<StockAdjustmentInput>({
    resolver: zodResolver(stockAdjustmentInputSchema),
    defaultValues: {
      adjustmentType: titleType,
      warehouseId: defaultWarehouseId,
      productId: chosenProduct?.id ?? "",
      quantity: 1,
      unitCost: titleType === "DECREASE" ? null : (chosenProduct?.purchasePrice ?? 0),
      referenceNumber: "",
      reason:
        initialValues?.reason ??
        (titleType === "OPENING_STOCK" ? "Initial warehouse opening stock count" : ""),
      notes: "",
    },
  });

  const [watchedType, watchedWarehouseId, watchedProductId, watchedQty] = useWatch({
    control,
    name: ["adjustmentType", "warehouseId", "productId", "quantity"],
  });

  const selectedProduct = metadata.products.find((p) => p.id === watchedProductId);
  const selectedWarehouse = metadata.warehouses.find((w) => w.id === watchedWarehouseId);
  const currentOnHand =
    selectedProduct && watchedWarehouseId
      ? (selectedProduct.balancesByWarehouse[watchedWarehouseId] ?? 0)
      : 0;
  const hasExistingMovementsInWarehouse =
    Boolean(selectedProduct && watchedWarehouseId) &&
    selectedProduct!.openingStockWarehouses.includes(watchedWarehouseId!);

  const numericQty = Number(watchedQty ?? 0);
  const projectedBalance =
    watchedType === "DECREASE"
      ? currentOnHand - (Number.isFinite(numericQty) ? numericQty : 0)
      : currentOnHand + (Number.isFinite(numericQty) ? numericQty : 0);

  const warehouseItems = React.useMemo(
    () =>
      Object.fromEntries(metadata.warehouses.map((w) => [w.id, `${w.name} (${w.code})`])),
    [metadata.warehouses]
  );

  const productItems = React.useMemo(
    () =>
      Object.fromEntries(metadata.products.map((p) => [p.id, `${p.sku} — ${p.name}`])),
    [metadata.products]
  );

  async function onSubmit(values: StockAdjustmentInput) {
    setServerError(null);
    try {
      const response = await fetch("/api/inventory/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          idempotencyKey,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload;

      if (!response.ok) {
        setServerError(
          applyServerFormErrors(payload, setError, "Unable to record stock adjustment.")
        );
        return;
      }

      setIdempotencyKey(createClientIdempotencyKey());
      onOpenChange(false);
      router.refresh();
    } catch {
      setServerError("Network error while recording stock adjustment.");
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError ? (
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-xs"
        >
          {serverError}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          id="adj-type"
          label="Adjustment type"
          required
          error={errors.adjustmentType?.message}
        >
          <Controller
            name="adjustmentType"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value}
                items={ADJUSTMENT_TYPE_LABELS}
                onValueChange={(val) => {
                  if (!val) return;
                  const nextType = val as StockAdjustmentTypeValue;
                  field.onChange(nextType);
                  onTypeChange(nextType);
                  if (nextType === "DECREASE") {
                    setValue("unitCost", null);
                  } else if (selectedProduct) {
                    setValue("unitCost", selectedProduct.purchasePrice);
                  }
                }}
              >
                <SelectTrigger id="adj-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ADJUSTMENT_TYPE_LABELS).map(([val, label]) => (
                    <SelectItem key={val} value={val}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>

        <FormField
          id="adj-warehouse"
          label="Warehouse / Branch"
          required
          error={errors.warehouseId?.message}
        >
          <Controller
            name="warehouseId"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value}
                items={warehouseItems}
                onValueChange={(val) => val && field.onChange(val)}
              >
                <SelectTrigger id="adj-warehouse" className="w-full">
                  <SelectValue placeholder="Select warehouse" />
                </SelectTrigger>
                <SelectContent>
                  {metadata.warehouses.map((wh) => (
                    <SelectItem key={wh.id} value={wh.id}>
                      {wh.name} ({wh.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      </div>

      <FormField
        id="adj-product"
        label="Tracked Product"
        required
        error={errors.productId?.message}
      >
        <Controller
          name="productId"
          control={control}
          render={({ field }) => (
            <Select
              value={field.value}
              items={productItems}
              onValueChange={(val) => {
                if (!val) return;
                field.onChange(val);
                const nextProd = metadata.products.find((p) => p.id === val);
                if (nextProd && watchedType !== "DECREASE") {
                  setValue("unitCost", nextProd.purchasePrice);
                }
              }}
            >
              <SelectTrigger id="adj-product" className="w-full">
                <SelectValue placeholder="Select product SKU" />
              </SelectTrigger>
              <SelectContent>
                {metadata.products.map((prod) => (
                  <SelectItem key={prod.id} value={prod.id}>
                    {prod.sku} — {prod.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </FormField>

      {selectedProduct && selectedWarehouse ? (
        <div className="bg-muted/35 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
          <span>
            Current in{" "}
            <span className="font-medium">
              {selectedWarehouse.name} ({selectedWarehouse.code})
            </span>
            :{" "}
            <strong className="tabular-nums">
              {formatQuantity(currentOnHand, selectedProduct.unitCode)}
            </strong>
          </span>
          <span className="text-muted-foreground tabular-nums">
            Projected:{" "}
            <strong
              className={
                projectedBalance < 0 && !metadata.allowNegativeStock
                  ? "text-destructive"
                  : "text-foreground"
              }
            >
              {formatQuantity(
                Number.isFinite(projectedBalance) ? projectedBalance : currentOnHand,
                selectedProduct.unitCode
              )}
            </strong>
          </span>
        </div>
      ) : null}

      {watchedType === "OPENING_STOCK" && hasExistingMovementsInWarehouse ? (
        <div
          role="status"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
        >
          This product already has stock movement history in{" "}
          <strong>{selectedWarehouse?.name}</strong>. Use{" "}
          <strong>Stock Increase (+)</strong> or <strong>Stock Decrease (-)</strong>{" "}
          instead of Opening Stock.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <FormField
          id="adj-quantity"
          label={`Quantity${selectedProduct?.unitCode ? ` (${selectedProduct.unitCode})` : ""}`}
          required
          error={errors.quantity?.message}
        >
          <Input
            id="adj-quantity"
            type="number"
            min="0.0001"
            step="0.0001"
            aria-invalid={Boolean(errors.quantity)}
            {...register("quantity", { setValueAs: parseRequiredNumberInput })}
          />
        </FormField>

        {watchedType !== "DECREASE" ? (
          <FormField
            id="adj-unit-cost"
            label={`Unit Cost (${companyCurrency})`}
            hint={
              selectedProduct
                ? `Default: ${formatCurrency(selectedProduct.purchasePrice, {
                    currency: companyCurrency,
                    decimals: 2,
                  })}`
                : undefined
            }
            error={errors.unitCost?.message}
          >
            <Input
              id="adj-unit-cost"
              type="number"
              min="0"
              step="0.0001"
              aria-invalid={Boolean(errors.unitCost)}
              {...register("unitCost", { setValueAs: parseOptionalNumberInput })}
            />
          </FormField>
        ) : (
          <div className="bg-muted/25 flex flex-col justify-center rounded-lg border px-3 py-2 text-xs">
            <span className="text-muted-foreground">Cost Basis</span>
            <span className="font-medium">Warehouse Weighted Avg</span>
          </div>
        )}

        <FormField
          id="adj-reference"
          label="Reference #"
          hint="Auto-generated if blank"
          error={errors.referenceNumber?.message}
        >
          <Input
            id="adj-reference"
            placeholder="e.g. ADJ-2026-01"
            {...register("referenceNumber")}
          />
        </FormField>
      </div>

      <FormField
        id="adj-reason"
        label="Adjustment Reason"
        required
        error={errors.reason?.message}
      >
        <Input
          id="adj-reason"
          placeholder="Explain why stock is being changed..."
          aria-invalid={Boolean(errors.reason)}
          {...register("reason")}
        />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {PRESET_REASONS[watchedType ?? "INCREASE"].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setValue("reason", preset, { shouldValidate: true })}
              className="bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground rounded-md px-2 py-0.5 text-[11px] transition-colors"
            >
              {preset}
            </button>
          ))}
        </div>
      </FormField>

      <FormField id="adj-notes" label="Audit Notes" error={errors.notes?.message}>
        <Textarea
          id="adj-notes"
          rows={2}
          placeholder="Optional physical count sheet ID or inspection note..."
          {...register("notes")}
        />
      </FormField>

      <div className="flex justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={
            isSubmitting ||
            metadata.warehouses.length === 0 ||
            metadata.products.length === 0
          }
        >
          {isSubmitting ? (
            <>
              <Loader2 className="animate-spin" aria-hidden="true" />
              Recording...
            </>
          ) : watchedType === "OPENING_STOCK" ? (
            "Save Opening Stock"
          ) : (
            "Record Adjustment"
          )}
        </Button>
      </div>
    </form>
  );
}

export function StockAdjustmentDialog({
  open,
  onOpenChange,
  companyCurrency,
  metadata,
  initialValues,
}: StockAdjustmentDialogProps) {
  const initialType = initialValues?.adjustmentType ?? "INCREASE";
  const [activeType, setActiveType] =
    React.useState<StockAdjustmentTypeValue>(initialType);
  const [sessionCount, setSessionCount] = React.useState(0);

  const displayedType = open ? activeType : initialType;

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setActiveType(initialValues?.adjustmentType ?? "INCREASE");
    } else {
      setSessionCount((c) => c + 1);
    }
    onOpenChange(nextOpen);
  }

  const formKey = `${sessionCount}-${initialType}-${initialValues?.warehouseId ?? ""}-${initialValues?.productId ?? ""}`;

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={
        displayedType === "OPENING_STOCK"
          ? "Record Opening Stock"
          : "Record Stock Adjustment"
      }
      description="All balance updates create an immutable stock movement record with user, timestamp, and reason."
      contentClassName="sm:max-w-xl"
    >
      {open ? (
        <StockAdjustmentFormBody
          key={formKey}
          onOpenChange={handleOpenChange}
          companyCurrency={companyCurrency}
          metadata={metadata}
          initialValues={initialValues}
          titleType={initialType}
          onTypeChange={setActiveType}
        />
      ) : null}
    </FormDialog>
  );
}

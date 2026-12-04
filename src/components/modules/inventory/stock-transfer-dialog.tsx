"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Loader2, Plus, Trash2 } from "lucide-react";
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
import { formatQuantity } from "@/lib/format";
import {
  applyServerFormErrors,
  parseRequiredNumberInput,
  type ApiErrorPayload,
} from "@/lib/form-errors";
import type { InventoryMetadataDTO } from "@/services/inventory.service";
import {
  stockTransferInputSchema,
  type StockTransferInput,
} from "@/validation/inventory.schema";

function createTransferIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `trf-${crypto.randomUUID()}`;
  }
  return `trf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface StockTransferDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  metadata: InventoryMetadataDTO;
  initialSourceWarehouseId?: string;
  initialProductId?: string;
}

function StockTransferFormBody({
  onOpenChange,
  metadata,
  initialSourceWarehouseId,
  initialProductId,
}: Omit<StockTransferDialogProps, "open">) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(
    createTransferIdempotencyKey
  );

  const defaultSource = initialSourceWarehouseId ?? metadata.warehouses[0]?.id ?? "";
  const defaultDest = metadata.warehouses.find((w) => w.id !== defaultSource)?.id ?? "";
  const defaultProduct = initialProductId ?? metadata.products[0]?.id ?? "";

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<StockTransferInput>({
    resolver: zodResolver(stockTransferInputSchema),
    defaultValues: {
      sourceWarehouseId: defaultSource,
      destinationWarehouseId: defaultDest,
      referenceNumber: "",
      reason: "",
      notes: "",
      items: [{ productId: defaultProduct, quantity: 1 }],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "items",
  });

  const watchedSourceId = useWatch({ control, name: "sourceWarehouseId" });

  const warehouseItems = React.useMemo(
    () =>
      Object.fromEntries(metadata.warehouses.map((w) => [w.id, `${w.name} (${w.code})`])),
    [metadata.warehouses]
  );

  const productItems = React.useMemo(
    () =>
      Object.fromEntries(
        metadata.products.map((p) => {
          const avail = watchedSourceId
            ? (p.balancesByWarehouse[watchedSourceId] ?? 0)
            : 0;
          return [
            p.id,
            `${p.sku} — ${p.name} (${formatQuantity(avail, p.unitCode)} avail)`,
          ];
        })
      ),
    [metadata.products, watchedSourceId]
  );

  async function onSubmit(values: StockTransferInput) {
    setServerError(null);
    try {
      const response = await fetch("/api/inventory/transfers", {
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
          applyServerFormErrors(payload, setError, "Unable to execute stock transfer.")
        );
        return;
      }

      setIdempotencyKey(createTransferIdempotencyKey());
      onOpenChange(false);
      router.refresh();
    } catch {
      setServerError("Network error while completing stock transfer.");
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

      {metadata.warehouses.length < 2 ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          At least two active warehouse branches you have permission to access are
          required to perform an inter-warehouse stock transfer.
        </div>
      ) : null}

      <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <FormField
          id="trf-source"
          label="Source Warehouse"
          required
          error={errors.sourceWarehouseId?.message}
        >
          <Controller
            name="sourceWarehouseId"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value}
                items={warehouseItems}
                onValueChange={(val) => val && field.onChange(val)}
              >
                <SelectTrigger id="trf-source" className="w-full">
                  <SelectValue placeholder="Source warehouse" />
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

        <div className="text-muted-foreground hidden pb-2 sm:flex">
          <ArrowRight className="size-4" aria-hidden="true" />
        </div>

        <FormField
          id="trf-destination"
          label="Destination Warehouse"
          required
          error={errors.destinationWarehouseId?.message}
        >
          <Controller
            name="destinationWarehouseId"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value}
                items={warehouseItems}
                onValueChange={(val) => val && field.onChange(val)}
              >
                <SelectTrigger id="trf-destination" className="w-full">
                  <SelectValue placeholder="Destination warehouse" />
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

      <div className="space-y-2.5 rounded-lg border p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium">Transfer Line Items</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              append({
                productId: metadata.products[0]?.id ?? "",
                quantity: 1,
              })
            }
            disabled={fields.length >= 50 || metadata.products.length === 0}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Add item
          </Button>
        </div>

        {fields.map((fieldItem, index) => {
          const lineError = errors.items?.[index];
          return (
            <div
              key={fieldItem.id}
              className="grid items-start gap-2 sm:grid-cols-[1fr_140px_auto]"
            >
              <FormField
                id={`trf-item-product-${index}`}
                label={`Product #${index + 1}`}
                error={lineError?.productId?.message}
              >
                <Controller
                  name={`items.${index}.productId`}
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      items={productItems}
                      onValueChange={(val) => val && field.onChange(val)}
                    >
                      <SelectTrigger id={`trf-item-product-${index}`} className="w-full">
                        <SelectValue placeholder="Select product" />
                      </SelectTrigger>
                      <SelectContent>
                        {metadata.products.map((prod) => (
                          <SelectItem key={prod.id} value={prod.id}>
                            {prod.sku} — {prod.name} (
                            {formatQuantity(
                              watchedSourceId
                                ? (prod.balancesByWarehouse[watchedSourceId] ?? 0)
                                : 0,
                              prod.unitCode
                            )}{" "}
                            avail)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </FormField>

              <FormField
                id={`trf-item-qty-${index}`}
                label="Quantity"
                error={lineError?.quantity?.message}
              >
                <Input
                  id={`trf-item-qty-${index}`}
                  type="number"
                  min="0.0001"
                  step="0.0001"
                  {...register(`items.${index}.quantity`, {
                    setValueAs: parseRequiredNumberInput,
                  })}
                />
              </FormField>

              <div className="pt-6">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove line ${index + 1}`}
                  disabled={fields.length <= 1}
                  onClick={() => remove(index)}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          id="trf-reason"
          label="Transfer Reason"
          required
          error={errors.reason?.message}
        >
          <Input
            id="trf-reason"
            placeholder="e.g. Regional replenishment for East Fulfillment"
            {...register("reason")}
          />
        </FormField>

        <FormField
          id="trf-reference"
          label="Reference #"
          hint="Auto-generated if blank"
          error={errors.referenceNumber?.message}
        >
          <Input
            id="trf-reference"
            placeholder="e.g. TRF-2026-01"
            {...register("referenceNumber")}
          />
        </FormField>
      </div>

      <FormField id="trf-notes" label="Notes" error={errors.notes?.message}>
        <Textarea
          id="trf-notes"
          rows={2}
          placeholder="Optional carrier manifest or dispatch note..."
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
            metadata.warehouses.length < 2 ||
            metadata.products.length === 0
          }
        >
          {isSubmitting ? (
            <>
              <Loader2 className="animate-spin" aria-hidden="true" />
              Transferring...
            </>
          ) : (
            "Complete Transfer"
          )}
        </Button>
      </div>
    </form>
  );
}

export function StockTransferDialog({
  open,
  onOpenChange,
  metadata,
  initialSourceWarehouseId,
  initialProductId,
}: StockTransferDialogProps) {
  const [sessionCount, setSessionCount] = React.useState(0);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setSessionCount((c) => c + 1);
    }
    onOpenChange(nextOpen);
  }

  const formKey = `${sessionCount}-${initialSourceWarehouseId ?? ""}-${initialProductId ?? ""}`;

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Transfer Stock Between Warehouses"
      description="Atomically deducts from source warehouse and adds to destination warehouse with paired movement logs."
      contentClassName="sm:max-w-2xl"
    >
      {open ? (
        <StockTransferFormBody
          key={formKey}
          onOpenChange={handleOpenChange}
          metadata={metadata}
          initialSourceWarehouseId={initialSourceWarehouseId}
          initialProductId={initialProductId}
        />
      ) : null}
    </FormDialog>
  );
}

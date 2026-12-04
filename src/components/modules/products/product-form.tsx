"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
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
import { formatCurrency } from "@/lib/format";
import {
  applyServerFormErrors,
  parseOptionalNumberInput,
  parseRequiredNumberInput,
  type ApiErrorPayload,
} from "@/lib/form-errors";
import type { ProductDetailDTO, ProductMetadataDTO } from "@/services/product.service";
import {
  productMutationSchema,
  type ProductMutationInput,
} from "@/validation/product.schema";

const RECORD_STATUSES = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
} as const;

export interface ProductFormProps {
  mode: "create" | "edit";
  companyName: string;
  companyCurrency: string;
  metadata: ProductMetadataDTO;
  initialProduct?: ProductDetailDTO;
}

export function ProductForm({
  mode,
  companyName,
  companyCurrency,
  metadata,
  initialProduct,
}: ProductFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [createCategoryInline, setCreateCategoryInline] = React.useState(false);
  const [createUnitInline, setCreateUnitInline] = React.useState(
    metadata.units.length === 0
  );

  const categoryItems = React.useMemo(
    () => ({
      __none__: "Uncategorized",
      ...Object.fromEntries(metadata.categories.map((cat) => [cat.id, cat.name])),
    }),
    [metadata.categories]
  );

  const unitItems = React.useMemo(
    () =>
      Object.fromEntries(
        metadata.units.map((unit) => [unit.id, `${unit.code} — ${unit.name}`])
      ),
    [metadata.units]
  );

  const supplierItems = React.useMemo(
    () => ({
      __none__: "No preferred supplier",
      ...Object.fromEntries(
        metadata.suppliers.map((sup) => [
          sup.id,
          sup.code ? `${sup.name} (${sup.code})` : sup.name,
        ])
      ),
    }),
    [metadata.suppliers]
  );

  const defaultUnitId = initialProduct?.unitId ?? metadata.units[0]?.id ?? "";

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProductMutationInput>({
    resolver: zodResolver(productMutationSchema),
    defaultValues: initialProduct
      ? {
          sku: initialProduct.sku,
          barcode: initialProduct.barcode ?? "",
          name: initialProduct.name,
          description: initialProduct.description ?? "",
          categoryId: initialProduct.categoryId ?? "",
          newCategoryName: "",
          unitId: defaultUnitId,
          newUnitCode: "",
          newUnitName: "",
          preferredSupplierId: initialProduct.preferredSupplierId ?? "",
          purchasePrice: initialProduct.purchasePrice,
          sellingPrice: initialProduct.sellingPrice,
          taxRate: initialProduct.taxRate,
          trackInventory: initialProduct.trackInventory,
          allowBackorder: initialProduct.allowBackorder,
          reorderPoint: initialProduct.reorderPoint,
          reorderQuantity: initialProduct.reorderQuantity,
          minStockLevel: initialProduct.minStockLevel,
          maxStockLevel: initialProduct.maxStockLevel ?? null,
          status: initialProduct.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
        }
      : {
          sku: "",
          barcode: "",
          name: "",
          description: "",
          categoryId: "",
          newCategoryName: "",
          unitId: defaultUnitId,
          newUnitCode: "",
          newUnitName: "",
          preferredSupplierId: "",
          purchasePrice: 0,
          sellingPrice: 0,
          taxRate: 0,
          trackInventory: true,
          allowBackorder: false,
          reorderPoint: 10,
          reorderQuantity: 25,
          minStockLevel: 5,
          maxStockLevel: null,
          status: "ACTIVE",
        },
  });

  const [watchedTrackInventory, watchedPurchasePrice, watchedSellingPrice] = useWatch({
    control,
    name: ["trackInventory", "purchasePrice", "sellingPrice"],
  });
  const trackInventory = watchedTrackInventory ?? true;
  const purchasePrice = Number(watchedPurchasePrice ?? 0);
  const sellingPrice = Number(watchedSellingPrice ?? 0);
  const validMargin =
    Number.isFinite(purchasePrice) && Number.isFinite(sellingPrice) && sellingPrice > 0;
  const marginAmount = sellingPrice - purchasePrice;
  const marginPct = validMargin ? (marginAmount / sellingPrice) * 100 : 0;

  async function onSubmit(values: ProductMutationInput) {
    setServerError(null);
    const payloadToSend: ProductMutationInput = {
      ...values,
      categoryId: createCategoryInline ? "" : values.categoryId,
      newCategoryName: createCategoryInline ? values.newCategoryName : "",
      unitId: createUnitInline ? "" : values.unitId,
      newUnitCode: createUnitInline ? values.newUnitCode : "",
      newUnitName: createUnitInline ? values.newUnitName : "",
    };

    const endpoint =
      mode === "edit" && initialProduct
        ? `/api/products/${initialProduct.id}`
        : "/api/products";
    const method = mode === "edit" ? "PATCH" : "POST";

    try {
      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadToSend),
      });
      const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload & {
        product?: { id: string };
      };

      if (!response.ok || !payload.product) {
        setServerError(
          applyServerFormErrors(
            payload,
            setError,
            `Unable to ${mode === "edit" ? "update" : "create"} product.`
          )
        );
        return;
      }

      router.push(`/products/${payload.product.id}`);
      router.refresh();
    } catch {
      setServerError("Network error while saving product.");
    }
  }

  return (
    <EntityFormShell
      backHref={
        mode === "edit" && initialProduct ? `/products/${initialProduct.id}` : "/products"
      }
      backLabel={mode === "edit" ? "Back to product details" : "Back to products"}
      eyebrow={`${companyName} · Products`}
      title={mode === "edit" ? `Edit ${initialProduct?.name}` : "New Product"}
      description={
        mode === "edit"
          ? "Update SKU details, category, unit, pricing, tax rate, and stock tracking settings."
          : "Add a product SKU to the company catalog with pricing, tax, and inventory tracking rules."
      }
      submitLabel={mode === "edit" ? "Save product changes" : "Create product"}
      isSubmitting={isSubmitting}
      serverError={serverError}
      onSubmit={handleSubmit(onSubmit)}
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Product Identity &amp; Classification
          </CardTitle>
          <CardDescription>SKUs must be unique within {companyName}.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="product-name"
            label="Product name"
            required
            error={errors.name?.message}
          >
            <Input
              id="product-name"
              placeholder="e.g. Industrial Nitrile Safety Gloves"
              aria-invalid={Boolean(errors.name)}
              {...register("name")}
            />
          </FormField>

          <FormField
            id="product-sku"
            label="SKU"
            required
            hint="Unique per company (letters, numbers, -, _, ., /)"
            error={errors.sku?.message}
          >
            <Input
              id="product-sku"
              placeholder="NS-GLV-50L"
              aria-invalid={Boolean(errors.sku)}
              {...register("sku")}
            />
          </FormField>

          <FormField
            id="product-barcode"
            label="Barcode / GTIN"
            error={errors.barcode?.message}
          >
            <Input
              id="product-barcode"
              placeholder="8901001001011"
              {...register("barcode")}
            />
          </FormField>

          <FormField id="product-status" label="Catalog status" required>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value ?? "ACTIVE"}
                  items={RECORD_STATUSES}
                  onValueChange={(val) => val && field.onChange(val)}
                >
                  <SelectTrigger id="product-status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(RECORD_STATUSES).map(([val, label]) => (
                      <SelectItem key={val} value={val}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-foreground text-xs font-medium">Category</span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  const next = !createCategoryInline;
                  setCreateCategoryInline(next);
                  if (next) {
                    setValue("categoryId", "");
                  } else {
                    setValue("newCategoryName", "");
                  }
                }}
              >
                <Plus className="size-3" aria-hidden="true" />
                {createCategoryInline ? "Select existing" : "New category"}
              </Button>
            </div>
            {createCategoryInline ? (
              <FormField
                id="product-new-category"
                label="New category name"
                error={errors.newCategoryName?.message}
              >
                <Input
                  id="product-new-category"
                  placeholder="e.g. Packaging"
                  {...register("newCategoryName")}
                />
              </FormField>
            ) : (
              <Controller
                name="categoryId"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value || "__none__"}
                    items={categoryItems}
                    onValueChange={(val) => field.onChange(val === "__none__" ? "" : val)}
                  >
                    <SelectTrigger aria-label="Product category" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(categoryItems).map(([val, label]) => (
                        <SelectItem key={val} value={val}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-foreground text-xs font-medium">
                Unit of measure <span className="text-destructive">*</span>
              </span>
              {metadata.units.length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    const next = !createUnitInline;
                    setCreateUnitInline(next);
                    if (next) {
                      setValue("unitId", "");
                    } else {
                      setValue("newUnitCode", "");
                      setValue("newUnitName", "");
                      setValue("unitId", defaultUnitId);
                    }
                  }}
                >
                  <Plus className="size-3" aria-hidden="true" />
                  {createUnitInline ? "Select existing" : "New unit"}
                </Button>
              ) : null}
            </div>
            {createUnitInline ? (
              <div className="grid grid-cols-2 gap-2">
                <FormField
                  id="product-new-unit-code"
                  label="Unit code"
                  required
                  error={errors.newUnitCode?.message}
                >
                  <Input
                    id="product-new-unit-code"
                    placeholder="CASE"
                    {...register("newUnitCode")}
                  />
                </FormField>
                <FormField
                  id="product-new-unit-name"
                  label="Unit name"
                  required
                  error={errors.newUnitName?.message}
                >
                  <Input
                    id="product-new-unit-name"
                    placeholder="Case"
                    {...register("newUnitName")}
                  />
                </FormField>
              </div>
            ) : (
              <FormField
                id="product-unit"
                label="Select unit"
                error={errors.unitId?.message}
              >
                <Controller
                  name="unitId"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value || defaultUnitId}
                      items={unitItems}
                      onValueChange={(val) => val && field.onChange(val)}
                    >
                      <SelectTrigger id="product-unit" className="w-full">
                        <SelectValue placeholder="Choose unit" />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(unitItems).map(([val, label]) => (
                          <SelectItem key={val} value={val}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </FormField>
            )}
          </div>

          <FormField
            id="product-preferred-supplier"
            label="Preferred supplier"
            className="sm:col-span-2"
          >
            <Controller
              name="preferredSupplierId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value || "__none__"}
                  items={supplierItems}
                  onValueChange={(val) => field.onChange(val === "__none__" ? "" : val)}
                >
                  <SelectTrigger id="product-preferred-supplier" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(supplierItems).map(([val, label]) => (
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
            id="product-description"
            label="Description"
            className="sm:col-span-2"
            error={errors.description?.message}
          >
            <Textarea
              id="product-description"
              rows={3}
              placeholder="Technical specifications, packaging pack size, or internal catalog notes..."
              {...register("description")}
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pricing &amp; Tax</CardTitle>
          <CardDescription>
            Purchase cost, selling price ({companyCurrency}), and default tax rate.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              id="product-purchase-price"
              label={`Purchase price (${companyCurrency})`}
              required
              error={errors.purchasePrice?.message}
            >
              <Input
                id="product-purchase-price"
                type="number"
                min={0}
                step="0.01"
                aria-invalid={Boolean(errors.purchasePrice)}
                {...register("purchasePrice", {
                  setValueAs: parseRequiredNumberInput,
                })}
              />
            </FormField>

            <FormField
              id="product-selling-price"
              label={`Selling price (${companyCurrency})`}
              required
              error={errors.sellingPrice?.message}
            >
              <Input
                id="product-selling-price"
                type="number"
                min={0}
                step="0.01"
                aria-invalid={Boolean(errors.sellingPrice)}
                {...register("sellingPrice", {
                  setValueAs: parseRequiredNumberInput,
                })}
              />
            </FormField>

            <FormField
              id="product-tax-rate"
              label="Tax rate (%)"
              required
              error={errors.taxRate?.message}
            >
              <Input
                id="product-tax-rate"
                type="number"
                min={0}
                max={100}
                step="0.01"
                aria-invalid={Boolean(errors.taxRate)}
                {...register("taxRate", { setValueAs: parseRequiredNumberInput })}
              />
            </FormField>
          </div>

          <div className="bg-muted/30 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs">
            <span className="text-muted-foreground">Estimated unit gross margin</span>
            <span className="text-foreground font-medium tabular-nums">
              {validMargin
                ? `${formatCurrency(marginAmount, {
                    currency: companyCurrency,
                    decimals: 2,
                  })} (${marginPct.toFixed(1)}%)`
                : "Enter selling price above 0 to preview margin"}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Stock Tracking Settings</CardTitle>
          <CardDescription>
            Configure reorder alerts and stock limits. Stock ledger transactions will
            connect here later.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-start gap-2.5 rounded-lg border p-3 text-xs">
              <input
                type="checkbox"
                className="accent-primary mt-0.5 size-4 rounded"
                {...register("trackInventory")}
              />
              <span>
                <span className="text-foreground block font-medium">
                  Track inventory quantities
                </span>
                <span className="text-muted-foreground">
                  Uncheck for services, labor, or non-stock items.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border p-3 text-xs">
              <input
                type="checkbox"
                className="accent-primary mt-0.5 size-4 rounded"
                disabled={!trackInventory}
                {...register("allowBackorder")}
              />
              <span>
                <span className="text-foreground block font-medium">
                  Allow backorders
                </span>
                <span className="text-muted-foreground">
                  Permit sales fulfillment when available stock reaches zero.
                </span>
              </span>
            </label>
          </div>

          {trackInventory ? (
            <div className="grid gap-4 sm:grid-cols-4">
              <FormField
                id="product-reorder-point"
                label="Reorder point"
                error={errors.reorderPoint?.message}
              >
                <Input
                  id="product-reorder-point"
                  type="number"
                  min={0}
                  aria-invalid={Boolean(errors.reorderPoint)}
                  {...register("reorderPoint", {
                    setValueAs: parseRequiredNumberInput,
                  })}
                />
              </FormField>

              <FormField
                id="product-reorder-qty"
                label="Reorder quantity"
                error={errors.reorderQuantity?.message}
              >
                <Input
                  id="product-reorder-qty"
                  type="number"
                  min={0}
                  aria-invalid={Boolean(errors.reorderQuantity)}
                  {...register("reorderQuantity", {
                    setValueAs: parseRequiredNumberInput,
                  })}
                />
              </FormField>

              <FormField
                id="product-min-stock"
                label="Min stock level"
                error={errors.minStockLevel?.message}
              >
                <Input
                  id="product-min-stock"
                  type="number"
                  min={0}
                  aria-invalid={Boolean(errors.minStockLevel)}
                  {...register("minStockLevel", {
                    setValueAs: parseRequiredNumberInput,
                  })}
                />
              </FormField>

              <FormField
                id="product-max-stock"
                label="Max stock level"
                hint="Optional ceiling"
                error={errors.maxStockLevel?.message}
              >
                <Input
                  id="product-max-stock"
                  type="number"
                  min={0}
                  placeholder="Optional"
                  aria-invalid={Boolean(errors.maxStockLevel)}
                  {...register("maxStockLevel", {
                    setValueAs: parseOptionalNumberInput,
                  })}
                />
              </FormField>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </EntityFormShell>
  );
}

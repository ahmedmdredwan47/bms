"use client";

import * as React from "react";
import {
  Controller,
  useFieldArray,
  useFormContext,
  useWatch,
  type FieldErrors,
} from "react-hook-form";
import { MapPin, Plus, Star, Trash2 } from "lucide-react";
import { FormField } from "@/components/shared/form-field";
import { Badge } from "@/components/ui/badge";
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
import type { AddressInput } from "@/validation/common.schema";

const ADDRESS_TYPE_LABELS: Record<string, string> = {
  BILLING: "Billing",
  SHIPPING: "Shipping",
  HEADQUARTERS: "Headquarters",
  WAREHOUSE: "Warehouse",
  OTHER: "Other",
};

interface WithAddressesField {
  addresses?: AddressInput[];
}

export interface AddressListEditorProps {
  defaultType?: AddressInput["type"];
  description?: string;
}

export function AddressListEditor({
  defaultType = "BILLING",
  description = "Add billing, shipping, or warehouse addresses for this record.",
}: AddressListEditorProps) {
  const {
    control,
    register,
    setValue,
    formState: { errors },
  } = useFormContext<WithAddressesField>();

  const { fields, append, remove } = useFieldArray({
    control,
    name: "addresses",
  });

  const watchedAddresses = useWatch({ control, name: "addresses" }) ?? [];

  function handleSetDefault(targetIndex: number) {
    fields.forEach((_, idx) => {
      setValue(`addresses.${idx}.isDefault`, idx === targetIndex, { shouldDirty: true });
    });
  }

  const typedErrors = errors as FieldErrors<WithAddressesField>;
  const addressErrors = Array.isArray(typedErrors.addresses) ? typedErrors.addresses : [];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">Addresses</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            append({
              type: defaultType,
              label: "",
              attention: "",
              phone: "",
              addressLine1: "",
              addressLine2: "",
              city: "",
              state: "",
              postalCode: "",
              country: "",
              isDefault: fields.length === 0,
            })
          }
        >
          <Plus className="size-3.5" aria-hidden="true" />
          Add address
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {fields.length === 0 ? (
          <div className="border-border/80 bg-muted/20 flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center">
            <MapPin className="text-muted-foreground mb-2 size-5" aria-hidden="true" />
            <p className="text-foreground text-xs font-medium">No addresses added yet</p>
            <p className="text-muted-foreground mt-1 text-xs">
              Click &ldquo;Add address&rdquo; to attach billing or shipping locations.
            </p>
          </div>
        ) : (
          fields.map((fieldItem, index) => {
            const isDefault = Boolean(watchedAddresses[index]?.isDefault);
            const itemError = addressErrors[index] as
              Record<string, { message?: string } | undefined> | undefined;

            return (
              <div key={fieldItem.id} className="space-y-3 rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-foreground text-xs font-semibold">
                      Address #{index + 1}
                    </span>
                    {isDefault ? (
                      <Badge variant="secondary" className="text-[11px]">
                        Default
                      </Badge>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    {!isDefault ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => handleSetDefault(index)}
                      >
                        <Star className="size-3" aria-hidden="true" />
                        Set default
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => remove(index)}
                      aria-label={`Remove address ${index + 1}`}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="size-3" aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <FormField id={`address-${index}-type`} label="Address type" required>
                    <Controller
                      name={`addresses.${index}.type`}
                      control={control}
                      render={({ field }) => (
                        <Select
                          value={field.value ?? defaultType}
                          items={ADDRESS_TYPE_LABELS}
                          onValueChange={(val) => val && field.onChange(val)}
                        >
                          <SelectTrigger id={`address-${index}-type`} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(ADDRESS_TYPE_LABELS).map(([val, label]) => (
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
                    id={`address-${index}-label`}
                    label="Location label"
                    error={itemError?.label?.message}
                  >
                    <Input
                      id={`address-${index}-label`}
                      placeholder="e.g. Main Warehouse"
                      {...register(`addresses.${index}.label`)}
                    />
                  </FormField>

                  <FormField
                    id={`address-${index}-attention`}
                    label="Attention / Contact"
                    error={itemError?.attention?.message}
                  >
                    <Input
                      id={`address-${index}-attention`}
                      placeholder="Receiving Desk"
                      {...register(`addresses.${index}.attention`)}
                    />
                  </FormField>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField
                    id={`address-${index}-line1`}
                    label="Address line 1"
                    required
                    error={itemError?.addressLine1?.message}
                  >
                    <Input
                      id={`address-${index}-line1`}
                      placeholder="1450 W Fulton St"
                      aria-invalid={Boolean(itemError?.addressLine1)}
                      {...register(`addresses.${index}.addressLine1`)}
                    />
                  </FormField>

                  <FormField
                    id={`address-${index}-line2`}
                    label="Address line 2"
                    error={itemError?.addressLine2?.message}
                  >
                    <Input
                      id={`address-${index}-line2`}
                      placeholder="Suite, dock, or floor"
                      {...register(`addresses.${index}.addressLine2`)}
                    />
                  </FormField>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <FormField
                    id={`address-${index}-city`}
                    label="City"
                    required
                    error={itemError?.city?.message}
                  >
                    <Input
                      id={`address-${index}-city`}
                      placeholder="Chicago"
                      aria-invalid={Boolean(itemError?.city)}
                      {...register(`addresses.${index}.city`)}
                    />
                  </FormField>

                  <FormField
                    id={`address-${index}-state`}
                    label="State / Province"
                    error={itemError?.state?.message}
                  >
                    <Input
                      id={`address-${index}-state`}
                      placeholder="IL"
                      {...register(`addresses.${index}.state`)}
                    />
                  </FormField>

                  <FormField
                    id={`address-${index}-postal`}
                    label="Postal code"
                    error={itemError?.postalCode?.message}
                  >
                    <Input
                      id={`address-${index}-postal`}
                      placeholder="60607"
                      {...register(`addresses.${index}.postalCode`)}
                    />
                  </FormField>

                  <FormField
                    id={`address-${index}-country`}
                    label="Country"
                    required
                    error={itemError?.country?.message}
                  >
                    <Input
                      id={`address-${index}-country`}
                      placeholder="United States"
                      aria-invalid={Boolean(itemError?.country)}
                      {...register(`addresses.${index}.country`)}
                    />
                  </FormField>
                </div>

                <FormField
                  id={`address-${index}-phone`}
                  label="Location phone"
                  error={itemError?.phone?.message}
                >
                  <Input
                    id={`address-${index}-phone`}
                    placeholder="+1-312-555-0190"
                    className="sm:max-w-xs"
                    {...register(`addresses.${index}.phone`)}
                  />
                </FormField>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

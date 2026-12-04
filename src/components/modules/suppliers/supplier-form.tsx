"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AddressListEditor } from "@/components/shared/address-list-editor";
import { EntityFormShell } from "@/components/shared/entity-form-shell";
import { FormField } from "@/components/shared/form-field";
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
import type { BranchSummaryDTO } from "@/lib/auth/tenant";
import {
  applyServerFormErrors,
  parseOptionalNumberInput,
  type ApiErrorPayload,
} from "@/lib/form-errors";
import type { SupplierDetailDTO } from "@/services/supplier.service";
import { SUPPORTED_CURRENCIES } from "@/validation/company.schema";
import {
  supplierMutationSchema,
  type SupplierMutationInput,
} from "@/validation/supplier.schema";

const RECORD_STATUSES = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
} as const;

export interface SupplierFormProps {
  mode: "create" | "edit";
  companyName: string;
  companyCurrency: string;
  branches: BranchSummaryDTO[];
  initialSupplier?: SupplierDetailDTO;
}

export function SupplierForm({
  mode,
  companyName,
  companyCurrency,
  branches,
  initialSupplier,
}: SupplierFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const branchItems = React.useMemo(
    () => ({
      __none__: "Company-wide (All branches)",
      ...Object.fromEntries(branches.map((b) => [b.id, `${b.name} (${b.code})`])),
    }),
    [branches]
  );

  const currencyItems = React.useMemo(
    () => ({
      __default__: `Company default (${companyCurrency})`,
      ...Object.fromEntries(SUPPORTED_CURRENCIES.map((c) => [c.code, c.label])),
    }),
    [companyCurrency]
  );

  const formMethods = useForm<SupplierMutationInput>({
    resolver: zodResolver(supplierMutationSchema),
    defaultValues: initialSupplier
      ? {
          code: initialSupplier.code ?? "",
          name: initialSupplier.name,
          contactName: initialSupplier.contactName ?? "",
          email: initialSupplier.email ?? "",
          phone: initialSupplier.phone ?? "",
          mobile: initialSupplier.mobile ?? "",
          website: initialSupplier.website ?? "",
          taxId: initialSupplier.taxId ?? "",
          paymentTerms: initialSupplier.paymentTerms ?? "",
          leadTimeDays: initialSupplier.leadTimeDays ?? null,
          currency: initialSupplier.currency ?? "",
          branchId: initialSupplier.branchId ?? "",
          notes: initialSupplier.notes ?? "",
          status: initialSupplier.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
          addresses: initialSupplier.addresses.map((addr) => ({
            id: addr.id,
            type: addr.type,
            label: addr.label ?? "",
            attention: addr.attention ?? "",
            phone: addr.phone ?? "",
            addressLine1: addr.addressLine1,
            addressLine2: addr.addressLine2 ?? "",
            city: addr.city,
            state: addr.state ?? "",
            postalCode: addr.postalCode ?? "",
            country: addr.country,
            isDefault: addr.isDefault,
          })),
        }
      : {
          code: "",
          name: "",
          contactName: "",
          email: "",
          phone: "",
          mobile: "",
          website: "",
          taxId: "",
          paymentTerms: "Net 30",
          leadTimeDays: 5,
          currency: "",
          branchId: "",
          notes: "",
          status: "ACTIVE",
          addresses: [],
        },
  });

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = formMethods;

  async function onSubmit(values: SupplierMutationInput) {
    setServerError(null);
    const endpoint =
      mode === "edit" && initialSupplier
        ? `/api/suppliers/${initialSupplier.id}`
        : "/api/suppliers";
    const method = mode === "edit" ? "PATCH" : "POST";

    try {
      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload & {
        supplier?: { id: string };
      };

      if (!response.ok || !payload.supplier) {
        setServerError(
          applyServerFormErrors(
            payload,
            setError,
            `Unable to ${mode === "edit" ? "update" : "create"} supplier.`
          )
        );
        return;
      }

      router.push(`/suppliers/${payload.supplier.id}`);
      router.refresh();
    } catch {
      setServerError("Network error while saving supplier.");
    }
  }

  return (
    <FormProvider {...formMethods}>
      <EntityFormShell
        backHref={
          mode === "edit" && initialSupplier
            ? `/suppliers/${initialSupplier.id}`
            : "/suppliers"
        }
        backLabel={mode === "edit" ? "Back to supplier details" : "Back to suppliers"}
        eyebrow={`${companyName} · Suppliers`}
        title={mode === "edit" ? `Edit ${initialSupplier?.name}` : "New Supplier"}
        description={
          mode === "edit"
            ? "Update vendor contacts, procurement terms, lead times, and addresses."
            : "Create a company-scoped supplier with contacts, terms, and addresses."
        }
        submitLabel={mode === "edit" ? "Save supplier changes" : "Create supplier"}
        isSubmitting={isSubmitting}
        serverError={serverError}
        onSubmit={handleSubmit(onSubmit)}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Vendor &amp; Contact Information</CardTitle>
            <CardDescription>
              Supplier identity, primary contact, and procurement terms.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="supplier-name"
              label="Supplier name"
              required
              error={errors.name?.message}
            >
              <Input
                id="supplier-name"
                placeholder="e.g. Vanguard Safety Manufacturing"
                aria-invalid={Boolean(errors.name)}
                {...register("name")}
              />
            </FormField>

            <FormField
              id="supplier-code"
              label="Supplier code"
              hint="Optional unique identifier (e.g. SUP-2001)"
              error={errors.code?.message}
            >
              <Input
                id="supplier-code"
                placeholder="SUP-2001"
                aria-invalid={Boolean(errors.code)}
                {...register("code")}
              />
            </FormField>

            <FormField
              id="supplier-contact-name"
              label="Account representative"
              error={errors.contactName?.message}
            >
              <Input
                id="supplier-contact-name"
                placeholder="Teresa Ramirez"
                {...register("contactName")}
              />
            </FormField>

            <FormField id="supplier-status" label="Vendor status" required>
              <Controller
                name="status"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value ?? "ACTIVE"}
                    items={RECORD_STATUSES}
                    onValueChange={(val) => val && field.onChange(val)}
                  >
                    <SelectTrigger id="supplier-status" className="w-full">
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

            <FormField
              id="supplier-email"
              label="Email address"
              error={errors.email?.message}
            >
              <Input
                id="supplier-email"
                type="email"
                placeholder="orders@supplier.com"
                aria-invalid={Boolean(errors.email)}
                {...register("email")}
              />
            </FormField>

            <FormField id="supplier-phone" label="Phone" error={errors.phone?.message}>
              <Input
                id="supplier-phone"
                placeholder="+1-800-555-0411"
                {...register("phone")}
              />
            </FormField>

            <FormField id="supplier-mobile" label="Mobile" error={errors.mobile?.message}>
              <Input
                id="supplier-mobile"
                placeholder="+1-800-555-0412"
                {...register("mobile")}
              />
            </FormField>

            <FormField
              id="supplier-website"
              label="Website"
              error={errors.website?.message}
            >
              <Input
                id="supplier-website"
                type="url"
                placeholder="https://supplier.example.com"
                aria-invalid={Boolean(errors.website)}
                {...register("website")}
              />
            </FormField>

            <FormField
              id="supplier-tax-id"
              label="Tax ID / VAT"
              error={errors.taxId?.message}
            >
              <Input
                id="supplier-tax-id"
                placeholder="EIN / VAT #"
                {...register("taxId")}
              />
            </FormField>

            <FormField
              id="supplier-payment-terms"
              label="Payment terms"
              error={errors.paymentTerms?.message}
            >
              <Input
                id="supplier-payment-terms"
                placeholder="Net 30"
                {...register("paymentTerms")}
              />
            </FormField>

            <FormField
              id="supplier-lead-time"
              label="Lead time (days)"
              error={errors.leadTimeDays?.message}
            >
              <Input
                id="supplier-lead-time"
                type="number"
                min={0}
                max={365}
                placeholder="5"
                aria-invalid={Boolean(errors.leadTimeDays)}
                {...register("leadTimeDays", { setValueAs: parseOptionalNumberInput })}
              />
            </FormField>

            <FormField id="supplier-currency" label="Currency override">
              <Controller
                name="currency"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value || "__default__"}
                    items={currencyItems}
                    onValueChange={(val) =>
                      field.onChange(val === "__default__" ? "" : val)
                    }
                  >
                    <SelectTrigger id="supplier-currency" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(currencyItems).map(([val, label]) => (
                        <SelectItem key={val} value={val}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>

            <FormField id="supplier-branch" label="Assigned branch">
              <Controller
                name="branchId"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value || "__none__"}
                    items={branchItems}
                    onValueChange={(val) => field.onChange(val === "__none__" ? "" : val)}
                  >
                    <SelectTrigger id="supplier-branch" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(branchItems).map(([val, label]) => (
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
              id="supplier-notes"
              label="Vendor notes"
              className="sm:col-span-2"
              error={errors.notes?.message}
            >
              <Textarea
                id="supplier-notes"
                rows={3}
                placeholder="Volume discounts, freight carriers, or vendor onboarding notes..."
                {...register("notes")}
              />
            </FormField>
          </CardContent>
        </Card>

        <AddressListEditor
          defaultType="HEADQUARTERS"
          description="Manage headquarters, warehouse, and billing addresses for this supplier."
        />
      </EntityFormShell>
    </FormProvider>
  );
}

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
import type { CustomerDetailDTO } from "@/services/customer.service";
import { SUPPORTED_CURRENCIES } from "@/validation/company.schema";
import {
  customerMutationSchema,
  type CustomerMutationInput,
} from "@/validation/customer.schema";

const CUSTOMER_TYPES = {
  BUSINESS: "Business",
  INDIVIDUAL: "Individual",
} as const;

const RECORD_STATUSES = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
} as const;

export interface CustomerFormProps {
  mode: "create" | "edit";
  companyName: string;
  companyCurrency: string;
  branches: BranchSummaryDTO[];
  initialCustomer?: CustomerDetailDTO;
}

export function CustomerForm({
  mode,
  companyName,
  companyCurrency,
  branches,
  initialCustomer,
}: CustomerFormProps) {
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

  const formMethods = useForm<CustomerMutationInput>({
    resolver: zodResolver(customerMutationSchema),
    defaultValues: initialCustomer
      ? {
          code: initialCustomer.code ?? "",
          type: initialCustomer.type,
          name: initialCustomer.name,
          contactName: initialCustomer.contactName ?? "",
          email: initialCustomer.email ?? "",
          phone: initialCustomer.phone ?? "",
          mobile: initialCustomer.mobile ?? "",
          website: initialCustomer.website ?? "",
          taxId: initialCustomer.taxId ?? "",
          paymentTerms: initialCustomer.paymentTerms ?? "",
          creditLimit: initialCustomer.creditLimit ?? null,
          currency: initialCustomer.currency ?? "",
          branchId: initialCustomer.branchId ?? "",
          notes: initialCustomer.notes ?? "",
          status: initialCustomer.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
          addresses: initialCustomer.addresses.map((addr) => ({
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
          type: "BUSINESS",
          name: "",
          contactName: "",
          email: "",
          phone: "",
          mobile: "",
          website: "",
          taxId: "",
          paymentTerms: "Net 30",
          creditLimit: null,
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

  async function onSubmit(values: CustomerMutationInput) {
    setServerError(null);
    const endpoint =
      mode === "edit" && initialCustomer
        ? `/api/customers/${initialCustomer.id}`
        : "/api/customers";
    const method = mode === "edit" ? "PATCH" : "POST";

    try {
      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload & {
        customer?: { id: string };
      };

      if (!response.ok || !payload.customer) {
        setServerError(
          applyServerFormErrors(
            payload,
            setError,
            `Unable to ${mode === "edit" ? "update" : "create"} customer.`
          )
        );
        return;
      }

      router.push(`/customers/${payload.customer.id}`);
      router.refresh();
    } catch {
      setServerError("Network error while saving customer.");
    }
  }

  return (
    <FormProvider {...formMethods}>
      <EntityFormShell
        backHref={
          mode === "edit" && initialCustomer
            ? `/customers/${initialCustomer.id}`
            : "/customers"
        }
        backLabel={mode === "edit" ? "Back to customer details" : "Back to customers"}
        eyebrow={`${companyName} · Customers`}
        title={mode === "edit" ? `Edit ${initialCustomer?.name}` : "New Customer"}
        description={
          mode === "edit"
            ? "Update customer contact details, credit terms, notes, and saved addresses."
            : "Create a company-scoped customer account with contacts, addresses, and notes."
        }
        submitLabel={mode === "edit" ? "Save customer changes" : "Create customer"}
        isSubmitting={isSubmitting}
        serverError={serverError}
        onSubmit={handleSubmit(onSubmit)}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account &amp; Contact Information</CardTitle>
            <CardDescription>
              Core customer identity, contact points, and commercial terms.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="customer-name"
              label="Customer / Account name"
              required
              error={errors.name?.message}
            >
              <Input
                id="customer-name"
                placeholder="e.g. Midwest Precision Fabrication"
                aria-invalid={Boolean(errors.name)}
                {...register("name")}
              />
            </FormField>

            <FormField
              id="customer-code"
              label="Customer code"
              hint="Optional unique identifier (e.g. CUST-1001)"
              error={errors.code?.message}
            >
              <Input
                id="customer-code"
                placeholder="CUST-1001"
                aria-invalid={Boolean(errors.code)}
                {...register("code")}
              />
            </FormField>

            <FormField id="customer-type" label="Customer type" required>
              <Controller
                name="type"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value ?? "BUSINESS"}
                    items={CUSTOMER_TYPES}
                    onValueChange={(val) => val && field.onChange(val)}
                  >
                    <SelectTrigger id="customer-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(CUSTOMER_TYPES).map(([val, label]) => (
                        <SelectItem key={val} value={val}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>

            <FormField id="customer-status" label="Account status" required>
              <Controller
                name="status"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value ?? "ACTIVE"}
                    items={RECORD_STATUSES}
                    onValueChange={(val) => val && field.onChange(val)}
                  >
                    <SelectTrigger id="customer-status" className="w-full">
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
              id="customer-contact-name"
              label="Primary contact name"
              error={errors.contactName?.message}
            >
              <Input
                id="customer-contact-name"
                placeholder="Hannah Brooks"
                {...register("contactName")}
              />
            </FormField>

            <FormField
              id="customer-email"
              label="Email address"
              error={errors.email?.message}
            >
              <Input
                id="customer-email"
                type="email"
                placeholder="ap@customer.com"
                aria-invalid={Boolean(errors.email)}
                {...register("email")}
              />
            </FormField>

            <FormField id="customer-phone" label="Phone" error={errors.phone?.message}>
              <Input
                id="customer-phone"
                placeholder="+1-312-555-0211"
                {...register("phone")}
              />
            </FormField>

            <FormField id="customer-mobile" label="Mobile" error={errors.mobile?.message}>
              <Input
                id="customer-mobile"
                placeholder="+1-312-555-0212"
                {...register("mobile")}
              />
            </FormField>

            <FormField
              id="customer-website"
              label="Website"
              error={errors.website?.message}
            >
              <Input
                id="customer-website"
                type="url"
                placeholder="https://customer.example.com"
                aria-invalid={Boolean(errors.website)}
                {...register("website")}
              />
            </FormField>

            <FormField
              id="customer-tax-id"
              label="Tax ID / VAT"
              error={errors.taxId?.message}
            >
              <Input
                id="customer-tax-id"
                placeholder="EIN / VAT #"
                {...register("taxId")}
              />
            </FormField>

            <FormField
              id="customer-payment-terms"
              label="Payment terms"
              error={errors.paymentTerms?.message}
            >
              <Input
                id="customer-payment-terms"
                placeholder="Net 30"
                {...register("paymentTerms")}
              />
            </FormField>

            <FormField
              id="customer-credit-limit"
              label="Credit limit"
              error={errors.creditLimit?.message}
            >
              <Input
                id="customer-credit-limit"
                type="number"
                min={0}
                step="0.01"
                placeholder="50000.00"
                aria-invalid={Boolean(errors.creditLimit)}
                {...register("creditLimit", { setValueAs: parseOptionalNumberInput })}
              />
            </FormField>

            <FormField id="customer-currency" label="Currency override">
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
                    <SelectTrigger id="customer-currency" className="w-full">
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

            <FormField id="customer-branch" label="Assigned branch">
              <Controller
                name="branchId"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value || "__none__"}
                    items={branchItems}
                    onValueChange={(val) => field.onChange(val === "__none__" ? "" : val)}
                  >
                    <SelectTrigger id="customer-branch" className="w-full">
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
              id="customer-notes"
              label="Account notes"
              className="sm:col-span-2"
              error={errors.notes?.message}
            >
              <Textarea
                id="customer-notes"
                rows={3}
                placeholder="Billing preferences, delivery instructions, or account summary..."
                {...register("notes")}
              />
            </FormField>
          </CardContent>
        </Card>

        <AddressListEditor
          defaultType="BILLING"
          description="Manage billing, shipping, and dock locations for this customer."
        />
      </EntityFormShell>
    </FormProvider>
  );
}

"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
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
import { formatCurrency } from "@/lib/format";
import {
  applyServerFormErrors,
  parseRequiredNumberInput,
  type ApiErrorPayload,
} from "@/lib/form-errors";
import {
  customerPaymentInputSchema,
  type CustomerPaymentInput,
  type PaymentMethodSchemaValue,
} from "@/validation/sales.schema";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodSchemaValue, string> = {
  BANK_TRANSFER: "Bank Transfer",
  CARD: "Card",
  CASH: "Cash",
  CHECK: "Check",
  MOBILE_PAYMENT: "Mobile Payment",
  OTHER: "Other",
};

function createPaymentIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pay-${crypto.randomUUID()}`;
  }
  return `pay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface RecordPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  endpoint: string;
  currency: string;
  balanceDue: number;
  submitLabel?: string;
}

function RecordPaymentFormBody({
  onOpenChange,
  endpoint,
  currency,
  balanceDue,
  submitLabel = "Record payment",
}: Omit<RecordPaymentDialogProps, "open" | "title" | "description">) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(
    createPaymentIdempotencyKey
  );

  const today = React.useMemo(() => new Date().toISOString().slice(0, 10), []);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CustomerPaymentInput>({
    resolver: zodResolver(customerPaymentInputSchema),
    defaultValues: {
      paymentMethod: "BANK_TRANSFER",
      amount: balanceDue,
      paymentDate: today,
      paymentNumber: "",
      referenceNumber: "",
      notes: "",
    },
  });

  async function onSubmit(values: CustomerPaymentInput) {
    setServerError(null);
    if (Number(values.amount) > balanceDue + 1e-6) {
      setError("amount", {
        type: "manual",
        message: `Payment cannot exceed remaining balance of ${formatCurrency(balanceDue, { currency, decimals: 2 })}`,
      });
      return;
    }

    try {
      const response = await fetch(endpoint, {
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
          applyServerFormErrors(payload, setError, "Unable to record payment.")
        );
        return;
      }

      setIdempotencyKey(createPaymentIdempotencyKey());
      onOpenChange(false);
      router.refresh();
    } catch {
      setServerError("Network error while recording payment.");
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

      <div className="bg-muted/35 flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
        <span className="text-muted-foreground">Outstanding Balance</span>
        <div className="flex items-center gap-2">
          <strong className="text-foreground font-semibold tabular-nums">
            {formatCurrency(balanceDue, { currency, decimals: 2 })}
          </strong>
          <button
            type="button"
            onClick={() => setValue("amount", balanceDue, { shouldValidate: true })}
            className="text-primary font-medium underline-offset-2 hover:underline"
          >
            Pay full
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          id="pay-amount"
          label={`Amount (${currency})`}
          required
          error={errors.amount?.message}
        >
          <Input
            id="pay-amount"
            type="number"
            min="0.01"
            step="0.01"
            aria-invalid={Boolean(errors.amount)}
            {...register("amount", { setValueAs: parseRequiredNumberInput })}
          />
        </FormField>

        <FormField
          id="pay-method"
          label="Payment Method"
          required
          error={errors.paymentMethod?.message}
        >
          <Controller
            name="paymentMethod"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value}
                items={PAYMENT_METHOD_LABELS}
                onValueChange={(val) =>
                  val && field.onChange(val as PaymentMethodSchemaValue)
                }
              >
                <SelectTrigger id="pay-method" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([val, label]) => (
                    <SelectItem key={val} value={val}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="pay-date" label="Payment Date" error={errors.paymentDate?.message}>
          <Input id="pay-date" type="date" {...register("paymentDate")} />
        </FormField>

        <FormField
          id="pay-ref"
          label="External Reference #"
          hint="Check, wire, or receipt ID"
          error={errors.referenceNumber?.message}
        >
          <Input
            id="pay-ref"
            placeholder="e.g. WIRE-90421"
            {...register("referenceNumber")}
          />
        </FormField>
      </div>

      <FormField id="pay-notes" label="Payment Notes" error={errors.notes?.message}>
        <Textarea
          id="pay-notes"
          rows={2}
          placeholder="Optional bank memo or settlement note..."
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
        <Button type="submit" disabled={isSubmitting || balanceDue <= 0}>
          {isSubmitting ? (
            <>
              <Loader2 className="animate-spin" aria-hidden="true" />
              Processing...
            </>
          ) : (
            submitLabel
          )}
        </Button>
      </div>
    </form>
  );
}

export function RecordPaymentDialog({
  open,
  onOpenChange,
  title,
  description,
  endpoint,
  currency,
  balanceDue,
  submitLabel,
}: RecordPaymentDialogProps) {
  const [sessionKey, setSessionKey] = React.useState(0);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setSessionKey((k) => k + 1);
    }
    onOpenChange(nextOpen);
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      description={description}
      contentClassName="sm:max-w-lg"
    >
      {open ? (
        <RecordPaymentFormBody
          key={`${sessionKey}-${balanceDue}`}
          onOpenChange={handleOpenChange}
          endpoint={endpoint}
          currency={currency}
          balanceDue={balanceDue}
          submitLabel={submitLabel}
        />
      ) : null}
    </FormDialog>
  );
}

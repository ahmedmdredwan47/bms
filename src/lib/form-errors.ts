import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

export interface ApiErrorPayload {
  error?: string;
  code?: string;
  issues?: Record<string, string[]>;
}

/**
 * Applies structured server validation errors (`issues`) to react-hook-form fields
 * and returns a top-level banner message.
 */
export function applyServerFormErrors<TFieldValues extends FieldValues>(
  payload: ApiErrorPayload | null | undefined,
  setError: UseFormSetError<TFieldValues>,
  fallbackMessage: string
): string {
  if (payload?.issues) {
    for (const [fieldName, messages] of Object.entries(payload.issues)) {
      const firstMessage = messages?.[0];
      if (firstMessage && fieldName !== "_form") {
        setError(fieldName as Path<TFieldValues>, {
          type: "server",
          message: firstMessage,
        });
      }
    }
  }
  return payload?.error || fallbackMessage;
}

/**
 * Shared input transform for optional finite numbers from HTML number inputs.
 */
export function parseOptionalNumberInput(value: unknown): number | null {
  if (value === "" || value === null || value === undefined) {
    return null;
  }
  const num = Number(value);
  return num;
}

/**
 * Shared input transform for required finite numbers from HTML number inputs.
 */
export function parseRequiredNumberInput(value: unknown): number {
  if (value === "" || value === null || value === undefined) {
    return Number.NaN;
  }
  return Number(value);
}

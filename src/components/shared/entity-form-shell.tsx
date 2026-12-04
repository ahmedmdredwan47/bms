"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";

export interface EntityFormShellProps {
  backHref: string;
  backLabel: string;
  eyebrow: string;
  title: string;
  description: string;
  submitLabel: string;
  submittingLabel?: string;
  isSubmitting: boolean;
  serverError?: string | null;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  children: React.ReactNode;
}

export function EntityFormShell({
  backHref,
  backLabel,
  eyebrow,
  title,
  description,
  submitLabel,
  submittingLabel = "Saving...",
  isSubmitting,
  serverError,
  onSubmit,
  children,
}: EntityFormShellProps) {
  return (
    <div className="space-y-6">
      <div>
        <Link
          href={backHref}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>
      </div>

      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        badge={<StatusBadge status="live_database" />}
      />

      <form onSubmit={onSubmit} className="space-y-6" noValidate>
        {serverError ? (
          <div
            role="alert"
            className="border-destructive/30 bg-destructive/10 text-destructive rounded-xl border px-4 py-3 text-sm"
          >
            {serverError}
          </div>
        ) : null}

        {children}

        <div className="bg-card flex flex-col-reverse gap-2 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-end">
          <Link href={backHref} className={buttonVariants({ variant: "outline" })}>
            Cancel
          </Link>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                {submittingLabel}
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden="true" />
                {submitLabel}
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

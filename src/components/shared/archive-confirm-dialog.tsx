"use client";

import * as React from "react";
import { Archive, ArchiveRestore, Loader2 } from "lucide-react";
import { FormDialog } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";

export interface ArchiveConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityLabel: string;
  recordName: string;
  isCurrentlyArchived: boolean;
  onConfirm: () => Promise<void>;
}

export function ArchiveConfirmDialog({
  open,
  onOpenChange,
  entityLabel,
  recordName,
  isCurrentlyArchived,
  onConfirm,
}: ArchiveConfirmDialogProps) {
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen || open !== nextOpen) {
      setError(null);
    }
    onOpenChange(nextOpen);
  }

  async function handleConfirm() {
    setError(null);
    setSubmitting(true);
    try {
      await onConfirm();
      handleOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to ${isCurrentlyArchived ? "restore" : "archive"} this ${entityLabel.toLowerCase()}.`
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={
        isCurrentlyArchived
          ? `Restore ${entityLabel.toLowerCase()}?`
          : `Archive ${entityLabel.toLowerCase()}?`
      }
      description={
        isCurrentlyArchived
          ? `"${recordName}" will return to active status and appear in default workspace views.`
          : `"${recordName}" will be marked as archived and hidden from default lists. Historical records remain preserved.`
      }
    >
      {error ? (
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-xs"
        >
          {error}
        </div>
      ) : null}

      <div className="flex justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant={isCurrentlyArchived ? "default" : "destructive"}
          onClick={() => void handleConfirm()}
          disabled={submitting}
        >
          {submitting ? (
            <>
              <Loader2 className="animate-spin" aria-hidden="true" />
              {isCurrentlyArchived ? "Restoring..." : "Archiving..."}
            </>
          ) : isCurrentlyArchived ? (
            <>
              <ArchiveRestore className="size-3.5" aria-hidden="true" />
              Restore {entityLabel}
            </>
          ) : (
            <>
              <Archive className="size-3.5" aria-hidden="true" />
              Archive {entityLabel}
            </>
          )}
        </Button>
      </div>
    </FormDialog>
  );
}

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { StockMovementTypeValue } from "@/validation/inventory.schema";

const MOVEMENT_TYPE_CONFIG: Record<
  StockMovementTypeValue,
  { label: string; className: string }
> = {
  OPENING_STOCK: {
    label: "Opening Stock",
    className: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  ADJUSTMENT_IN: {
    label: "Adjustment (+)",
    className:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  ADJUSTMENT_OUT: {
    label: "Adjustment (-)",
    className: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
  TRANSFER_IN: {
    label: "Transfer In",
    className:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  TRANSFER_OUT: {
    label: "Transfer Out",
    className: "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  },
  PURCHASE_RECEIPT: {
    label: "Purchase Receipt",
    className:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  SALE_OUT: {
    label: "Sale Issue",
    className: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
  RETURN_IN: {
    label: "Return In",
    className: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
};

export function MovementTypeBadge({ type }: { type: StockMovementTypeValue }) {
  const cfg = MOVEMENT_TYPE_CONFIG[type];
  return (
    <Badge
      variant="outline"
      className={cn("h-5.5 rounded-md px-2 text-[11px] font-medium", cfg.className)}
    >
      {cfg.label}
    </Badge>
  );
}

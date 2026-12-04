import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type BusinessStatus =
  | "paid"
  | "fulfilled"
  | "completed"
  | "approved"
  | "reimbursed"
  | "active"
  | "in_stock"
  | "healthy"
  | "live_database"
  | "processing"
  | "pending"
  | "low_stock"
  | "sample_preview"
  | "overdue"
  | "out_of_stock"
  | "negative_stock"
  | "rejected"
  | "cancelled"
  | "inactive"
  | "degraded"
  | "unconfigured"
  | "owner"
  | "admin"
  | "manager"
  | "staff"
  | "suspended"
  | "archived"
  | "business"
  | "individual"
  | "invoice"
  | "payment"
  | "credit_note"
  | "refund"
  | "draft"
  | "ordered"
  | "received"
  | "billed"
  | "partial"
  | "void"
  | "sent"
  | "accepted"
  | "declined"
  | "expired"
  | "converted"
  | "invoiced"
  | "issued"
  | "posted"
  | "partially_received"
  | "open"
  | "closed"
  | "locked"
  | "reversed";

type ToneKey = "success" | "warning" | "danger" | "info" | "neutral" | "brand";

const STATUS_STYLE_MAP: Record<
  BusinessStatus,
  { label: string; tone: ToneKey; dot: boolean }
> = {
  paid: { label: "Paid", tone: "success", dot: true },
  fulfilled: { label: "Fulfilled", tone: "success", dot: true },
  completed: { label: "Completed", tone: "success", dot: true },
  approved: { label: "Approved", tone: "success", dot: true },
  reimbursed: { label: "Reimbursed", tone: "success", dot: true },
  active: { label: "Active", tone: "success", dot: true },
  in_stock: { label: "In stock", tone: "success", dot: true },
  healthy: { label: "Healthy", tone: "success", dot: true },
  live_database: { label: "Live DB", tone: "success", dot: true },
  processing: { label: "Processing", tone: "info", dot: true },
  pending: { label: "Pending", tone: "warning", dot: true },
  low_stock: { label: "Low stock", tone: "warning", dot: true },
  sample_preview: { label: "Sample preview", tone: "info", dot: false },
  overdue: { label: "Overdue", tone: "danger", dot: true },
  out_of_stock: { label: "Out of stock", tone: "danger", dot: true },
  negative_stock: { label: "Negative", tone: "danger", dot: true },
  rejected: { label: "Rejected", tone: "danger", dot: true },
  cancelled: { label: "Cancelled", tone: "neutral", dot: true },
  inactive: { label: "Inactive", tone: "neutral", dot: true },
  degraded: { label: "Degraded", tone: "danger", dot: true },
  unconfigured: { label: "Unconfigured", tone: "warning", dot: true },
  owner: { label: "Owner", tone: "brand", dot: false },
  admin: { label: "Admin", tone: "brand", dot: false },
  manager: { label: "Manager", tone: "info", dot: false },
  staff: { label: "Staff", tone: "neutral", dot: false },
  suspended: { label: "Suspended", tone: "danger", dot: true },
  archived: { label: "Archived", tone: "neutral", dot: true },
  business: { label: "Business", tone: "brand", dot: false },
  individual: { label: "Individual", tone: "info", dot: false },
  invoice: { label: "Invoice", tone: "info", dot: false },
  payment: { label: "Payment", tone: "success", dot: false },
  credit_note: { label: "Credit Note", tone: "warning", dot: false },
  refund: { label: "Refund", tone: "danger", dot: false },
  draft: { label: "Draft", tone: "neutral", dot: true },
  ordered: { label: "Ordered", tone: "info", dot: true },
  received: { label: "Received", tone: "success", dot: true },
  billed: { label: "Billed", tone: "warning", dot: true },
  partial: { label: "Partial", tone: "warning", dot: true },
  void: { label: "Void", tone: "neutral", dot: true },
  sent: { label: "Sent", tone: "info", dot: true },
  accepted: { label: "Accepted", tone: "success", dot: true },
  declined: { label: "Declined", tone: "danger", dot: true },
  expired: { label: "Expired", tone: "neutral", dot: true },
  converted: { label: "Converted", tone: "brand", dot: true },
  invoiced: { label: "Invoiced", tone: "success", dot: true },
  issued: { label: "Issued", tone: "info", dot: true },
  posted: { label: "Posted", tone: "info", dot: true },
  partially_received: { label: "Part. Received", tone: "warning", dot: true },
  open: { label: "Open", tone: "success", dot: true },
  closed: { label: "Closed", tone: "warning", dot: true },
  locked: { label: "Locked", tone: "danger", dot: true },
  reversed: { label: "Reversed", tone: "warning", dot: true },
};

const TONE_CLASSES: Record<ToneKey, { badge: string; dot: string }> = {
  success: {
    badge:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300",
    dot: "bg-emerald-600 dark:bg-emerald-400",
  },
  warning: {
    badge:
      "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/15 dark:text-amber-300",
    dot: "bg-amber-600 dark:bg-amber-400",
  },
  danger: {
    badge:
      "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:border-rose-400/25 dark:bg-rose-500/15 dark:text-rose-300",
    dot: "bg-rose-600 dark:bg-rose-400",
  },
  info: {
    badge:
      "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:border-sky-400/25 dark:bg-sky-500/15 dark:text-sky-300",
    dot: "bg-sky-600 dark:bg-sky-400",
  },
  brand: {
    badge:
      "border-primary/20 bg-primary/10 text-primary dark:border-primary/30 dark:bg-primary/15",
    dot: "bg-primary",
  },
  neutral: {
    badge: "border-border bg-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  },
};

export interface StatusBadgeProps {
  status: BusinessStatus;
  label?: string;
  showDot?: boolean;
  className?: string;
}

export function StatusBadge({ status, label, showDot, className }: StatusBadgeProps) {
  const config = STATUS_STYLE_MAP[status];
  const toneStyle = TONE_CLASSES[config.tone];
  const displayDot = showDot ?? config.dot;

  return (
    <Badge
      variant="outline"
      className={cn(
        "h-5.5 gap-1.5 rounded-md px-2 font-medium",
        toneStyle.badge,
        className
      )}
    >
      {displayDot ? (
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", toneStyle.dot)}
        />
      ) : null}
      <span>{label ?? config.label}</span>
    </Badge>
  );
}

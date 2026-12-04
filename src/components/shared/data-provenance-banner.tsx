import { AlertCircle } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";

export interface DataProvenanceBannerProps {
  companyName: string;
  isEmptyWorkspace?: boolean;
  className?: string;
}

export function DataProvenanceBanner({
  companyName,
  isEmptyWorkspace = false,
  className,
}: DataProvenanceBannerProps) {
  return (
    <div
      className={cn(
        "border-border bg-card flex flex-col gap-2 rounded-xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex items-start gap-2.5 sm:items-center">
        <AlertCircle
          className="text-muted-foreground mt-0.5 size-4 shrink-0 sm:mt-0"
          aria-hidden="true"
        />
        <p className="text-muted-foreground leading-relaxed">
          <span className="text-foreground font-medium">{companyName}</span> displays{" "}
          {isEmptyWorkspace
            ? "an empty preview workspace with zero records"
            : "realistic sample figures for visual development"}
          . Authentication sessions and database health checks come live from PostgreSQL.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <StatusBadge status="sample_preview" />
      </div>
    </div>
  );
}

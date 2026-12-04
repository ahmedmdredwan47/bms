"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ErrorState } from "@/components/shared/state-views";
import { buttonVariants } from "@/components/ui/button";

export default function DashboardSegmentError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("[dashboard/error]", error);
  }, [error]);

  return (
    <div className="py-10">
      <ErrorState
        title="Dashboard view failed to load"
        description="An unexpected error interrupted this workspace section. Try reloading or return to the dashboard overview."
        onRetry={() => retry()}
        secondaryAction={
          <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Back to overview
          </Link>
        }
      />
    </div>
  );
}

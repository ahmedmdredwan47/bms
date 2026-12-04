import { Suspense } from "react";
import { WorkspaceGate } from "@/components/layout/workspace-gate";
import { DashboardLoadingSkeleton } from "@/components/shared/state-views";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <DashboardLoadingSkeleton />
        </div>
      }
    >
      <WorkspaceGate>{children}</WorkspaceGate>
    </Suspense>
  );
}

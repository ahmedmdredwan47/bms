"use client";

import {
  Activity,
  CreditCard,
  Package,
  Receipt,
  ShoppingBag,
  Users,
  type LucideIcon,
} from "lucide-react";
import { EmptyState } from "@/components/shared/state-views";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ActivityCategory, ActivityEvent } from "@/types/dashboard";

const CATEGORY_ICON_MAP: Record<ActivityCategory, LucideIcon> = {
  payment: CreditCard,
  inventory: Package,
  order: ShoppingBag,
  expense: Receipt,
  team: Users,
};

export interface ActivityFeedCardProps {
  activities: ActivityEvent[];
}

export function ActivityFeedCard({ activities }: ActivityFeedCardProps) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <Activity className="text-muted-foreground size-4" aria-hidden="true" />
          <CardTitle>Business Activity</CardTitle>
        </div>
        <CardDescription>
          Recent operational events across orders, billing, and stock.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex-1">
        {activities.length === 0 ? (
          <EmptyState
            compact
            icon={<Activity className="size-5" aria-hidden="true" />}
            title="No workspace activity"
            description="Operational updates will stream here as orders, expenses, and stock movements occur."
          />
        ) : (
          <ol className="divide-y">
            {activities.slice(0, 6).map((event) => {
              const Icon = CATEGORY_ICON_MAP[event.category];
              return (
                <li
                  key={event.id}
                  className="flex items-start gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <span className="bg-muted text-muted-foreground mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-foreground text-sm leading-snug font-medium">
                        {event.title}
                      </p>
                      {event.statusLabel ? (
                        <Badge variant="secondary" className="h-4.5 px-1.5 text-[10px]">
                          {event.statusLabel}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      {event.description}
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                      {event.actor} · {event.timestampLabel}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

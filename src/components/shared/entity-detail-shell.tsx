"use client";

import * as React from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, ArrowLeft, Edit3, MapPin } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/state-views";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatShortDate } from "@/lib/format";
import type { AddressDTO, EntityAuditEventDTO } from "@/services/master-data.shared";

export interface EntityDetailShellProps {
  backHref: string;
  backLabel: string;
  eyebrow: string;
  title: string;
  subtitle?: string | null;
  codeBadge?: string | null;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  editHref?: string;
  canWrite: boolean;
  canArchive: boolean;
  onOpenArchiveDialog: () => void;
  notice?: { type: "success" | "error"; text: string } | null;
  children: React.ReactNode;
  aside?: React.ReactNode;
}

export function EntityDetailShell({
  backHref,
  backLabel,
  eyebrow,
  title,
  subtitle,
  codeBadge,
  status,
  editHref,
  canWrite,
  canArchive,
  onOpenArchiveDialog,
  notice,
  children,
  aside,
}: EntityDetailShellProps) {
  const isArchived = status === "ARCHIVED";
  const statusKey = status.toLowerCase() as "active" | "inactive" | "archived";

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
        description={subtitle ?? undefined}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            {codeBadge ? (
              <Badge variant="outline" className="font-mono text-xs">
                {codeBadge}
              </Badge>
            ) : null}
            <StatusBadge status={statusKey} />
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && editHref && !isArchived ? (
              <Link
                href={editHref}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Edit3 className="size-3.5" aria-hidden="true" />
                Edit
              </Link>
            ) : null}
            {canArchive ? (
              <Button
                type="button"
                variant={isArchived ? "default" : "destructive"}
                size="sm"
                onClick={onOpenArchiveDialog}
              >
                {isArchived ? (
                  <>
                    <ArchiveRestore className="size-3.5" aria-hidden="true" />
                    Restore
                  </>
                ) : (
                  <>
                    <Archive className="size-3.5" aria-hidden="true" />
                    Archive
                  </>
                )}
              </Button>
            ) : null}
          </div>
        }
      />

      {isArchived ? (
        <div
          role="status"
          className="border-border bg-muted/40 flex flex-col gap-2 rounded-xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-muted-foreground">
            This record is archived and hidden from default operational views.{" "}
            {canArchive
              ? "Restore it to re-enable editing."
              : "Contact a Manager, Admin, or Owner to restore it."}
          </p>
        </div>
      ) : null}

      {notice ? (
        <div
          role="alert"
          className={
            notice.type === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive rounded-xl border px-4 py-2.5 text-sm"
              : "rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300"
          }
        >
          {notice.text}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">{children}</div>
        {aside ? <div className="space-y-6">{aside}</div> : null}
      </div>
    </div>
  );
}

export function DetailFieldList({
  items,
}: {
  items: Array<{ label: string; value: React.ReactNode }>;
}) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="space-y-1">
          <dt className="text-muted-foreground text-xs font-medium">{item.label}</dt>
          <dd className="text-foreground text-sm wrap-break-word">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AddressBookCard({
  addresses,
  emptyDescription = "No addresses have been saved for this record yet.",
}: {
  addresses: AddressDTO[];
  emptyDescription?: string;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Addresses</CardTitle>
            <CardDescription>
              Registered billing, shipping, and site locations.
            </CardDescription>
          </div>
          <Badge variant="outline">{addresses.length}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        {addresses.length === 0 ? (
          <EmptyState
            compact
            icon={<MapPin className="size-4" aria-hidden="true" />}
            title="No addresses recorded"
            description={emptyDescription}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {addresses.map((address) => (
              <div key={address.id} className="space-y-1.5 rounded-lg border p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-foreground font-medium">
                    {address.label || address.type}
                  </span>
                  <div className="flex items-center gap-1">
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                      {address.type}
                    </Badge>
                    {address.isDefault ? (
                      <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                        Default
                      </Badge>
                    ) : null}
                  </div>
                </div>
                {address.attention ? (
                  <p className="text-muted-foreground">Attn: {address.attention}</p>
                ) : null}
                <p className="text-foreground">{address.addressLine1}</p>
                {address.addressLine2 ? (
                  <p className="text-foreground">{address.addressLine2}</p>
                ) : null}
                <p className="text-muted-foreground">
                  {[address.city, address.state, address.postalCode]
                    .filter(Boolean)
                    .join(", ")}
                </p>
                <p className="text-muted-foreground">{address.country}</p>
                {address.phone ? (
                  <p className="text-muted-foreground pt-0.5">Tel: {address.phone}</p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function AuditHistoryCard({ auditLogs }: { auditLogs: EntityAuditEventDTO[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Recent Activity</CardTitle>
        <CardDescription>
          Server-recorded changes in PostgreSQL audit logs.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {auditLogs.length === 0 ? (
          <p className="text-muted-foreground text-xs">No audit entries recorded yet.</p>
        ) : (
          <ul className="space-y-3">
            {auditLogs.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-col gap-0.5 border-b pb-2.5 text-xs last:border-none last:pb-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-foreground font-medium">{entry.action}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatShortDate(entry.createdAt)}
                  </span>
                </div>
                <span className="text-muted-foreground">
                  By {entry.actorName || entry.actorEmail || "System"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

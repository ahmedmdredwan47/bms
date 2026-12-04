"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Edit3, Plus, ShieldCheck, Warehouse } from "lucide-react";
import { InventorySubnav } from "@/components/modules/inventory/inventory-subnav";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { PageHeader } from "@/components/shared/page-header";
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
import { Input } from "@/components/ui/input";
import { formatCurrency, formatNumber, formatQuantity } from "@/lib/format";
import type { WarehouseInventorySummaryDTO } from "@/services/inventory.service";
import {
  createBranchSchema,
  updateBranchSchema,
  type CreateBranchInput,
  type UpdateBranchInput,
} from "@/validation/company.schema";

export interface WarehousesViewProps {
  companyId: string;
  companyName: string;
  companyCurrency: string;
  allowNegativeStock: boolean;
  warehouses: WarehouseInventorySummaryDTO[];
  alertCount: number;
  canManageBranches: boolean;
  canUpdateCompany: boolean;
}

export function WarehousesView({
  companyId,
  companyName,
  companyCurrency,
  allowNegativeStock,
  warehouses,
  alertCount,
  canManageBranches,
  canUpdateCompany,
}: WarehousesViewProps) {
  const router = useRouter();
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [negativeAllowed, setNegativeAllowed] = React.useState(allowNegativeStock);
  const [savingPolicy, setSavingPolicy] = React.useState(false);

  const [addOpen, setAddOpen] = React.useState(false);
  const [editingWarehouse, setEditingWarehouse] =
    React.useState<WarehouseInventorySummaryDTO | null>(null);

  const addForm = useForm<CreateBranchInput>({
    resolver: zodResolver(createBranchSchema),
    defaultValues: {
      name: "",
      code: "",
      city: "",
      country: "",
      isHeadquarters: false,
      isWarehouse: true,
    },
  });

  const editForm = useForm<UpdateBranchInput>({
    resolver: zodResolver(updateBranchSchema),
    values: editingWarehouse
      ? {
          name: editingWarehouse.name,
          code: editingWarehouse.code,
          city: editingWarehouse.city ?? "",
          country: editingWarehouse.country ?? "",
          isHeadquarters: editingWarehouse.isHeadquarters,
          isWarehouse: editingWarehouse.isWarehouse,
          isActive: editingWarehouse.isActive,
        }
      : undefined,
  });

  async function handleToggleNegativeStock(nextValue: boolean) {
    setNotice(null);
    setSavingPolicy(true);
    try {
      const response = await fetch(`/api/inventory/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowNegativeStock: nextValue }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        allowNegativeStock?: boolean;
      };
      if (!response.ok) {
        setNotice({
          type: "error",
          text: payload.error || "Unable to update inventory policy.",
        });
        return;
      }
      setNegativeAllowed(Boolean(payload.allowNegativeStock));
      setNotice({
        type: "success",
        text: payload.allowNegativeStock
          ? "Negative stock balances are now allowed for this company."
          : "Negative stock balances are now strictly blocked.",
      });
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Failed to save inventory policy." });
    } finally {
      setSavingPolicy(false);
    }
  }

  async function onCreateWarehouse(values: CreateBranchInput) {
    setNotice(null);
    const response = await fetch(`/api/companies/${companyId}/branches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      setNotice({ type: "error", text: payload.error || "Unable to create warehouse." });
      return;
    }
    addForm.reset();
    setAddOpen(false);
    setNotice({ type: "success", text: "Warehouse branch created." });
    router.refresh();
  }

  async function onUpdateWarehouse(values: UpdateBranchInput) {
    if (!editingWarehouse) return;
    setNotice(null);
    const response = await fetch(
      `/api/companies/${companyId}/branches/${editingWarehouse.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      }
    );
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      setNotice({ type: "error", text: payload.error || "Unable to update warehouse." });
      return;
    }
    setEditingWarehouse(null);
    setNotice({ type: "success", text: "Warehouse branch updated." });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${companyName} · Locations & Governance`}
        title="Warehouses & Stock Policy"
        description="Manage multi-branch warehouse locations, inspect per-location valuations, and govern negative stock rules."
        badge={<StatusBadge status="live_database" />}
        actions={
          canManageBranches ? (
            <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="size-3.5" aria-hidden="true" />
              Add Warehouse
            </Button>
          ) : null
        }
      />

      <InventorySubnav alertCount={alertCount} />

      {notice ? (
        <div
          role="alert"
          className={
            notice.type === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-sm"
              : "rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
          }
        >
          {notice.text}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="size-4" aria-hidden="true" />
                Company Negative Stock Policy
              </CardTitle>
              <CardDescription>
                Enforced transactionally on every stock adjustment and transfer in{" "}
                {companyName}.
              </CardDescription>
            </div>
            <Badge variant={negativeAllowed ? "secondary" : "outline"}>
              {negativeAllowed ? "Negative Stock Allowed" : "Negative Stock Blocked"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground max-w-2xl text-xs">
            {negativeAllowed
              ? "Adjustments and transfers can temporarily draw warehouse quantities below zero."
              : "Any stock decrease or transfer exceeding available warehouse stock is rejected atomically."}
          </p>
          {canUpdateCompany ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={savingPolicy}
              onClick={() => void handleToggleNegativeStock(!negativeAllowed)}
            >
              {savingPolicy
                ? "Updating..."
                : negativeAllowed
                  ? "Block Negative Stock"
                  : "Allow Negative Stock"}
            </Button>
          ) : (
            <span className="text-muted-foreground text-xs">
              Owner/Admin required to modify
            </span>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {warehouses.map((wh) => (
          <Card key={wh.id} className="flex flex-col justify-between">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Warehouse
                      className="text-muted-foreground size-4"
                      aria-hidden="true"
                    />
                    <CardTitle className="text-base">{wh.name}</CardTitle>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {wh.code}
                    </Badge>
                    {wh.isHeadquarters ? (
                      <Badge variant="secondary" className="text-[11px]">
                        HQ
                      </Badge>
                    ) : null}
                    <Badge variant="outline" className="text-[11px]">
                      {wh.isWarehouse ? "Warehouse" : "Office only"}
                    </Badge>
                    <StatusBadge status={wh.isActive ? "active" : "inactive"} />
                  </div>
                </div>
                {canManageBranches ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit warehouse ${wh.name}`}
                    onClick={() => setEditingWarehouse(wh)}
                  >
                    <Edit3 className="size-3.5" aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            </CardHeader>

            <CardContent className="space-y-3 text-xs">
              <p className="text-muted-foreground">
                {[wh.city, wh.country].filter(Boolean).join(", ") || "Location not set"}
              </p>
              <dl className="bg-muted/30 grid grid-cols-2 gap-2 rounded-lg border p-2.5">
                <div>
                  <dt className="text-muted-foreground">Valuation</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatCurrency(wh.totalValuation, {
                      currency: companyCurrency,
                      decimals: 2,
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Units On Hand</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatQuantity(wh.totalUnitsOnHand)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Tracked SKUs</dt>
                  <dd className="tabular-nums">{formatNumber(wh.skuCount)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Alerts</dt>
                  <dd className="tabular-nums">
                    {wh.lowStockCount + wh.outOfStockCount}
                  </dd>
                </div>
              </dl>
              {wh.isWarehouse && wh.isActive ? (
                <div className="flex gap-2">
                  <Link
                    href={`/inventory?warehouseId=${encodeURIComponent(wh.id)}`}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                      className: "flex-1",
                    })}
                  >
                    View Stock
                  </Link>
                  <Link
                    href={`/inventory/movements?warehouseId=${encodeURIComponent(wh.id)}`}
                    className={buttonVariants({
                      variant: "ghost",
                      size: "sm",
                      className: "flex-1",
                    })}
                  >
                    Movements
                  </Link>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>

      <FormDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add Warehouse / Branch"
        description={`Create a new stock-enabled warehouse location for ${companyName}.`}
      >
        <form
          onSubmit={addForm.handleSubmit(onCreateWarehouse)}
          className="space-y-4"
          noValidate
        >
          <div className="grid grid-cols-2 gap-3">
            <FormField
              id="wh-add-name"
              label="Warehouse name"
              required
              error={addForm.formState.errors.name?.message}
            >
              <Input
                id="wh-add-name"
                placeholder="West Distribution Hub"
                {...addForm.register("name")}
              />
            </FormField>
            <FormField
              id="wh-add-code"
              label="Code"
              required
              error={addForm.formState.errors.code?.message}
            >
              <Input
                id="wh-add-code"
                placeholder="WEST-01"
                {...addForm.register("code")}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField id="wh-add-city" label="City">
              <Input id="wh-add-city" {...addForm.register("city")} />
            </FormField>
            <FormField id="wh-add-country" label="Country">
              <Input id="wh-add-country" {...addForm.register("country")} />
            </FormField>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              className="accent-primary size-4 rounded"
              {...addForm.register("isWarehouse")}
            />
            <span>Enable as inventory warehouse</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={addForm.formState.isSubmitting}>
              Create warehouse
            </Button>
          </div>
        </form>
      </FormDialog>

      <FormDialog
        open={Boolean(editingWarehouse)}
        onOpenChange={(open) => {
          if (!open) setEditingWarehouse(null);
        }}
        title="Edit Warehouse / Branch"
        description={editingWarehouse ? `Update ${editingWarehouse.name}` : undefined}
      >
        <form
          onSubmit={editForm.handleSubmit(onUpdateWarehouse)}
          className="space-y-4"
          noValidate
        >
          <div className="grid grid-cols-2 gap-3">
            <FormField
              id="wh-edit-name"
              label="Warehouse name"
              required
              error={editForm.formState.errors.name?.message}
            >
              <Input id="wh-edit-name" {...editForm.register("name")} />
            </FormField>
            <FormField
              id="wh-edit-code"
              label="Code"
              required
              error={editForm.formState.errors.code?.message}
            >
              <Input id="wh-edit-code" {...editForm.register("code")} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField id="wh-edit-city" label="City">
              <Input id="wh-edit-city" {...editForm.register("city")} />
            </FormField>
            <FormField id="wh-edit-country" label="Country">
              <Input id="wh-edit-country" {...editForm.register("country")} />
            </FormField>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="accent-primary size-4 rounded"
                {...editForm.register("isWarehouse")}
              />
              <span>Inventory warehouse enabled</span>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="accent-primary size-4 rounded"
                {...editForm.register("isActive")}
              />
              <span>Branch is active</span>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingWarehouse(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={editForm.formState.isSubmitting}>
              Save changes
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}

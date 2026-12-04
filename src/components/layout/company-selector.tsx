"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Check, ChevronsUpDown, GitBranch, Plus } from "lucide-react";
import { useCompany } from "@/components/layout/company-context";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  createWorkspaceSchema,
  type CreateWorkspaceInput,
} from "@/validation/business.schema";

export function CompanySelector() {
  const {
    isLiveWorkspace,
    isSwitching,
    liveCompanies,
    activeLiveCompany,
    activeBranch,
    datasets,
    activeCompanyId,
    activeDataset,
    setActiveCompanyId,
    setActiveBranchId,
    createWorkspace,
  } = useCompany();
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateWorkspaceInput>({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: {
      name: "",
      industry: "Wholesale & Distribution",
      memberCount: 5,
    },
  });

  function onCreateWorkspace(values: CreateWorkspaceInput) {
    createWorkspace(values);
    reset();
    setDialogOpen(false);
  }

  if (isLiveWorkspace && activeLiveCompany) {
    const activeBranches = activeLiveCompany.branches.filter((branch) => branch.isActive);

    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSwitching}
              aria-label="Select company workspace"
              className="h-9 max-w-68 justify-between gap-2 px-2.5 sm:max-w-80"
            />
          }
        >
          <span className="flex min-w-0 items-center gap-2">
            {activeLiveCompany.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={activeLiveCompany.logoUrl}
                alt={activeLiveCompany.name}
                className="size-5.5 shrink-0 rounded-md object-cover"
              />
            ) : (
              <span className="bg-primary/10 text-primary flex size-5.5 shrink-0 items-center justify-center rounded-md">
                <Building2 className="size-3.5" aria-hidden="true" />
              </span>
            )}
            <span className="truncate text-left font-medium">
              {activeLiveCompany.name}
            </span>
            {activeBranch ? (
              <Badge
                variant="secondary"
                className="hidden h-4.5 px-1.5 font-mono text-[10px] sm:inline-flex"
              >
                {activeBranch.code}
              </Badge>
            ) : null}
          </span>
          <ChevronsUpDown
            className="text-muted-foreground size-3.5 shrink-0"
            aria-hidden="true"
          />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start" className="w-80">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-center justify-between">
              <span>Companies ({liveCompanies.length})</span>
              <span className="text-[11px] font-normal">Tenant isolated</span>
            </DropdownMenuLabel>
            {liveCompanies.map((company) => {
              const isSelected = company.id === activeLiveCompany.id;
              const roleStatus = company.role.toLowerCase() as
                "owner" | "admin" | "manager" | "staff";
              return (
                <DropdownMenuItem
                  key={company.id}
                  onClick={() => setActiveCompanyId(company.id)}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{company.name}</span>
                      <StatusBadge
                        status={roleStatus}
                        className="h-4 px-1.5 text-[10px]"
                      />
                    </div>
                    <p className="text-muted-foreground truncate text-xs">
                      {company.currency} · {company.timezone} · {company.memberCount}{" "}
                      {company.memberCount === 1 ? "member" : "members"}
                    </p>
                  </div>
                  {isSelected ? (
                    <Check className="text-primary size-4 shrink-0" aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>

          {activeBranches.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="flex items-center gap-1.5">
                  <GitBranch className="size-3" aria-hidden="true" />
                  <span>Active Branch</span>
                </DropdownMenuLabel>
                {activeBranches.map((branch) => {
                  const isBranchSelected = branch.id === activeBranch?.id;
                  return (
                    <DropdownMenuItem
                      key={branch.id}
                      onClick={() => void setActiveBranchId(branch.id)}
                      className="flex items-center justify-between gap-2 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="truncate text-xs font-medium">
                          {branch.name}
                        </span>
                        <span className="text-muted-foreground ml-1.5 font-mono text-[10px]">
                          {branch.code}
                        </span>
                      </div>
                      {isBranchSelected ? (
                        <Check
                          className="text-primary size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      ) : null}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuGroup>
            </>
          ) : null}

          <DropdownMenuSeparator />

          <DropdownMenuItem
            render={<Link href="/onboarding?mode=new" />}
            className="text-primary font-medium"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Create new company</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Select company workspace"
              className="h-9 max-w-60 justify-between gap-2 px-2.5 sm:max-w-72"
            />
          }
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="bg-primary/10 text-primary flex size-5.5 shrink-0 items-center justify-center rounded-md">
              <Building2 className="size-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-left font-medium">
              {activeDataset.company.name}
            </span>
          </span>
          <ChevronsUpDown
            className="text-muted-foreground size-3.5 shrink-0"
            aria-hidden="true"
          />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-center justify-between">
              <span>Workspaces</span>
              <span className="text-[11px] font-normal">Sample preview</span>
            </DropdownMenuLabel>
            {datasets.map((dataset) => {
              const isSelected = dataset.company.id === activeCompanyId;
              return (
                <DropdownMenuItem
                  key={dataset.company.id}
                  onClick={() => setActiveCompanyId(dataset.company.id)}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{dataset.company.name}</span>
                      {dataset.company.isEmptyWorkspace ? (
                        <Badge variant="outline" className="h-4 px-1 text-[10px]">
                          Empty
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-muted-foreground truncate text-xs">
                      {dataset.company.industry} · {dataset.company.memberCount} users
                    </p>
                  </div>
                  {isSelected ? (
                    <Check className="text-primary size-4 shrink-0" aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={() => setDialogOpen(true)}
            className="text-primary font-medium"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>New preview workspace</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Create preview workspace"
        description="Add a sample business entity to inspect empty-state onboarding and workspace switching. Changes stay in your browser preview session."
      >
        <form onSubmit={handleSubmit(onCreateWorkspace)} className="space-y-4" noValidate>
          <FormField
            id="workspace-name"
            label="Company name"
            required
            error={errors.name?.message}
          >
            <Input
              id="workspace-name"
              placeholder="e.g. Summit Logistics Inc."
              aria-invalid={Boolean(errors.name)}
              {...register("name")}
            />
          </FormField>

          <FormField
            id="workspace-industry"
            label="Industry"
            required
            error={errors.industry?.message}
          >
            <Input
              id="workspace-industry"
              placeholder="e.g. Wholesale & Distribution"
              aria-invalid={Boolean(errors.industry)}
              {...register("industry")}
            />
          </FormField>

          <FormField
            id="workspace-members"
            label="Team size"
            required
            error={errors.memberCount?.message}
          >
            <Input
              id="workspace-members"
              type="number"
              min={1}
              aria-invalid={Boolean(errors.memberCount)}
              {...register("memberCount", { valueAsNumber: true })}
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              Create workspace
            </Button>
          </div>
        </form>
      </FormDialog>
    </>
  );
}

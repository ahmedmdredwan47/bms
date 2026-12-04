"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2,
  Copy,
  Edit3,
  GitBranch,
  History,
  Loader2,
  Plus,
  Save,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useCompany } from "@/components/layout/company-context";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BranchSummaryDTO, CompanySummaryDTO } from "@/lib/auth/tenant";
import { formatShortDate } from "@/lib/format";
import {
  canManageCompanyMember,
  COMPANY_ROLE_METADATA,
  COMPANY_ROLES,
  getAssignableRoles,
  hasCompanyPermission,
  type CompanyRole,
} from "@/lib/rbac";
import type {
  AuditLogDTO,
  CompanyInvitationDTO,
  CompanyMemberDTO,
} from "@/services/company.service";
import {
  COMMON_TIMEZONES,
  createBranchSchema,
  inviteMemberSchema,
  SUPPORTED_CURRENCIES,
  updateBranchSchema,
  updateCompanyProfileSchema,
  type CreateBranchInput,
  type InviteMemberInput,
  type UpdateBranchInput,
  type UpdateCompanyProfileInput,
} from "@/validation/company.schema";

const CURRENCY_ITEMS = Object.fromEntries(
  SUPPORTED_CURRENCIES.map((c) => [c.code, c.label])
);
const TIMEZONE_ITEMS = Object.fromEntries(COMMON_TIMEZONES.map((tz) => [tz, tz]));
const FISCAL_MONTH_ITEMS: Record<string, string> = {
  "1": "January",
  "2": "February",
  "3": "March",
  "4": "April",
  "5": "May",
  "6": "June",
  "7": "July",
  "8": "August",
  "9": "September",
  "10": "October",
  "11": "November",
  "12": "December",
};

export interface SettingsViewProps {
  systemStatusSlot: React.ReactNode;
  liveCompany?: CompanySummaryDTO;
  currentUserId?: string;
  members?: CompanyMemberDTO[];
  invitations?: CompanyInvitationDTO[];
  auditLogs?: AuditLogDTO[];
}

export function SettingsView({
  systemStatusSlot,
  liveCompany,
  currentUserId,
  members: initialMembers = [],
  invitations: initialInvitations = [],
  auditLogs = [],
}: SettingsViewProps) {
  const router = useRouter();
  const { activeDataset } = useCompany();

  const [companyNotice, setCompanyNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [branchNotice, setBranchNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [teamNotice, setTeamNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [membersState, setMembersState] = React.useState<{
    source: CompanyMemberDTO[];
    items: CompanyMemberDTO[];
  }>({
    source: initialMembers,
    items: initialMembers,
  });
  const [invitationsState, setInvitationsState] = React.useState<{
    source: CompanyInvitationDTO[];
    items: CompanyInvitationDTO[];
  }>({
    source: initialInvitations,
    items: initialInvitations,
  });
  const members =
    membersState.source === initialMembers ? membersState.items : initialMembers;
  const invitations =
    invitationsState.source === initialInvitations
      ? invitationsState.items
      : initialInvitations;
  const [generatedInviteLink, setGeneratedInviteLink] = React.useState<string | null>(
    null
  );

  const [addBranchOpen, setAddBranchOpen] = React.useState(false);
  const [editingBranch, setEditingBranch] = React.useState<BranchSummaryDTO | null>(null);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [editingMember, setEditingMember] = React.useState<CompanyMemberDTO | null>(null);
  const [memberRoleDraft, setMemberRoleDraft] = React.useState<CompanyRole>("STAFF");
  const [memberStatusDraft, setMemberStatusDraft] = React.useState<
    "ACTIVE" | "SUSPENDED"
  >("ACTIVE");
  const [memberJobTitleDraft, setMemberJobTitleDraft] = React.useState("");
  const [memberAllBranchesDraft, setMemberAllBranchesDraft] = React.useState(true);
  const [memberDefaultBranchDraft, setMemberDefaultBranchDraft] = React.useState("");
  const [memberBranchIdsDraft, setMemberBranchIdsDraft] = React.useState<string[]>([]);
  const [savingMember, setSavingMember] = React.useState(false);

  const role = liveCompany?.role ?? "STAFF";
  const canUpdateCompany = liveCompany
    ? hasCompanyPermission(role, "company:update")
    : false;
  const canManageBranches = liveCompany
    ? hasCompanyPermission(role, "branch:create")
    : false;
  const canViewMembers = liveCompany ? hasCompanyPermission(role, "member:read") : false;
  const canInviteMembers = liveCompany
    ? hasCompanyPermission(role, "member:invite")
    : false;
  const canManageMembers = liveCompany
    ? hasCompanyPermission(role, "member:update_role")
    : false;
  const canViewAuditLogs = liveCompany ? hasCompanyPermission(role, "audit:read") : false;
  const assignableRoles = getAssignableRoles(role);

  const companyForm = useForm<UpdateCompanyProfileInput>({
    resolver: zodResolver(updateCompanyProfileSchema),
    values: liveCompany
      ? {
          name: liveCompany.name,
          legalName: liveCompany.legalName ?? "",
          industry: liveCompany.industry ?? "",
          logoUrl: liveCompany.logoUrl ?? "",
          email: liveCompany.email ?? "",
          phone: liveCompany.phone ?? "",
          website: liveCompany.website ?? "",
          taxId: liveCompany.taxId ?? "",
          addressLine1: liveCompany.addressLine1 ?? "",
          addressLine2: liveCompany.addressLine2 ?? "",
          city: liveCompany.city ?? "",
          state: liveCompany.state ?? "",
          postalCode: liveCompany.postalCode ?? "",
          country: liveCompany.country ?? "",
          currency: liveCompany.currency,
          timezone: COMMON_TIMEZONES.includes(
            liveCompany.timezone as (typeof COMMON_TIMEZONES)[number]
          )
            ? liveCompany.timezone
            : "UTC",
          fiscalYearStartMonth: liveCompany.fiscalYearStartMonth,
          allowNegativeStock: liveCompany.allowNegativeStock ?? false,
        }
      : undefined,
  });

  const addBranchForm = useForm<CreateBranchInput>({
    resolver: zodResolver(createBranchSchema),
    defaultValues: {
      name: "",
      code: "",
      email: "",
      phone: "",
      addressLine1: "",
      addressLine2: "",
      city: "",
      state: "",
      postalCode: "",
      country: "",
      timezone: "",
      isHeadquarters: false,
      isWarehouse: true,
    },
  });

  const editBranchForm = useForm<UpdateBranchInput>({
    resolver: zodResolver(updateBranchSchema),
    values: editingBranch
      ? {
          name: editingBranch.name,
          code: editingBranch.code,
          email: editingBranch.email ?? "",
          phone: editingBranch.phone ?? "",
          addressLine1: editingBranch.addressLine1 ?? "",
          addressLine2: editingBranch.addressLine2 ?? "",
          city: editingBranch.city ?? "",
          state: editingBranch.state ?? "",
          postalCode: editingBranch.postalCode ?? "",
          country: editingBranch.country ?? "",
          timezone: editingBranch.timezone ?? "",
          isHeadquarters: editingBranch.isHeadquarters,
          isWarehouse: editingBranch.isWarehouse ?? true,
          isActive: editingBranch.isActive,
        }
      : undefined,
  });

  const inviteForm = useForm<InviteMemberInput>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: {
      email: "",
      role: assignableRoles.includes("STAFF") ? "STAFF" : (assignableRoles[0] ?? "STAFF"),
      defaultBranchId: liveCompany?.branches[0]?.id ?? "",
      allBranches: true,
    },
  });

  if (!liveCompany) {
    const { company } = activeDataset;
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Platform & Workspace"
          title="Settings & System Health"
          description="Live PostgreSQL diagnostics, Better Auth session state, and active workspace configuration."
          badge={<StatusBadge status="live_database" label="Live diagnostics" />}
        />
        <section aria-label="Live server diagnostics">{systemStatusSlot}</section>
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="text-muted-foreground size-4" aria-hidden="true" />
                <CardTitle>Active Workspace Profile</CardTitle>
              </div>
              <Badge variant="outline">Sample Preview Metadata</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="bg-muted/25 rounded-lg border p-3">
                <dt className="text-muted-foreground text-xs">Company name</dt>
                <dd className="text-foreground mt-1 font-medium">{company.name}</dd>
              </div>
              <div className="bg-muted/25 rounded-lg border p-3">
                <dt className="text-muted-foreground text-xs">Industry</dt>
                <dd className="text-foreground mt-1 font-medium">{company.industry}</dd>
              </div>
              <div className="bg-muted/25 rounded-lg border p-3">
                <dt className="text-muted-foreground text-xs">Plan &amp; Seats</dt>
                <dd className="text-foreground mt-1 font-medium">
                  {company.plan} · {company.memberCount} users
                </dd>
              </div>
              <div className="bg-muted/25 rounded-lg border p-3">
                <dt className="text-muted-foreground text-xs">Reporting Currency</dt>
                <dd className="text-foreground mt-1 font-medium">
                  {company.currency} ({company.fiscalQuarter})
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
    );
  }

  const companyId = liveCompany.id;
  const companyName = liveCompany.name;
  const roleBadgeKey = role.toLowerCase() as "owner" | "admin" | "manager" | "staff";
  const branchItems = Object.fromEntries(
    liveCompany.branches
      .filter((b) => b.isActive)
      .map((b) => [b.id, `${b.name} (${b.code})`])
  );

  async function onSaveCompanyProfile(values: UpdateCompanyProfileInput) {
    setCompanyNotice(null);
    try {
      const response = await fetch(`/api/companies/${companyId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setCompanyNotice({
          type: "error",
          text: payload.error || "Failed to update company settings.",
        });
        return;
      }
      setCompanyNotice({
        type: "success",
        text: "Company profile updated and persisted to PostgreSQL.",
      });
      router.refresh();
    } catch {
      setCompanyNotice({ type: "error", text: "Unable to save company settings." });
    }
  }

  async function onCreateBranch(values: CreateBranchInput) {
    setBranchNotice(null);
    try {
      const response = await fetch(`/api/companies/${companyId}/branches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setBranchNotice({
          type: "error",
          text: payload.error || "Unable to create branch.",
        });
        return;
      }
      addBranchForm.reset();
      setAddBranchOpen(false);
      setBranchNotice({ type: "success", text: "Branch created successfully." });
      router.refresh();
    } catch {
      setBranchNotice({ type: "error", text: "Failed to create branch." });
    }
  }

  async function onUpdateBranch(values: UpdateBranchInput) {
    if (!editingBranch) return;
    setBranchNotice(null);
    try {
      const response = await fetch(
        `/api/companies/${companyId}/branches/${editingBranch.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        }
      );
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setBranchNotice({
          type: "error",
          text: payload.error || "Unable to update branch.",
        });
        return;
      }
      setEditingBranch(null);
      setBranchNotice({ type: "success", text: "Branch updated successfully." });
      router.refresh();
    } catch {
      setBranchNotice({ type: "error", text: "Failed to update branch." });
    }
  }

  async function onInviteMember(values: InviteMemberInput) {
    setTeamNotice(null);
    setGeneratedInviteLink(null);
    try {
      const response = await fetch(`/api/companies/${companyId}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        invitation?: CompanyInvitationDTO;
        inviteToken?: string;
      };

      if (!response.ok || !payload.invitation) {
        setTeamNotice({
          type: "error",
          text: payload.error || "Unable to send invitation.",
        });
        return;
      }

      setInvitationsState({
        source: initialInvitations,
        items: [payload.invitation, ...invitations],
      });
      if (payload.inviteToken && typeof window !== "undefined") {
        const origin = window.location.origin;
        setGeneratedInviteLink(
          `${origin}/sign-up?invite=${encodeURIComponent(payload.inviteToken)}&email=${encodeURIComponent(payload.invitation.email)}`
        );
      }
      inviteForm.reset();
      setInviteOpen(false);
      setTeamNotice({
        type: "success",
        text: `Invitation created for ${payload.invitation.email}.`,
      });
    } catch {
      setTeamNotice({ type: "error", text: "Failed to create invitation." });
    }
  }

  async function handleRevokeInvitation(invitationId: string) {
    setTeamNotice(null);
    const response = await fetch(
      `/api/companies/${companyId}/invitations/${invitationId}`,
      { method: "DELETE" }
    );
    if (response.ok) {
      setInvitationsState({
        source: initialInvitations,
        items: invitations.filter((item) => item.id !== invitationId),
      });
      setTeamNotice({ type: "success", text: "Invitation revoked." });
    }
  }

  function openEditMemberDialog(member: CompanyMemberDTO) {
    setEditingMember(member);
    setMemberRoleDraft(member.role);
    setMemberStatusDraft(member.status);
    setMemberJobTitleDraft(member.jobTitle ?? "");
    setMemberAllBranchesDraft(member.allBranches);
    setMemberDefaultBranchDraft(member.defaultBranchId ?? "");
    setMemberBranchIdsDraft(member.assignedBranchIds);
  }

  async function handleSaveMemberChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMember) return;
    setTeamNotice(null);
    setSavingMember(true);

    try {
      const response = await fetch(
        `/api/companies/${companyId}/members/${editingMember.membershipId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role: memberRoleDraft,
            status: memberStatusDraft,
            jobTitle: memberJobTitleDraft,
            allBranches: memberAllBranchesDraft,
            defaultBranchId: memberDefaultBranchDraft || null,
            branchIds: memberAllBranchesDraft ? [] : memberBranchIdsDraft,
          }),
        }
      );

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setTeamNotice({
          type: "error",
          text: payload.error || "Unable to update team member.",
        });
        return;
      }

      setEditingMember(null);
      setTeamNotice({ type: "success", text: "Member access updated." });
      router.refresh();
    } finally {
      setSavingMember(false);
    }
  }

  async function handleRemoveMember(member: CompanyMemberDTO) {
    setTeamNotice(null);
    const response = await fetch(
      `/api/companies/${companyId}/members/${member.membershipId}`,
      { method: "DELETE" }
    );
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      setTeamNotice({
        type: "error",
        text: payload.error || "Unable to remove member.",
      });
      return;
    }

    setMembersState({
      source: initialMembers,
      items: members.filter((m) => m.membershipId !== member.membershipId),
    });
    setTeamNotice({
      type: "success",
      text: `${member.name} was removed from ${companyName}.`,
    });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${liveCompany.name} · Administration`}
        title="Company Settings & Governance"
        description="Configure company profile, multi-branch operations, role-based access control, and platform readiness."
        badge={<StatusBadge status={roleBadgeKey} />}
      />

      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="profile">Company Profile</TabsTrigger>
          <TabsTrigger value="branches">
            Branches ({liveCompany.branches.length})
          </TabsTrigger>
          <TabsTrigger value="team">Team &amp; Roles</TabsTrigger>
          <TabsTrigger value="system">System &amp; Audit</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  {liveCompany.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={liveCompany.logoUrl}
                      alt={liveCompany.name}
                      className="size-10 rounded-lg border object-cover"
                    />
                  ) : (
                    <span className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-lg">
                      <Building2 className="size-5" />
                    </span>
                  )}
                  <div>
                    <CardTitle>{liveCompany.name}</CardTitle>
                    <CardDescription>
                      Workspace slug:{" "}
                      <span className="font-mono">{liveCompany.slug}</span> ·{" "}
                      {liveCompany.currency} · {liveCompany.timezone}
                    </CardDescription>
                  </div>
                </div>
                <StatusBadge
                  status={canUpdateCompany ? "live_database" : roleBadgeKey}
                  label={
                    canUpdateCompany ? "Editable (Admin/Owner)" : `Read-only (${role})`
                  }
                />
              </div>
            </CardHeader>

            <CardContent>
              <form
                onSubmit={companyForm.handleSubmit(onSaveCompanyProfile)}
                className="space-y-5"
                noValidate
              >
                {companyNotice ? (
                  <div
                    role="alert"
                    className={
                      companyNotice.type === "error"
                        ? "border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-sm"
                        : "rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
                    }
                  >
                    {companyNotice.text}
                  </div>
                ) : null}

                {!canUpdateCompany ? (
                  <p className="bg-muted/40 text-muted-foreground rounded-lg border px-3 py-2 text-xs">
                    Only company Owners and Admins can update company profile settings.
                  </p>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="company-name"
                    label="Company name"
                    required
                    error={companyForm.formState.errors.name?.message}
                  >
                    <Input
                      id="company-name"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("name")}
                    />
                  </FormField>

                  <FormField
                    id="company-legal-name"
                    label="Legal entity name"
                    error={companyForm.formState.errors.legalName?.message}
                  >
                    <Input
                      id="company-legal-name"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("legalName")}
                    />
                  </FormField>

                  <FormField
                    id="company-industry"
                    label="Industry"
                    error={companyForm.formState.errors.industry?.message}
                  >
                    <Input
                      id="company-industry"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("industry")}
                    />
                  </FormField>

                  <FormField
                    id="company-logo"
                    label="Logo URL"
                    error={companyForm.formState.errors.logoUrl?.message}
                  >
                    <Input
                      id="company-logo"
                      placeholder="https://example.com/logo.png"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("logoUrl")}
                    />
                  </FormField>

                  <FormField
                    id="company-email"
                    label="Business email"
                    error={companyForm.formState.errors.email?.message}
                  >
                    <Input
                      id="company-email"
                      type="email"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("email")}
                    />
                  </FormField>

                  <FormField
                    id="company-phone"
                    label="Phone"
                    error={companyForm.formState.errors.phone?.message}
                  >
                    <Input
                      id="company-phone"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("phone")}
                    />
                  </FormField>

                  <FormField
                    id="company-website"
                    label="Website"
                    error={companyForm.formState.errors.website?.message}
                  >
                    <Input
                      id="company-website"
                      placeholder="https://company.example.com"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("website")}
                    />
                  </FormField>

                  <FormField
                    id="company-tax-id"
                    label="Tax / Registration ID"
                    error={companyForm.formState.errors.taxId?.message}
                  >
                    <Input
                      id="company-tax-id"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("taxId")}
                    />
                  </FormField>
                </div>

                <div className="grid gap-4 border-t pt-4 sm:grid-cols-3">
                  <FormField
                    id="company-currency"
                    label="Currency"
                    required
                    error={companyForm.formState.errors.currency?.message}
                  >
                    <Controller
                      name="currency"
                      control={companyForm.control}
                      render={({ field }) => (
                        <Select
                          value={field.value}
                          items={CURRENCY_ITEMS}
                          disabled={!canUpdateCompany}
                          onValueChange={(val) => val && field.onChange(val)}
                        >
                          <SelectTrigger id="company-currency" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {SUPPORTED_CURRENCIES.map((currency) => (
                              <SelectItem key={currency.code} value={currency.code}>
                                {currency.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>

                  <FormField
                    id="company-timezone"
                    label="Timezone"
                    required
                    error={companyForm.formState.errors.timezone?.message}
                  >
                    <Controller
                      name="timezone"
                      control={companyForm.control}
                      render={({ field }) => (
                        <Select
                          value={field.value}
                          items={TIMEZONE_ITEMS}
                          disabled={!canUpdateCompany}
                          onValueChange={(val) => val && field.onChange(val)}
                        >
                          <SelectTrigger id="company-timezone" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {COMMON_TIMEZONES.map((tz) => (
                              <SelectItem key={tz} value={tz}>
                                {tz}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>

                  <FormField
                    id="company-fiscal"
                    label="Fiscal year start"
                    required
                    error={companyForm.formState.errors.fiscalYearStartMonth?.message}
                  >
                    <Controller
                      name="fiscalYearStartMonth"
                      control={companyForm.control}
                      render={({ field }) => (
                        <Select
                          value={String(field.value ?? 1)}
                          items={FISCAL_MONTH_ITEMS}
                          disabled={!canUpdateCompany}
                          onValueChange={(val) => val && field.onChange(Number(val))}
                        >
                          <SelectTrigger id="company-fiscal" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(FISCAL_MONTH_ITEMS).map(([num, label]) => (
                              <SelectItem key={num} value={num}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>
                </div>

                <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                  <FormField
                    id="company-address1"
                    label="Address line 1"
                    error={companyForm.formState.errors.addressLine1?.message}
                  >
                    <Input
                      id="company-address1"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("addressLine1")}
                    />
                  </FormField>

                  <FormField
                    id="company-address2"
                    label="Address line 2"
                    error={companyForm.formState.errors.addressLine2?.message}
                  >
                    <Input
                      id="company-address2"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("addressLine2")}
                    />
                  </FormField>

                  <FormField
                    id="company-city"
                    label="City"
                    error={companyForm.formState.errors.city?.message}
                  >
                    <Input
                      id="company-city"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("city")}
                    />
                  </FormField>

                  <FormField
                    id="company-state"
                    label="State / Province"
                    error={companyForm.formState.errors.state?.message}
                  >
                    <Input
                      id="company-state"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("state")}
                    />
                  </FormField>

                  <FormField
                    id="company-postal"
                    label="Postal code"
                    error={companyForm.formState.errors.postalCode?.message}
                  >
                    <Input
                      id="company-postal"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("postalCode")}
                    />
                  </FormField>

                  <FormField
                    id="company-country"
                    label="Country"
                    error={companyForm.formState.errors.country?.message}
                  >
                    <Input
                      id="company-country"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("country")}
                    />
                  </FormField>
                </div>

                <div className="rounded-lg border p-3">
                  <label className="flex items-start gap-2.5 text-sm">
                    <input
                      type="checkbox"
                      className="accent-primary mt-0.5 size-4 rounded"
                      disabled={!canUpdateCompany}
                      {...companyForm.register("allowNegativeStock")}
                    />
                    <span className="space-y-0.5">
                      <span className="block font-medium">
                        Allow negative stock balances
                      </span>
                      <span className="text-muted-foreground block text-xs">
                        When disabled (recommended), stock adjustments and transfers
                        cannot drive warehouse stock below zero.
                      </span>
                    </span>
                  </label>
                </div>

                {canUpdateCompany ? (
                  <div className="flex justify-end pt-2">
                    <Button type="submit" disabled={companyForm.formState.isSubmitting}>
                      {companyForm.formState.isSubmitting ? (
                        <>
                          <Loader2 className="animate-spin" />
                          Saving company...
                        </>
                      ) : (
                        <>
                          <Save />
                          Save company profile
                        </>
                      )}
                    </Button>
                  </div>
                ) : null}
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="branches">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <GitBranch className="size-4" />
                  Company Branches
                </CardTitle>
                <CardDescription>
                  Locations, warehouses, and offices scoped strictly to {liveCompany.name}
                  .
                </CardDescription>
              </div>
              {canManageBranches ? (
                <Button type="button" size="sm" onClick={() => setAddBranchOpen(true)}>
                  <Plus className="size-3.5" />
                  Add branch
                </Button>
              ) : null}
            </CardHeader>

            <CardContent className="space-y-3">
              {branchNotice ? (
                <div
                  role="alert"
                  className={
                    branchNotice.type === "error"
                      ? "border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-sm"
                      : "rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
                  }
                >
                  {branchNotice.text}
                </div>
              ) : null}

              {liveCompany.branches.map((branch) => (
                <div
                  key={branch.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{branch.name}</span>
                      <Badge variant="outline" className="font-mono text-xs">
                        {branch.code}
                      </Badge>
                      {branch.isHeadquarters ? (
                        <Badge variant="secondary">Headquarters</Badge>
                      ) : null}
                      {branch.isWarehouse !== false ? (
                        <Badge variant="outline">Warehouse</Badge>
                      ) : null}
                      <StatusBadge status={branch.isActive ? "active" : "inactive"} />
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {[branch.addressLine1, branch.city, branch.state, branch.country]
                        .filter(Boolean)
                        .join(", ") || "No branch address set"}
                      {" · "}
                      Timezone: {branch.timezone || liveCompany.timezone}
                    </p>
                  </div>
                  {canManageBranches ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingBranch(branch)}
                    >
                      <Edit3 className="size-3.5" />
                      Edit
                    </Button>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="team" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {COMPANY_ROLES.map((r) => {
              const meta = COMPANY_ROLE_METADATA[r];
              const isMine = r === role;
              return (
                <Card key={r} size="sm">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge
                        status={
                          r.toLowerCase() as "owner" | "admin" | "manager" | "staff"
                        }
                      />
                      {isMine ? <Badge variant="outline">Your role</Badge> : null}
                    </div>
                    <CardDescription className="text-xs">{meta.summary}</CardDescription>
                  </CardHeader>
                </Card>
              );
            })}
          </div>

          {canViewMembers ? (
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="size-4" />
                    Workspace Members ({members.length})
                  </CardTitle>
                  <CardDescription>
                    Manage company-level roles and branch permissions.
                  </CardDescription>
                </div>
                {canInviteMembers ? (
                  <Button type="button" size="sm" onClick={() => setInviteOpen(true)}>
                    <UserPlus className="size-3.5" />
                    Invite member
                  </Button>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-4">
                {teamNotice ? (
                  <div
                    role="alert"
                    className={
                      teamNotice.type === "error"
                        ? "border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-sm"
                        : "rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
                    }
                  >
                    {teamNotice.text}
                  </div>
                ) : null}

                {generatedInviteLink ? (
                  <div className="border-primary/30 bg-primary/5 space-y-2 rounded-lg border p-3">
                    <p className="text-xs font-medium">
                      One-time invitation link generated (copy and share securely):
                    </p>
                    <div className="flex items-center gap-2">
                      <Input
                        readOnly
                        value={generatedInviteLink}
                        className="font-mono text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void navigator.clipboard?.writeText(generatedInviteLink)
                        }
                      >
                        <Copy className="size-3.5" />
                        Copy
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2.5">
                  {members.map((member) => {
                    const memberRoleKey = member.role.toLowerCase() as
                      "owner" | "admin" | "manager" | "staff";
                    const canManageThisTarget =
                      canManageMembers && canManageCompanyMember(role, member.role);

                    return (
                      <div
                        key={member.membershipId}
                        className="flex flex-col justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{member.name}</span>
                            {member.userId === currentUserId ? (
                              <Badge variant="outline">You</Badge>
                            ) : null}
                            <StatusBadge status={memberRoleKey} />
                            <StatusBadge
                              status={member.status === "ACTIVE" ? "active" : "suspended"}
                            />
                          </div>
                          <p className="text-muted-foreground text-xs">
                            {member.email} ·{" "}
                            {member.allBranches ||
                            member.role === "OWNER" ||
                            member.role === "ADMIN"
                              ? "All branches"
                              : `${member.assignedBranchIds.length} assigned branch(es)`}
                            {" · "}Joined {formatShortDate(member.joinedAt)}
                          </p>
                        </div>

                        {canManageThisTarget ? (
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditMemberDialog(member)}
                            >
                              Manage role
                            </Button>
                            {member.userId !== currentUserId ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void handleRemoveMember(member)}
                              >
                                <Trash2 className="size-3.5" />
                                Remove
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                {invitations.length > 0 ? (
                  <div className="space-y-2 border-t pt-4">
                    <h3 className="text-sm font-semibold">Pending Invitations</h3>
                    {invitations.map((invite) => (
                      <div
                        key={invite.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs"
                      >
                        <div>
                          <span className="font-medium">{invite.email}</span> · Role:{" "}
                          {invite.role} · Expires {formatShortDate(invite.expiresAt)}
                        </div>
                        {canInviteMembers ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleRevokeInvitation(invite.id)}
                          >
                            Revoke
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Shield className="size-4" />
                  Role Access Notice
                </CardTitle>
                <CardDescription>
                  Your current role ({role}) does not include team directory management.
                  Contact a company Owner or Admin to request elevated permissions.
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="system" className="space-y-6">
          <section aria-label="Live server diagnostics">{systemStatusSlot}</section>

          {canViewAuditLogs ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="size-4" />
                  Company Security Audit Log
                </CardTitle>
                <CardDescription>
                  Recent membership, branch, and settings events scoped to{" "}
                  {liveCompany.name}.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {auditLogs.length === 0 ? (
                  <p className="text-muted-foreground text-xs">
                    No audit events recorded yet for this company.
                  </p>
                ) : (
                  auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-medium">{log.action}</span>
                        {log.actorEmail ? (
                          <span className="text-muted-foreground">
                            {" "}
                            by {log.actorName || log.actorEmail}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-muted-foreground">
                        {formatShortDate(log.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>
      </Tabs>

      <FormDialog
        open={addBranchOpen}
        onOpenChange={setAddBranchOpen}
        title="Add company branch"
        description={`Create a new branch under ${liveCompany.name}.`}
      >
        <form
          onSubmit={addBranchForm.handleSubmit(onCreateBranch)}
          className="space-y-4"
          noValidate
        >
          <div className="grid grid-cols-2 gap-3">
            <FormField
              id="new-branch-name"
              label="Branch name"
              required
              error={addBranchForm.formState.errors.name?.message}
            >
              <Input
                id="new-branch-name"
                placeholder="West Distribution Hub"
                {...addBranchForm.register("name")}
              />
            </FormField>
            <FormField
              id="new-branch-code"
              label="Branch code"
              required
              error={addBranchForm.formState.errors.code?.message}
            >
              <Input
                id="new-branch-code"
                placeholder="WEST-01"
                {...addBranchForm.register("code")}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField id="new-branch-city" label="City">
              <Input id="new-branch-city" {...addBranchForm.register("city")} />
            </FormField>
            <FormField id="new-branch-country" label="Country">
              <Input id="new-branch-country" {...addBranchForm.register("country")} />
            </FormField>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="accent-primary size-4 rounded"
                {...addBranchForm.register("isHeadquarters")}
              />
              <span>Mark as primary headquarters branch</span>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="accent-primary size-4 rounded"
                {...addBranchForm.register("isWarehouse")}
              />
              <span>Enable as inventory warehouse / stock location</span>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddBranchOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={addBranchForm.formState.isSubmitting}>
              Create branch
            </Button>
          </div>
        </form>
      </FormDialog>

      <FormDialog
        open={Boolean(editingBranch)}
        onOpenChange={(open) => {
          if (!open) setEditingBranch(null);
        }}
        title="Edit branch"
        description={editingBranch ? `Update ${editingBranch.name}` : undefined}
      >
        <form
          onSubmit={editBranchForm.handleSubmit(onUpdateBranch)}
          className="space-y-4"
          noValidate
        >
          <div className="grid grid-cols-2 gap-3">
            <FormField
              id="edit-branch-name"
              label="Branch name"
              required
              error={editBranchForm.formState.errors.name?.message}
            >
              <Input id="edit-branch-name" {...editBranchForm.register("name")} />
            </FormField>
            <FormField
              id="edit-branch-code"
              label="Branch code"
              required
              error={editBranchForm.formState.errors.code?.message}
            >
              <Input id="edit-branch-code" {...editBranchForm.register("code")} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField id="edit-branch-city" label="City">
              <Input id="edit-branch-city" {...editBranchForm.register("city")} />
            </FormField>
            <FormField id="edit-branch-country" label="Country">
              <Input id="edit-branch-country" {...editBranchForm.register("country")} />
            </FormField>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="accent-primary size-4 rounded"
                {...editBranchForm.register("isHeadquarters")}
              />
              <span>Primary headquarters branch</span>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="accent-primary size-4 rounded"
                {...editBranchForm.register("isWarehouse")}
              />
              <span>Inventory warehouse / stock location</span>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="accent-primary size-4 rounded"
                {...editBranchForm.register("isActive")}
              />
              <span>Branch is active</span>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingBranch(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={editBranchForm.formState.isSubmitting}>
              Save branch
            </Button>
          </div>
        </form>
      </FormDialog>

      <FormDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        title="Invite team member"
        description={`Invite a user to ${liveCompany.name}. Only roles within your authorization level can be assigned.`}
      >
        <form
          onSubmit={inviteForm.handleSubmit(onInviteMember)}
          className="space-y-4"
          noValidate
        >
          <FormField
            id="invite-email"
            label="Work email"
            required
            error={inviteForm.formState.errors.email?.message}
          >
            <Input
              id="invite-email"
              type="email"
              placeholder="teammate@company.com"
              {...inviteForm.register("email")}
            />
          </FormField>

          <FormField id="invite-role" label="Company role" required>
            <Controller
              name="role"
              control={inviteForm.control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  items={Object.fromEntries(
                    assignableRoles.map((r) => [r, COMPANY_ROLE_METADATA[r].label])
                  )}
                  onValueChange={(val) => val && field.onChange(val)}
                >
                  <SelectTrigger id="invite-role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {assignableRoles.map((r) => (
                      <SelectItem key={r} value={r}>
                        {COMPANY_ROLE_METADATA[r].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>

          <FormField id="invite-branch" label="Default branch">
            <Controller
              name="defaultBranchId"
              control={inviteForm.control}
              render={({ field }) => (
                <Select
                  value={field.value ?? ""}
                  items={branchItems}
                  onValueChange={(val) => field.onChange(val ?? "")}
                >
                  <SelectTrigger id="invite-branch" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {liveCompany.branches
                      .filter((b) => b.isActive)
                      .map((branch) => (
                        <SelectItem key={branch.id} value={branch.id}>
                          {branch.name} ({branch.code})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              className="accent-primary size-4 rounded"
              {...inviteForm.register("allBranches")}
            />
            <span>Grant access to all company branches</span>
          </label>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={inviteForm.formState.isSubmitting}>
              Generate invitation
            </Button>
          </div>
        </form>
      </FormDialog>

      <FormDialog
        open={Boolean(editingMember)}
        onOpenChange={(open) => {
          if (!open) setEditingMember(null);
        }}
        title={editingMember ? `Manage ${editingMember.name}` : "Manage member"}
        description="Update company role, status, and branch access."
      >
        <form onSubmit={handleSaveMemberChanges} className="space-y-4">
          <FormField id="member-role-select" label="Role">
            <Select
              value={memberRoleDraft}
              items={Object.fromEntries(
                assignableRoles.map((r) => [r, COMPANY_ROLE_METADATA[r].label])
              )}
              onValueChange={(val) => val && setMemberRoleDraft(val as CompanyRole)}
            >
              <SelectTrigger id="member-role-select" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assignableRoles.map((r) => (
                  <SelectItem key={r} value={r}>
                    {COMPANY_ROLE_METADATA[r].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField id="member-status-select" label="Membership status">
            <Select
              value={memberStatusDraft}
              items={{ ACTIVE: "Active", SUSPENDED: "Suspended" }}
              onValueChange={(val) =>
                val && setMemberStatusDraft(val as "ACTIVE" | "SUSPENDED")
              }
            >
              <SelectTrigger id="member-status-select" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="SUSPENDED">Suspended</SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          <FormField id="member-job-title" label="Job title">
            <Input
              id="member-job-title"
              value={memberJobTitleDraft}
              onChange={(e) => setMemberJobTitleDraft(e.target.value)}
            />
          </FormField>

          <FormField id="member-default-branch" label="Default branch">
            <Select
              value={memberDefaultBranchDraft}
              items={branchItems}
              onValueChange={(val) => setMemberDefaultBranchDraft(val ?? "")}
            >
              <SelectTrigger id="member-default-branch" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {liveCompany.branches
                  .filter((b) => b.isActive)
                  .map((branch) => (
                    <SelectItem key={branch.id} value={branch.id}>
                      {branch.name} ({branch.code})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </FormField>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              className="accent-primary size-4 rounded"
              checked={memberAllBranchesDraft}
              onChange={(e) => setMemberAllBranchesDraft(e.target.checked)}
            />
            <span>Access all company branches</span>
          </label>

          {!memberAllBranchesDraft ? (
            <div className="space-y-1.5 rounded-lg border p-2.5">
              <p className="text-xs font-medium">Allowed branches</p>
              {liveCompany.branches.map((branch) => {
                const checked = memberBranchIdsDraft.includes(branch.id);
                return (
                  <label key={branch.id} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="accent-primary size-4 rounded"
                      checked={checked}
                      onChange={(e) => {
                        setMemberBranchIdsDraft((prev) =>
                          e.target.checked
                            ? [...prev, branch.id]
                            : prev.filter((id) => id !== branch.id)
                        );
                      }}
                    />
                    <span>
                      {branch.name} ({branch.code})
                    </span>
                  </label>
                );
              })}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingMember(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={savingMember}>
              {savingMember ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}

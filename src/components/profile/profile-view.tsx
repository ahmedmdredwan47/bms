"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2,
  KeyRound,
  Laptop,
  Loader2,
  Plus,
  Shield,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useCompany } from "@/components/layout/company-context";
import { FormField } from "@/components/shared/form-field";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CompanySummaryDTO } from "@/lib/auth/tenant";
import { formatShortDate, getInitials } from "@/lib/format";
import type { CompanyInvitationDTO } from "@/services/company.service";
import type { UserProfileDTO, UserSessionDTO } from "@/services/profile.service";
import {
  changePasswordSchema,
  updateProfileSchema,
  type ChangePasswordInput,
  type UpdateProfileInput,
} from "@/validation/auth.schema";
import { COMMON_TIMEZONES } from "@/validation/company.schema";

const TIMEZONE_ITEMS = Object.fromEntries(COMMON_TIMEZONES.map((tz) => [tz, tz]));

export interface ProfileViewProps {
  profile: UserProfileDTO;
  sessions: UserSessionDTO[];
  companies: CompanySummaryDTO[];
  pendingInvitations: CompanyInvitationDTO[];
}

export function ProfileView({
  profile,
  sessions: initialSessions,
  companies,
  pendingInvitations: initialInvites,
}: ProfileViewProps) {
  const router = useRouter();
  const { activeCompanyId, setActiveCompanyId } = useCompany();

  const [profileNotice, setProfileNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [passwordNotice, setPasswordNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [sessionNotice, setSessionNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [sessions, setSessions] = React.useState<UserSessionDTO[]>(initialSessions);
  const [pendingInvitations, setPendingInvitations] =
    React.useState<CompanyInvitationDTO[]>(initialInvites);
  const [busySessionId, setBusySessionId] = React.useState<string | null>(null);
  const [acceptingInviteId, setAcceptingInviteId] = React.useState<string | null>(null);

  const profileForm = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      name: profile.name,
      phone: profile.phone ?? "",
      jobTitle: profile.jobTitle ?? "",
      timezone: COMMON_TIMEZONES.includes(
        profile.timezone as (typeof COMMON_TIMEZONES)[number]
      )
        ? profile.timezone
        : "UTC",
      image: profile.image ?? "",
    },
  });

  const passwordForm = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmNewPassword: "",
      revokeOtherSessions: true,
    },
  });

  async function onSaveProfile(values: UpdateProfileInput) {
    setProfileNotice(null);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setProfileNotice({
          type: "error",
          text: payload.error || "Failed to update profile.",
        });
        return;
      }

      setProfileNotice({ type: "success", text: "Profile updated successfully." });
      router.refresh();
    } catch {
      setProfileNotice({ type: "error", text: "Unable to save profile." });
    }
  }

  async function onChangePassword(values: ChangePasswordInput) {
    setPasswordNotice(null);
    try {
      const response = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setPasswordNotice({
          type: "error",
          text: payload.error || "Unable to update password.",
        });
        return;
      }

      passwordForm.reset({
        currentPassword: "",
        newPassword: "",
        confirmNewPassword: "",
        revokeOtherSessions: true,
      });
      setPasswordNotice({
        type: "success",
        text: "Password updated successfully.",
      });
      if (values.revokeOtherSessions) {
        setSessions((prev) => prev.filter((item) => item.isCurrent));
      }
    } catch {
      setPasswordNotice({ type: "error", text: "Failed to change password." });
    }
  }

  async function handleRevokeSession(sessionId: string) {
    setSessionNotice(null);
    setBusySessionId(sessionId);
    try {
      const response = await fetch(
        `/api/profile/sessions?sessionId=${encodeURIComponent(sessionId)}`,
        { method: "DELETE" }
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setSessionNotice({
          type: "error",
          text: payload.error || "Unable to revoke session.",
        });
        return;
      }

      setSessions((prev) => prev.filter((item) => item.id !== sessionId));
      setSessionNotice({ type: "success", text: "Session revoked." });
    } finally {
      setBusySessionId(null);
    }
  }

  async function handleRevokeOtherSessions() {
    setSessionNotice(null);
    setBusySessionId("others");
    try {
      const response = await fetch("/api/profile/sessions?scope=others", {
        method: "DELETE",
      });
      if (!response.ok) {
        setSessionNotice({ type: "error", text: "Unable to revoke other sessions." });
        return;
      }
      setSessions((prev) => prev.filter((item) => item.isCurrent));
      setSessionNotice({
        type: "success",
        text: "Signed out of all other active devices.",
      });
    } finally {
      setBusySessionId(null);
    }
  }

  async function handleAcceptInvite(invitationId: string) {
    setAcceptingInviteId(invitationId);
    try {
      const response = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId }),
      });
      if (response.ok) {
        setPendingInvitations((prev) => prev.filter((i) => i.id !== invitationId));
        router.refresh();
      }
    } finally {
      setAcceptingInviteId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Personal Account"
        title="User Profile & Security"
        description="Manage your personal identity, password, active browser sessions, and multi-company memberships."
        badge={<StatusBadge status="active" label="Verified Session" />}
      />

      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="security">Password &amp; Security</TabsTrigger>
          <TabsTrigger value="sessions">Active Sessions ({sessions.length})</TabsTrigger>
          <TabsTrigger value="companies">Companies ({companies.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Avatar size="lg">
                    {profile.image ? (
                      <AvatarImage src={profile.image} alt={profile.name} />
                    ) : null}
                    <AvatarFallback className="bg-primary text-primary-foreground font-semibold">
                      {getInitials(profile.name)}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <CardTitle>{profile.name}</CardTitle>
                    <CardDescription>{profile.email}</CardDescription>
                  </div>
                </div>
                <Badge variant="outline">Account ID: {profile.id.slice(0, 10)}</Badge>
              </div>
            </CardHeader>

            <CardContent>
              <form
                onSubmit={profileForm.handleSubmit(onSaveProfile)}
                className="space-y-4"
                noValidate
              >
                {profileNotice ? (
                  <div
                    role="alert"
                    className={
                      profileNotice.type === "error"
                        ? "border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-sm"
                        : "rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
                    }
                  >
                    {profileNotice.text}
                  </div>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="profile-name"
                    label="Full name"
                    required
                    error={profileForm.formState.errors.name?.message}
                  >
                    <Input
                      id="profile-name"
                      aria-invalid={Boolean(profileForm.formState.errors.name)}
                      {...profileForm.register("name")}
                    />
                  </FormField>

                  <FormField
                    id="profile-email"
                    label="Email address"
                    hint="Managed login email"
                  >
                    <Input id="profile-email" value={profile.email} disabled />
                  </FormField>

                  <FormField
                    id="profile-job-title"
                    label="Job title"
                    error={profileForm.formState.errors.jobTitle?.message}
                  >
                    <Input
                      id="profile-job-title"
                      placeholder="e.g. Operations Manager"
                      {...profileForm.register("jobTitle")}
                    />
                  </FormField>

                  <FormField
                    id="profile-phone"
                    label="Phone"
                    error={profileForm.formState.errors.phone?.message}
                  >
                    <Input
                      id="profile-phone"
                      placeholder="+1-312-555-0140"
                      {...profileForm.register("phone")}
                    />
                  </FormField>

                  <FormField
                    id="profile-timezone"
                    label="Preferred timezone"
                    required
                    error={profileForm.formState.errors.timezone?.message}
                  >
                    <Controller
                      name="timezone"
                      control={profileForm.control}
                      render={({ field }) => (
                        <Select
                          value={field.value}
                          items={TIMEZONE_ITEMS}
                          onValueChange={(val) => val && field.onChange(val)}
                        >
                          <SelectTrigger id="profile-timezone" className="w-full">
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
                    id="profile-image"
                    label="Avatar URL"
                    error={profileForm.formState.errors.image?.message}
                  >
                    <Input
                      id="profile-image"
                      placeholder="https://example.com/avatar.png"
                      {...profileForm.register("image")}
                    />
                  </FormField>
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={profileForm.formState.isSubmitting}>
                    {profileForm.formState.isSubmitting ? (
                      <>
                        <Loader2 className="animate-spin" />
                        Saving profile...
                      </>
                    ) : (
                      <>
                        <UserCheck />
                        Save profile
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <KeyRound className="text-primary size-4" />
                <CardTitle>Change Password</CardTitle>
              </div>
              <CardDescription>
                Passwords are verified and hashed server-side using scrypt.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={passwordForm.handleSubmit(onChangePassword)}
                className="max-w-lg space-y-4"
                noValidate
              >
                {passwordNotice ? (
                  <div
                    role="alert"
                    className={
                      passwordNotice.type === "error"
                        ? "border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-sm"
                        : "rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
                    }
                  >
                    {passwordNotice.text}
                  </div>
                ) : null}

                <FormField
                  id="current-password"
                  label="Current password"
                  required
                  error={passwordForm.formState.errors.currentPassword?.message}
                >
                  <Input
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    {...passwordForm.register("currentPassword")}
                  />
                </FormField>

                <FormField
                  id="new-password"
                  label="New password"
                  required
                  hint="8-128 characters with at least one letter and one number"
                  error={passwordForm.formState.errors.newPassword?.message}
                >
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    {...passwordForm.register("newPassword")}
                  />
                </FormField>

                <FormField
                  id="confirm-new-password"
                  label="Confirm new password"
                  required
                  error={passwordForm.formState.errors.confirmNewPassword?.message}
                >
                  <Input
                    id="confirm-new-password"
                    type="password"
                    autoComplete="new-password"
                    {...passwordForm.register("confirmNewPassword")}
                  />
                </FormField>

                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    className="accent-primary size-4 rounded"
                    {...passwordForm.register("revokeOtherSessions")}
                  />
                  <span>Sign out all other active devices after updating password</span>
                </label>

                <Button type="submit" disabled={passwordForm.formState.isSubmitting}>
                  {passwordForm.formState.isSubmitting ? (
                    <>
                      <Loader2 className="animate-spin" />
                      Updating password...
                    </>
                  ) : (
                    <>
                      <Shield />
                      Update password
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Active Sessions</CardTitle>
                <CardDescription>
                  PostgreSQL-backed sessions currently authorized for your account.
                </CardDescription>
              </div>
              {sessions.length > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busySessionId !== null}
                  onClick={() => void handleRevokeOtherSessions()}
                >
                  Sign out other devices
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              {sessionNotice ? (
                <div
                  role="alert"
                  className={
                    sessionNotice.type === "error"
                      ? "border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-sm"
                      : "rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
                  }
                >
                  {sessionNotice.text}
                </div>
              ) : null}

              {sessions.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <Laptop className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-foreground font-medium">
                          {item.userAgent || "Browser / API Client"}
                        </span>
                        {item.isCurrent ? (
                          <StatusBadge status="active" label="Current session" />
                        ) : null}
                      </div>
                      <p className="text-muted-foreground">
                        IP: {item.ipAddress || "Unknown"} · Active workspace:{" "}
                        {item.activeCompanyName || "None"} · Created{" "}
                        {formatShortDate(item.createdAt)} · Expires{" "}
                        {formatShortDate(item.expiresAt)}
                      </p>
                    </div>
                  </div>
                  {!item.isCurrent ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busySessionId !== null}
                      onClick={() => void handleRevokeSession(item.id)}
                    >
                      <Trash2 className="size-3.5" />
                      Revoke
                    </Button>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="companies" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Company Memberships</CardTitle>
                <CardDescription>
                  Switch between companies you belong to or create a new company.
                </CardDescription>
              </div>
              <Link
                href="/onboarding?mode=new"
                className={buttonVariants({ size: "sm" })}
              >
                <Plus className="size-3.5" />
                Create company
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {companies.map((company) => {
                const isActive = company.id === activeCompanyId;
                const roleStatus = company.role.toLowerCase() as
                  "owner" | "admin" | "manager" | "staff";
                return (
                  <div
                    key={company.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-3">
                      <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
                        <Building2 className="size-4" />
                      </span>
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{company.name}</span>
                          <StatusBadge status={roleStatus} />
                          {isActive ? <Badge variant="secondary">Active</Badge> : null}
                        </div>
                        <p className="text-muted-foreground text-xs">
                          {company.currency} · {company.timezone} ·{" "}
                          {company.branches.length} accessible{" "}
                          {company.branches.length === 1 ? "branch" : "branches"}
                        </p>
                      </div>
                    </div>
                    {!isActive ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setActiveCompanyId(company.id)}
                      >
                        Switch workspace
                      </Button>
                    ) : (
                      <Link
                        href="/settings"
                        className={buttonVariants({ variant: "ghost", size: "sm" })}
                      >
                        Open settings
                      </Link>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {pendingInvitations.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pending Company Invitations</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {pendingInvitations.map((invite) => (
                  <div
                    key={invite.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div>
                      <p className="text-sm font-medium">{invite.companyName}</p>
                      <p className="text-muted-foreground text-xs">
                        Role: {invite.role} · Expires {formatShortDate(invite.expiresAt)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={acceptingInviteId !== null}
                      onClick={() => void handleAcceptInvite(invite.id)}
                    >
                      {acceptingInviteId === invite.id ? "Joining..." : "Accept invite"}
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}

"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, CheckCircle2, Loader2, MailCheck } from "lucide-react";
import { FormField } from "@/components/shared/form-field";
import { StatusBadge } from "@/components/shared/status-badge";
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
import type { CompanyInvitationDTO } from "@/services/company.service";
import {
  COMMON_TIMEZONES,
  createCompanySchema,
  SUPPORTED_CURRENCIES,
  type CreateCompanyInput,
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

export interface CompanyOnboardingFormProps {
  userEmail: string;
  userName: string;
  pendingInvitations: CompanyInvitationDTO[];
  inviteToken?: string;
  hasExistingCompanies: boolean;
}

export function CompanyOnboardingForm({
  userEmail,
  userName,
  pendingInvitations,
  inviteToken,
  hasExistingCompanies,
}: CompanyOnboardingFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [acceptingId, setAcceptingId] = React.useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateCompanyInput>({
    resolver: zodResolver(createCompanySchema),
    defaultValues: {
      name: "",
      slug: "",
      industry: "Wholesale & Distribution",
      logoUrl: "",
      email: userEmail,
      phone: "",
      website: "",
      addressLine1: "",
      addressLine2: "",
      city: "",
      state: "",
      postalCode: "",
      country: "",
      currency: "USD",
      timezone: "UTC",
      fiscalYearStartMonth: 1,
      branchName: "Headquarters",
      branchCode: "HQ",
    },
  });

  const watchedLogoUrl = useWatch({ control, name: "logoUrl" });
  const watchedName = useWatch({ control, name: "name" });

  async function onSubmit(values: CreateCompanyInput) {
    setServerError(null);

    try {
      const response = await fetch("/api/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setServerError(payload.error || "Unable to create company workspace.");
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setServerError("Failed to connect to the server while creating your company.");
    }
  }

  async function handleAcceptInvite(params: { invitationId?: string; token?: string }) {
    setServerError(null);
    setAcceptingId(params.invitationId ?? "token");

    try {
      const response = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setServerError(payload.error || "Unable to accept invitation.");
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setServerError("Failed to accept invitation.");
    } finally {
      setAcceptingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {inviteToken ? (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MailCheck className="text-primary size-4" />
              Accept Workspace Invitation
            </CardTitle>
            <CardDescription>
              You opened an invitation link while signed in as {userEmail}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              disabled={acceptingId !== null}
              onClick={() => void handleAcceptInvite({ token: inviteToken })}
            >
              {acceptingId === "token" ? (
                <>
                  <Loader2 className="animate-spin" />
                  Joining company...
                </>
              ) : (
                <>
                  <CheckCircle2 />
                  Accept invitation and open workspace
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {pendingInvitations.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Pending Invitations for {userEmail}
            </CardTitle>
            <CardDescription>
              Join an existing company workspace you have been invited to.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingInvitations.map((invite) => {
              const roleStatus = invite.role.toLowerCase() as
                "owner" | "admin" | "manager" | "staff";
              return (
                <div
                  key={invite.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{invite.companyName}</span>
                      <StatusBadge status={roleStatus} />
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {invite.branchName
                        ? `Assigned branch: ${invite.branchName}`
                        : invite.allBranches
                          ? "Access to all branches"
                          : "Branch access configured by admin"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={acceptingId !== null}
                    onClick={() => void handleAcceptInvite({ invitationId: invite.id })}
                  >
                    {acceptingId === invite.id ? "Joining..." : "Accept invite"}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="text-primary size-5" />
            <CardTitle>
              {hasExistingCompanies
                ? "Create another company workspace"
                : `Welcome, ${userName} — set up your company`}
            </CardTitle>
          </div>
          <CardDescription>
            Configure your business profile, reporting currency, timezone, and primary
            headquarters branch. You will be assigned the Owner role.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
            {serverError ? (
              <div
                role="alert"
                className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2.5 text-sm"
              >
                {serverError}
              </div>
            ) : null}

            <div className="space-y-4">
              <h2 className="text-sm font-semibold">Company Identity &amp; Locale</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id="onboard-name"
                  label="Company name"
                  required
                  error={errors.name?.message}
                >
                  <Input
                    id="onboard-name"
                    placeholder="e.g. Northstar Supply Co."
                    aria-invalid={Boolean(errors.name)}
                    disabled={isSubmitting}
                    {...register("name")}
                  />
                </FormField>

                <FormField
                  id="onboard-slug"
                  label="Workspace slug"
                  hint="Optional unique URL identifier (auto-generated if blank)"
                  error={errors.slug?.message}
                >
                  <Input
                    id="onboard-slug"
                    placeholder="northstar-supply"
                    aria-invalid={Boolean(errors.slug)}
                    disabled={isSubmitting}
                    {...register("slug")}
                  />
                </FormField>

                <FormField
                  id="onboard-industry"
                  label="Industry"
                  error={errors.industry?.message}
                >
                  <Input
                    id="onboard-industry"
                    placeholder="Wholesale & Distribution"
                    disabled={isSubmitting}
                    {...register("industry")}
                  />
                </FormField>

                <FormField
                  id="onboard-logo"
                  label="Company logo URL"
                  hint="Optional https:// URL or relative image path"
                  error={errors.logoUrl?.message}
                >
                  <div className="flex items-center gap-2">
                    <Input
                      id="onboard-logo"
                      placeholder="https://example.com/logo.png"
                      aria-invalid={Boolean(errors.logoUrl)}
                      disabled={isSubmitting}
                      {...register("logoUrl")}
                    />
                    {watchedLogoUrl &&
                    (watchedLogoUrl.startsWith("https://") ||
                      watchedLogoUrl.startsWith("http://") ||
                      watchedLogoUrl.startsWith("/")) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={watchedLogoUrl}
                        alt={watchedName || "Company logo preview"}
                        className="size-8 shrink-0 rounded-md border object-cover"
                      />
                    ) : null}
                  </div>
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <FormField
                  id="onboard-currency"
                  label="Reporting currency"
                  required
                  error={errors.currency?.message}
                >
                  <Controller
                    name="currency"
                    control={control}
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        items={CURRENCY_ITEMS}
                        onValueChange={(val) => val && field.onChange(val)}
                      >
                        <SelectTrigger id="onboard-currency" className="w-full">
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
                  id="onboard-timezone"
                  label="Business timezone"
                  required
                  error={errors.timezone?.message}
                >
                  <Controller
                    name="timezone"
                    control={control}
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        items={TIMEZONE_ITEMS}
                        onValueChange={(val) => val && field.onChange(val)}
                      >
                        <SelectTrigger id="onboard-timezone" className="w-full">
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
                  id="onboard-fiscal"
                  label="Fiscal year start"
                  required
                  error={errors.fiscalYearStartMonth?.message}
                >
                  <Controller
                    name="fiscalYearStartMonth"
                    control={control}
                    render={({ field }) => (
                      <Select
                        value={String(field.value ?? 1)}
                        items={FISCAL_MONTH_ITEMS}
                        onValueChange={(val) => val && field.onChange(Number(val))}
                      >
                        <SelectTrigger id="onboard-fiscal" className="w-full">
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
            </div>

            <div className="space-y-4 border-t pt-4">
              <h2 className="text-sm font-semibold">Business Address &amp; Contact</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id="onboard-address1"
                  label="Address line 1"
                  error={errors.addressLine1?.message}
                >
                  <Input
                    id="onboard-address1"
                    placeholder="420 W Huron St, Suite 600"
                    disabled={isSubmitting}
                    {...register("addressLine1")}
                  />
                </FormField>

                <FormField
                  id="onboard-address2"
                  label="Address line 2"
                  error={errors.addressLine2?.message}
                >
                  <Input
                    id="onboard-address2"
                    placeholder="Building / Floor (optional)"
                    disabled={isSubmitting}
                    {...register("addressLine2")}
                  />
                </FormField>

                <FormField id="onboard-city" label="City" error={errors.city?.message}>
                  <Input
                    id="onboard-city"
                    placeholder="Chicago"
                    disabled={isSubmitting}
                    {...register("city")}
                  />
                </FormField>

                <FormField
                  id="onboard-state"
                  label="State / Province"
                  error={errors.state?.message}
                >
                  <Input
                    id="onboard-state"
                    placeholder="IL"
                    disabled={isSubmitting}
                    {...register("state")}
                  />
                </FormField>

                <FormField
                  id="onboard-postal"
                  label="Postal code"
                  error={errors.postalCode?.message}
                >
                  <Input
                    id="onboard-postal"
                    placeholder="60654"
                    disabled={isSubmitting}
                    {...register("postalCode")}
                  />
                </FormField>

                <FormField
                  id="onboard-country"
                  label="Country"
                  error={errors.country?.message}
                >
                  <Input
                    id="onboard-country"
                    placeholder="United States"
                    disabled={isSubmitting}
                    {...register("country")}
                  />
                </FormField>
              </div>
            </div>

            <div className="space-y-4 border-t pt-4">
              <h2 className="text-sm font-semibold">Primary Branch (Headquarters)</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id="onboard-branch-name"
                  label="Branch name"
                  required
                  error={errors.branchName?.message}
                >
                  <Input
                    id="onboard-branch-name"
                    placeholder="Headquarters"
                    aria-invalid={Boolean(errors.branchName)}
                    disabled={isSubmitting}
                    {...register("branchName")}
                  />
                </FormField>

                <FormField
                  id="onboard-branch-code"
                  label="Branch code"
                  required
                  error={errors.branchCode?.message}
                >
                  <Input
                    id="onboard-branch-code"
                    placeholder="HQ"
                    aria-invalid={Boolean(errors.branchCode)}
                    disabled={isSubmitting}
                    {...register("branchCode")}
                  />
                </FormField>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
              {hasExistingCompanies ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push("/")}
                  disabled={isSubmitting}
                >
                  Back to workspace
                </Button>
              ) : null}
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="animate-spin" />
                    Provisioning company...
                  </>
                ) : (
                  "Create company workspace"
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

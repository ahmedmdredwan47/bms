"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  ChevronDown,
  LogIn,
  LogOut,
  Settings2,
  ShieldCheck,
  UserCog,
  UserRound,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { authClient } from "@/lib/auth/auth-client";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { getInitials } from "@/lib/format";
import type { CompanyRole } from "@/lib/rbac";

export interface UserProfileMenuProps {
  user: AuthenticatedUser | null;
  activeRole?: CompanyRole | null;
}

export function UserProfileMenu({ user, activeRole }: UserProfileMenuProps) {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await authClient.signOut();
      router.push("/sign-in");
      router.refresh();
    } finally {
      setIsSigningOut(false);
    }
  }

  if (!user) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Account menu"
              className="h-9 gap-2 px-2.5"
            />
          }
        >
          <Avatar size="sm">
            <AvatarFallback>
              <UserRound className="size-3.5" aria-hidden="true" />
            </AvatarFallback>
          </Avatar>
          <span className="hidden text-xs font-medium sm:inline">Guest Preview</span>
          <ChevronDown className="text-muted-foreground size-3.5" aria-hidden="true" />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="space-y-1 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-foreground text-sm font-medium">Not signed in</span>
                <StatusBadge status="sample_preview" label="Preview" />
              </div>
              <p className="text-muted-foreground text-xs font-normal">
                Sign in with an active workspace account for live session access.
              </p>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link href="/sign-in" />}>
            <LogIn className="size-4" aria-hidden="true" />
            <span>Sign in to CoreBMS</span>
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/settings" />}>
            <Settings2 className="size-4" aria-hidden="true" />
            <span>System readiness</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const displayRole = activeRole ?? user.role;
  const roleKey = displayRole.toLowerCase() as "owner" | "admin" | "manager" | "staff";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="User profile menu"
            className="hover:bg-accent h-9 gap-2 px-2"
          />
        }
      >
        <Avatar size="sm">
          {user.image ? <AvatarImage src={user.image} alt={user.name} /> : null}
          <AvatarFallback className="bg-primary text-primary-foreground text-xs font-medium">
            {getInitials(user.name)}
          </AvatarFallback>
        </Avatar>
        <div className="hidden flex-col items-start text-left md:flex">
          <span className="text-foreground max-w-32 truncate text-xs leading-tight font-medium">
            {user.name}
          </span>
          <span className="text-muted-foreground max-w-32 truncate text-[11px] leading-tight">
            {displayRole}
          </span>
        </div>
        <ChevronDown className="text-muted-foreground size-3.5" aria-hidden="true" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-68">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="space-y-1.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-foreground truncate text-sm font-semibold">
                {user.name}
              </span>
              <StatusBadge status={roleKey} />
            </div>
            <p className="text-muted-foreground truncate text-xs font-normal">
              {user.email}
            </p>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/profile" />}>
          <UserCog className="size-4" aria-hidden="true" />
          <span>Profile &amp; security</span>
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/settings" />}>
          <ShieldCheck className="size-4" aria-hidden="true" />
          <span>Company settings</span>
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/onboarding?mode=new" />}>
          <Building2 className="size-4" aria-hidden="true" />
          <span>New company</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={isSigningOut}
          onClick={handleSignOut}
        >
          <LogOut className="size-4" aria-hidden="true" />
          <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

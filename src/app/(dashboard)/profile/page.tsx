import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ProfileView } from "@/components/profile/profile-view";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireWorkspaceContext } from "@/lib/auth/tenant";
import { listPendingInvitationsForEmail } from "@/services/company.service";
import { getUserProfile, listUserSessions } from "@/services/profile.service";

export const metadata: Metadata = {
  title: "User Profile & Security",
};

async function ProfileServerContent() {
  await connection();
  const { session, workspace } = await requireWorkspaceContext();

  const [profile, sessions, pendingInvitations] = await Promise.all([
    getUserProfile(session.user.id),
    listUserSessions(session.user.id, session.sessionId),
    listPendingInvitationsForEmail(session.user.email),
  ]);

  return (
    <ProfileView
      profile={profile}
      sessions={sessions}
      companies={workspace.companies}
      pendingInvitations={pendingInvitations}
    />
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <Card>
          <CardHeader>
            <CardTitle>User Profile &amp; Security</CardTitle>
            <CardDescription>Loading your profile and active sessions...</CardDescription>
          </CardHeader>
        </Card>
      }
    >
      <ProfileServerContent />
    </Suspense>
  );
}

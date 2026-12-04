import { connection } from "next/server";
import { UserProfileMenu } from "@/components/layout/user-profile-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { getSession } from "@/lib/auth/session";

export async function UserProfileSlot() {
  await connection();
  const session = await getSession();
  return <UserProfileMenu user={session?.user ?? null} />;
}

export function UserProfileSlotSkeleton() {
  return <Skeleton className="h-9 w-28 rounded-lg" aria-label="Loading profile" />;
}

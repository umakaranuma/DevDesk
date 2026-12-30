import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Workspace } from "@/components/providers";
import { r2Configured } from "@/lib/server/r2";
import { schemaMissing } from "@/lib/server/schema";
import { hasAdminKey, serverClient } from "@/lib/supabase/server";
import type { Profile, Role, Workspace as WorkspaceRow } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const db = await serverClient();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: membership, error } = await db
    .from("workspace_members")
    .select("role, status, workspace:workspaces(*)")
    .eq("user_id", auth.user.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (error) {
    if (await schemaMissing()) redirect("/setup");
    throw new Error("Could not load your workspace. Check your connection and try again.");
  }
  if (!membership?.workspace) redirect("/no-access");

  const [{ data: profile }, { data: preferences }] = await Promise.all([
    db.from("profiles").select("*").eq("id", auth.user.id).single(),
    db.from("user_preferences").select("day_capacity_min").eq("user_id", auth.user.id).maybeSingle(),
  ]);
  if (!profile) redirect("/no-access");

  return (
    <Workspace
      session={{
        userId: auth.user.id,
        profile: profile as Profile,
        workspace: membership.workspace as unknown as WorkspaceRow,
        role: membership.role as Role,
        capacity: preferences?.day_capacity_min ?? 480,
        adminReady: hasAdminKey(),
        storageReady: r2Configured() && hasAdminKey(),
      }}
    >
      {children}
    </Workspace>
  );
}

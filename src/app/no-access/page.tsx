import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { serverClient } from "@/lib/supabase/server";

export const metadata = { title: "No access · DevDesk" };
export const dynamic = "force-dynamic";

const MESSAGES: Record<string, string> = {
  invited: "Your invitation has not been activated yet. Use the activation link your administrator sent you.",
  suspended: "Your account is suspended. Contact your administrator.",
  deactivated: "Your account has been deactivated. Contact your administrator.",
  none: "You are signed in, but this account is not a member of a workspace.",
};

export default async function NoAccessPage() {
  const db = await serverClient();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await db.from("workspace_members").select("status").eq("user_id", auth.user.id);
  if (data?.some((m) => m.status === "active")) redirect("/today");

  return (
    <AuthFrame title="No workspace access" subtitle={auth.user.email}>
      <p className="rounded-xl bg-warning-soft p-4 text-sm font-medium text-warning">{MESSAGES[data?.[0]?.status ?? "none"]}</p>
      <form action="/auth/signout" method="post" className="mt-5">
        <button type="submit" className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold shadow-sm hover:bg-surface-2">
          Sign out
        </button>
      </form>
    </AuthFrame>
  );
}

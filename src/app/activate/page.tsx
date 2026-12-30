import Link from "next/link";
import { AuthFrame } from "@/components/auth-frame";
import { sha256 } from "@/lib/server/http";
import { adminClient, hasAdminKey } from "@/lib/supabase/server";
import { ActivateForm } from "./form";

export const metadata = { title: "Activate your account · DevDesk", referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const PROBLEMS: Record<string, string> = {
  expired: "This invitation has expired. Ask your administrator to send a new one.",
  revoked: "This invitation was replaced or withdrawn. Ask your administrator for the latest link.",
  used: "This invitation has already been used. Sign in with your password.",
  invalid: "This invitation link is not valid. Check that you copied all of it.",
  unavailable: "Invitations cannot be checked right now. Ask your administrator to finish the server setup.",
};

export default async function ActivatePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  let state = "invalid";
  let invitation: { email: string; display_name: string; workspace_name: string } | undefined;

  if (!hasAdminKey()) state = "unavailable";
  else if (token) {
    const { data } = await adminClient().rpc("svc_invitation_by_token", { p_token_hash: sha256(token) });
    invitation = data?.[0];
    state = data?.[0]?.state ?? "invalid";
  }

  return (
    <AuthFrame
      title={state === "valid" ? "Set your password" : "Invitation unavailable"}
      subtitle={state === "valid" ? `You were invited to ${invitation!.workspace_name}.` : undefined}
    >
      {state === "valid" ? (
        <ActivateForm token={token!} email={invitation!.email} name={invitation!.display_name} />
      ) : (
        <>
          <p role="alert" className="rounded-xl bg-warning-soft p-4 text-sm font-medium text-warning">{PROBLEMS[state]}</p>
          <Link href="/login" className="mt-5 inline-block text-[13px] font-semibold text-primary hover:underline">Go to sign in →</Link>
        </>
      )}
    </AuthFrame>
  );
}

import { NextResponse, type NextRequest } from "next/server";
import { appUrl, fail, ok, requireAdmin } from "@/lib/server/http";
import { createInvitation, InviteError } from "@/lib/server/invite";
import { adminClient } from "@/lib/supabase/server";

/** Replaces a pending invitation with a fresh link; the older link stops working. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const who = await requireAdmin(request);
  if (who instanceof NextResponse) return who;
  const { id } = await context.params;
  const admin = adminClient();
  const { data: invitation } = await admin
    .from("invitations")
    .select("*, invitation_project_grants(project_id, permission)")
    .eq("id", id)
    .eq("workspace_id", who.workspaceId)
    .eq("status", "pending")
    .maybeSingle();
  if (!invitation) return fail(404, "That invitation is no longer pending.");
  try {
    const link = await createInvitation(
      who,
      {
        email: invitation.invited_email,
        username: invitation.username_normalized,
        displayName: invitation.display_name,
        role: invitation.invited_role,
        grants: invitation.invitation_project_grants,
      },
      appUrl(request),
    );
    return ok({ link });
  } catch (error) {
    if (error instanceof InviteError) return fail(400, error.message);
    console.error("resend failed", error);
    return fail(500, "The invitation could not be resent.");
  }
}

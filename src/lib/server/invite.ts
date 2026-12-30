import "server-only";
import { randomBytes } from "node:crypto";
import { adminClient } from "../supabase/server";
import { sha256, type Caller } from "./http";

const VALID_DAYS = 7;

export interface InviteInput {
  email: string;
  username: string;
  displayName: string;
  role: "admin" | "developer" | "manager";
  grants: { project_id: string; permission: "viewer" | "editor" }[];
}

export class InviteError extends Error {}

/**
 * Creates (or reuses) the pending Auth account and a single-use activation link.
 * Only the hash of the link token is stored.
 */
export async function createInvitation(who: Caller, input: InviteInput, appUrl: string): Promise<string> {
  if (input.role === "admin" && who.role !== "owner") throw new InviteError("Only the owner can invite admins.");
  const admin = adminClient();
  const email = input.email.toLowerCase();

  const { data: existing } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  let userId: string | undefined = existing?.id;
  let createdHere = false;
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: false,
      user_metadata: { display_name: input.displayName, username: input.username },
    });
    if (error) throw new InviteError(error.message);
    userId = data.user.id;
    createdHere = true;
  }

  const token = randomBytes(32).toString("base64url");
  const { error } = await admin.rpc("svc_create_invitation", {
    p_actor: who.user.id,
    p_workspace: who.workspaceId,
    p_auth_user: userId,
    p_email: email,
    p_username: input.username,
    p_display_name: input.displayName,
    p_role: input.role,
    p_token_hash: sha256(token),
    p_expires_at: new Date(Date.now() + VALID_DAYS * 86_400_000).toISOString(),
    p_grants: input.grants,
  });
  if (error) {
    // Do not leave an orphaned account behind a failed invitation.
    if (createdHere) await admin.auth.admin.deleteUser(userId);
    throw new InviteError(error.message);
  }
  return `${appUrl}/activate?token=${token}`;
}

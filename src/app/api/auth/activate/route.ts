import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, NEEDS_SECRET, ok, rateLimited, sameOrigin, sha256 } from "@/lib/server/http";
import { adminClient, hasAdminKey, serverClient } from "@/lib/supabase/server";

const Body = z.object({ token: z.string().min(20).max(200), password: z.string().min(10).max(200) });

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail(403, "Request blocked.");
  if (rateLimited(request, "activate", 10)) return fail(429, "Too many attempts. Wait a minute and try again.");
  if (!hasAdminKey()) return fail(503, NEEDS_SECRET);
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "Use a password of at least 10 characters.");

  const admin = adminClient();
  const hash = sha256(body.data.token);
  const { data: rows, error } = await admin.rpc("svc_invitation_by_token", { p_token_hash: hash });
  if (error) return fail(500, "Could not check the invitation. Try again.");
  const invitation = rows?.[0];
  if (!invitation || invitation.state !== "valid") return fail(410, "This invitation is no longer valid.");

  // Membership is activated only after the password has been set.
  const { error: passwordError } = await admin.auth.admin.updateUserById(invitation.auth_user_id, {
    password: body.data.password,
    email_confirm: true,
  });
  if (passwordError) return fail(400, passwordError.message);
  const { error: acceptError } = await admin.rpc("svc_accept_invitation", { p_token_hash: hash });
  if (acceptError) return fail(400, acceptError.message);

  const db = await serverClient();
  await db.auth.signInWithPassword({ email: invitation.email, password: body.data.password });
  return ok();
}

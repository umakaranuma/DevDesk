import type { NextRequest } from "next/server";
import { z } from "zod";
import { caller, fail, ok, sameOrigin } from "@/lib/server/http";
import { adminClient, hasAdminKey, serverClient } from "@/lib/supabase/server";

const Body = z.object({
  role: z.enum(["admin", "developer", "manager"]).optional(),
  status: z.enum(["active", "suspended", "deactivated"]).optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return fail(403, "Request blocked.");
  const who = await caller();
  if (!who) return fail(401, "Sign in again.");
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "Invalid change.");
  const { id } = await context.params;

  // The database function enforces every role rule and writes the audit record.
  const db = await serverClient();
  const { error } = await db.rpc("admin_set_member", {
    p_workspace: who.workspaceId,
    p_user: id,
    p_role: body.data.role ?? null,
    p_status: body.data.status ?? null,
    p_reason: body.data.reason ?? null,
  });
  if (error) return fail(400, error.message);

  // Row level security already denies a suspended member; banning also ends token refresh.
  let sessionsBlocked = false;
  if (body.data.status && hasAdminKey()) {
    const { error: banError } = await adminClient().auth.admin.updateUserById(id, {
      ban_duration: body.data.status === "active" ? "none" : "876000h",
    });
    sessionsBlocked = !banError && body.data.status !== "active";
  }
  return ok({ sessionsBlocked });
}

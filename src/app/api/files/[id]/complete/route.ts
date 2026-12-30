import type { NextRequest } from "next/server";
import { matchesSignature } from "@/lib/files";
import { caller, fail, ok, sameOrigin } from "@/lib/server/http";
import { inspectObject, r2Configured, removeObject } from "@/lib/server/r2";
import { adminClient, hasAdminKey } from "@/lib/supabase/server";

/** Verifies what actually landed in storage before the file can be attached to anything. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return fail(403, "Request blocked.");
  const who = await caller();
  if (!who) return fail(401, "Sign in again.");
  if (!r2Configured() || !hasAdminKey()) return fail(503, "File storage is not configured.");
  const { id } = await context.params;
  const admin = adminClient();
  const { data: file } = await admin
    .from("files")
    .select("*")
    .eq("id", id)
    .eq("owner_user_id", who.user.id)
    .eq("workspace_id", who.workspaceId)
    .maybeSingle();
  if (!file) return fail(404, "File not found.");
  if (file.status === "ready") return ok();

  const reject = async (status: "failed" | "quarantined", message: string) => {
    await removeObject(file.object_key).catch(() => {});
    await admin.from("files").update({ status }).eq("id", id);
    return fail(400, message);
  };

  let object: Awaited<ReturnType<typeof inspectObject>>;
  try {
    object = await inspectObject(file.object_key);
  } catch {
    await admin.from("files").update({ status: "failed" }).eq("id", id);
    return fail(400, "The upload did not finish. Try again.");
  }
  if (object.bytes !== Number(file.bytes)) return reject("failed", "The uploaded size does not match. Try again.");
  if (!matchesSignature(file.mime_type, object.head)) {
    return reject("quarantined", "The file content does not match its type, so it was rejected.");
  }
  const { error } = await admin.from("files").update({ status: "ready", expires_at: null }).eq("id", id);
  if (error) return fail(500, "Could not finish the upload.");
  return ok();
}

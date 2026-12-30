import { NextResponse, type NextRequest } from "next/server";
import { caller, fail } from "@/lib/server/http";
import { r2Configured, signDownload } from "@/lib/server/r2";
import { adminClient, hasAdminKey, serverClient } from "@/lib/supabase/server";

const INLINE = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const who = await caller();
  if (!who) return fail(401, "Sign in again.");
  if (!r2Configured() || !hasAdminKey()) return fail(503, "File storage is not configured.");
  const { id } = await context.params;

  // Authorise with the caller's own access: row level security decides whether the file exists for them.
  const db = await serverClient();
  const { data: visible } = await db.from("files").select("id").eq("id", id).maybeSingle();
  if (!visible) return fail(404, "File not found.");
  const { data: file } = await adminClient()
    .from("files")
    .select("object_key, original_name, mime_type, status, deleted_at")
    .eq("id", id)
    .single();
  if (!file || file.status !== "ready" || file.deleted_at) return fail(404, "File not available.");

  const inline = request.nextUrl.searchParams.get("inline") === "1" && INLINE.has(file.mime_type);
  return NextResponse.redirect(await signDownload(file.object_key, file.original_name, inline, file.mime_type));
}

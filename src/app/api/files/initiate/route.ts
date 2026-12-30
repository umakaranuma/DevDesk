import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { checkFile, extensionOf } from "@/lib/files";
import { caller, fail, NEEDS_SECRET, ok, rateLimited, sameOrigin } from "@/lib/server/http";
import { maxUploadBytes, r2Configured, signUpload } from "@/lib/server/r2";
import { adminClient, hasAdminKey } from "@/lib/supabase/server";

const Body = z.object({ name: z.string().min(1).max(200), size: z.number().int().positive(), type: z.string().max(200) });

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail(403, "Request blocked.");
  const who = await caller();
  if (!who) return fail(401, "Sign in again.");
  if (!r2Configured()) return fail(503, "File storage is not configured yet. Add the Cloudflare R2 settings to .env.local.");
  if (!hasAdminKey()) return fail(503, NEEDS_SECRET);
  if (rateLimited(request, "upload", 30)) return fail(429, "Too many uploads. Wait a minute.");
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "Choose a file to upload.");
  const check = checkFile(body.data.name, body.data.size, body.data.type, maxUploadBytes());
  if (!check.ok) return fail(400, check.error);

  // Random, workspace-scoped key: the user's file name never becomes part of the path.
  const key = `${who.workspaceId}/${randomUUID()}.${extensionOf(body.data.name)}`;
  const { data, error } = await adminClient()
    .from("files")
    .insert({
      workspace_id: who.workspaceId,
      object_key: key,
      owner_user_id: who.user.id,
      uploaded_by: who.user.id,
      original_name: body.data.name,
      mime_type: check.mime,
      bytes: body.data.size,
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    })
    .select("id")
    .single();
  if (error) return fail(500, "Could not start the upload.");
  return ok({ id: data.id, mime: check.mime, url: await signUpload(key, check.mime, body.data.size) });
}

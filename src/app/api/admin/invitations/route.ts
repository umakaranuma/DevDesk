import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { appUrl, fail, ok, requireAdmin } from "@/lib/server/http";
import { createInvitation, InviteError } from "@/lib/server/invite";

const Body = z.object({
  email: z.email().max(320),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, "Usernames use 3–32 letters, numbers, dot, dash or underscore."),
  displayName: z.string().trim().min(1).max(120),
  role: z.enum(["admin", "developer", "manager"]),
  grants: z.array(z.object({ project_id: z.uuid(), permission: z.enum(["viewer", "editor"]) })).max(50).default([]),
});

export async function POST(request: NextRequest) {
  const who = await requireAdmin(request);
  if (who instanceof NextResponse) return who;
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, body.error.issues[0].message);
  try {
    return ok({ link: await createInvitation(who, body.data, appUrl(request)) });
  } catch (error) {
    if (error instanceof InviteError) return fail(400, error.message);
    console.error("invitation failed", error);
    return fail(500, "The invitation could not be created.");
  }
}

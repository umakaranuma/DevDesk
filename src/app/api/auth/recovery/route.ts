import type { NextRequest } from "next/server";
import { z } from "zod";
import { appUrl, fail, ok, rateLimited, sameOrigin } from "@/lib/server/http";
import { serverClient } from "@/lib/supabase/server";

const Body = z.object({ email: z.email().max(320) });

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail(403, "Request blocked.");
  if (rateLimited(request, "recovery", 5)) return fail(429, "Too many requests. Wait a minute and try again.");
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "Enter a valid email address.");
  const db = await serverClient();
  await db.auth.resetPasswordForEmail(body.data.email, {
    redirectTo: `${appUrl(request)}/auth/confirm?next=/reset/update`,
  });
  // The same answer whether or not the account exists.
  return ok();
}

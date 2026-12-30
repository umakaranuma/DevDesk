import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, ok, rateLimited, sameOrigin } from "@/lib/server/http";
import { adminClient, hasAdminKey, serverClient } from "@/lib/supabase/server";

const Body = z.object({ identifier: z.string().trim().min(1).max(320), password: z.string().min(1).max(200) });

const GENERIC = "The email, username or password is not correct.";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail(403, "Request blocked.");
  if (rateLimited(request, "login", 10)) return fail(429, "Too many attempts. Wait a minute and try again.");
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "Enter your email or username and password.");

  let email = body.data.identifier;
  if (!email.includes("@")) {
    // Usernames are resolved on the server only; the matching email is never returned.
    if (!hasAdminKey()) return fail(401, "Username sign-in is not set up yet. Use your email address.");
    const { data } = await adminClient()
      .from("profiles")
      .select("email")
      .eq("username_normalized", email.toLowerCase())
      .maybeSingle();
    if (!data) return fail(401, GENERIC);
    email = data.email;
  }

  const db = await serverClient();
  const { error } = await db.auth.signInWithPassword({ email, password: body.data.password });
  if (error) return fail(401, error.status === 429 ? "Too many attempts. Try again shortly." : GENERIC);
  return ok();
}

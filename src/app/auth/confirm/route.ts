import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { serverClient } from "@/lib/supabase/server";

/** Landing point for Supabase recovery links (both the code and token-hash styles). */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = url.searchParams.get("next") ?? "/today";
  // Only relative paths, so a crafted link cannot send someone elsewhere.
  const target = next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/today";
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  const db = await serverClient();
  let failed = true;
  if (code) failed = !!(await db.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) failed = !!(await db.auth.verifyOtp({ token_hash: tokenHash, type })).error;

  return NextResponse.redirect(new URL(failed ? "/reset?expired=1" : target, request.url));
}

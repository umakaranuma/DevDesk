import { NextResponse, type NextRequest } from "next/server";
import { fail, sameOrigin } from "@/lib/server/http";
import { serverClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail(403, "Request blocked.");
  const db = await serverClient();
  await db.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL("/login", request.url), 303);
}

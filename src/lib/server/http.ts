import "server-only";
import { createHash } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { hasAdminKey, serverClient } from "../supabase/server";
import type { Role } from "../types";

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
export const ok = (data: Record<string, unknown> = {}) => NextResponse.json(data);

export const NEEDS_SECRET =
  "This needs the server secret key. Add SUPABASE_SECRET_KEY to .env.local and restart the app.";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export function appUrl(request: NextRequest): string {
  return (process.env.APP_URL || request.nextUrl.origin).replace(/\/$/, "");
}

/** Cookie-authenticated POSTs must come from this app. */
export function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return origin === request.nextUrl.origin || origin === appUrl(request) || new URL(origin).host === request.headers.get("host");
}

/**
 * Best-effort limiter for a single server instance. Supabase Auth applies its own
 * limits as well; use a shared store if the app runs on several instances.
 */
const hits = new Map<string, number[]>();
export function rateLimited(request: NextRequest, scope: string, max: number, windowMs = 60_000): boolean {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > max;
}

export interface Caller {
  user: User;
  workspaceId: string;
  role: Role;
}

/** The signed-in, active member, checked against the database on every request. */
export async function caller(): Promise<Caller | null> {
  const db = await serverClient();
  const { data } = await db.auth.getUser();
  if (!data.user) return null;
  const { data: membership } = await db
    .from("workspace_members")
    .select("workspace_id, role")
    .eq("user_id", data.user.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (!membership) return null;
  return { user: data.user, workspaceId: membership.workspace_id, role: membership.role as Role };
}

export async function requireAdmin(request: NextRequest): Promise<Caller | NextResponse> {
  if (!sameOrigin(request)) return fail(403, "Request blocked.");
  const who = await caller();
  if (!who) return fail(401, "Sign in again.");
  if (who.role !== "owner" && who.role !== "admin") return fail(403, "Only an owner or admin can do this.");
  if (!hasAdminKey()) return fail(503, NEEDS_SECRET);
  return who;
}

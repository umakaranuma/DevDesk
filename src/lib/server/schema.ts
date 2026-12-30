import "server-only";

/** True when the migrations have not been run yet (the API cannot find the core tables). */
export async function schemaMissing(): Promise<boolean> {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/workspaces?select=id&limit=0`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
      cache: "no-store",
    });
    if (response.status !== 404) return false;
    const body = await response.json();
    return body?.code === "PGRST205" || body?.code === "42P01";
  } catch {
    return false;
  }
}

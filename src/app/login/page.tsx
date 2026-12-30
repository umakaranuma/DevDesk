import Link from "next/link";
import { AuthFrame } from "@/components/auth-frame";
import { schemaMissing } from "@/lib/server/schema";
import { LoginForm } from "./form";

export const metadata = { title: "Sign in · DevDesk" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ next }, needsSetup] = await Promise.all([searchParams, schemaMissing()]);
  const target = next?.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/today";
  return (
    <AuthFrame title="Welcome back" subtitle="Sign in to your company workspace.">
      {needsSetup && (
        <Link href="/setup" className="mb-4 block rounded-xl bg-warning-soft px-4 py-3 text-sm font-semibold text-warning">
          The database is not set up yet. View the setup steps →
        </Link>
      )}
      <LoginForm next={target} />
    </AuthFrame>
  );
}

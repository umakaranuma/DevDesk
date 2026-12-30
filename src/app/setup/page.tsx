import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { schemaMissing } from "@/lib/server/schema";

export const metadata = { title: "Setup · DevDesk" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (!(await schemaMissing())) redirect("/login");
  const steps = [
    <>Open your Supabase project, then <b>SQL Editor</b>. Paste all of <code>supabase/setup.sql</code> and press <b>Run</b>.</>,
    <>Under <b>Authentication › Users</b>, choose <b>Add user</b>. Enter your email and a password, with <b>Auto confirm</b> on.</>,
    <>Back in the SQL Editor run:<code className="mt-2 block overflow-x-auto whitespace-pre rounded-lg bg-surface-2 p-3 text-xs">{`select app.bootstrap_owner(\n  'you@company.com', 'Your Name', 'yourname'\n);`}</code></>,
    <>Under <b>Authentication › Sign In / Providers</b>, turn off <b>Allow new users to sign up</b>.</>,
    <>Reload this page and sign in.</>,
  ];
  return (
    <AuthFrame title="Finish setup" subtitle="The database tables have not been created yet. This is a one-time step.">
      <ol className="space-y-4">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary">{i + 1}</span>
            <div className="min-w-0 flex-1">{step}</div>
          </li>
        ))}
      </ol>
      <Link href="/setup" className="mt-6 inline-block text-sm font-semibold text-primary hover:underline">Check again</Link>
    </AuthFrame>
  );
}

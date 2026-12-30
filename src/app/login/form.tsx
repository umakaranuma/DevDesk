"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/password-input";
import { Button, Field, Input } from "@/components/ui/kit";

export function LoginForm({ next }: { next: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: form.get("identifier"), password: form.get("password") }),
      });
      if (response.ok) {
        // Full navigation: nothing from a previous account stays in memory.
        window.location.assign(next);
        return;
      }
      setError((await response.json()).error ?? "Sign-in failed.");
    } catch {
      setError("Cannot reach the server. Check your connection.");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email or username">
        <Input name="identifier" required autoFocus autoComplete="username" placeholder="you@company.com" className="!h-11" />
      </Field>
      <Field label="Password">
        <PasswordInput name="password" required autoComplete="current-password" />
      </Field>
      {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
      <Button type="submit" variant="primary" busy={busy} className="!h-11 w-full">Sign in</Button>
      <div className="flex flex-wrap justify-between gap-2 text-[13px] text-subtle">
        <Link href="/reset" className="font-semibold text-primary hover:underline">Forgot password?</Link>
        <span>No account? Contact your administrator.</span>
      </div>
    </form>
  );
}

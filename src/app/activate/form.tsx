"use client";
import { useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/password-input";
import { Button, Field, Input } from "@/components/ui/kit";

export function ActivateForm({ token, email, name }: { token: string; email: string; name: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get("password") !== form.get("confirm")) return setError("The passwords do not match.");
    setBusy(true);
    setError("");
    const response = await fetch("/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password: form.get("password") }),
    });
    if (response.ok) return window.location.assign("/today");
    setError((await response.json()).error ?? "Activation failed.");
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Account" hint={name}><Input value={email} readOnly className="!h-11" /></Field>
      <Field label="New password" hint="At least 10 characters.">
        <PasswordInput name="password" required minLength={10} autoComplete="new-password" autoFocus />
      </Field>
      <Field label="Confirm password"><PasswordInput name="confirm" required minLength={10} autoComplete="new-password" /></Field>
      <label className="flex items-start gap-2 text-[13px] text-muted">
        <input type="checkbox" required className="mt-0.5 size-4 accent-[var(--primary)]" />
        I accept access to this company workspace and will use a password unique to it.
      </label>
      {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
      <Button type="submit" variant="primary" busy={busy} className="!h-11 w-full">Activate account</Button>
    </form>
  );
}

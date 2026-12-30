"use client";
import { useState, type FormEvent } from "react";
import { AuthFrame } from "@/components/auth-frame";
import { PasswordInput } from "@/components/password-input";
import { Button, Field } from "@/components/ui/kit";
import { supabase } from "@/lib/supabase/client";

/** Reached through a verified recovery link, which signs the user in for this one step. */
export default function UpdatePasswordPage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== form.get("confirm")) return setError("The passwords do not match.");
    setBusy(true);
    setError("");
    const { error: updateError } = await supabase().auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message);
      setBusy(false);
      return;
    }
    await supabase().auth.signOut({ scope: "others" });
    window.location.assign("/today");
  };

  return (
    <AuthFrame title="Choose a new password" subtitle="Use at least 10 characters that you do not use anywhere else.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="New password"><PasswordInput name="password" required minLength={10} autoComplete="new-password" autoFocus /></Field>
        <Field label="Confirm password"><PasswordInput name="confirm" required minLength={10} autoComplete="new-password" /></Field>
        {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
        <Button type="submit" variant="primary" busy={busy} className="!h-11 w-full">Update password</Button>
      </form>
    </AuthFrame>
  );
}

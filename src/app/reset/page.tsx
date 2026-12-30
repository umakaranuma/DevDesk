"use client";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AuthFrame } from "@/components/auth-frame";
import { Button, Field, Input } from "@/components/ui/kit";

export default function ResetPage() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    document.title = "Reset password · DevDesk";
    setExpired(new URLSearchParams(window.location.search).has("expired"));
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: new FormData(event.currentTarget).get("email") }),
      });
      if (response.ok) setSent(true);
      else setError((await response.json()).error);
    } catch {
      setError("Cannot reach the server. Check your connection.");
    }
    setBusy(false);
  };

  return (
    <AuthFrame title="Reset your password" subtitle="Request a secure recovery link to your account email.">
      {expired && !sent && (
        <p className="mb-4 rounded-lg bg-warning-soft px-3 py-2 text-sm font-medium text-warning">
          That link has expired or was already used. Request a new one below.
        </p>
      )}
      {sent ? (
        <div className="rounded-xl bg-success-soft p-4 text-success" role="status">
          <MailCheck className="size-6" />
          <p className="mt-2 text-sm font-semibold">If that account is eligible, instructions are on their way.</p>
          <p className="mt-1 text-sm">Open the link in this same browser.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email address"><Input name="email" type="email" required autoFocus autoComplete="email" className="!h-11" /></Field>
          {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
          <Button type="submit" variant="primary" busy={busy} className="!h-11 w-full">Send reset link</Button>
        </form>
      )}
      <Link href="/login" className="mt-5 inline-block text-[13px] font-semibold text-primary hover:underline">← Return to sign in</Link>
    </AuthFrame>
  );
}

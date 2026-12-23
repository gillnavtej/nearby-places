"use client";
import { useState } from "react";
import Link from "next/link";
import { apiFetch, ApiError } from "@/lib/api";
import { Button, Field, inputCls } from "@/components/admin/ui";
import { AuthCard, Notice } from "@/components/admin/AuthCard";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ message: string }>("/auth/password-reset/", { method: "POST", body: JSON.stringify({ email: email.trim() }) });
      setSent(r.message);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError("Too many requests. Try again later.");
      else if (err instanceof ApiError && err.fields?.email) setError("Enter a valid email address.");
      else setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Forgot your password?" subtitle="Admin panel">
      {sent ? (
        <>
          <Notice tone="success">{sent}</Notice>
          <p className="text-xs text-muted">Check your inbox and spam folder. Running it locally? The email arrives in the test inbox at <a href="http://localhost:8025" target="_blank" rel="noreferrer" className="underline">localhost:8025</a>.</p>
        </>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-muted">Enter the email on your admin account and we&apos;ll send a link to choose a new password.</p>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field label="Email" htmlFor="email">
            <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
          </Field>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</Button>
        </form>
      )}
      <Link href="/admin/login" className="block text-center text-xs text-muted hover:text-[var(--ink)]">Back to sign in</Link>
    </AuthCard>
  );
}

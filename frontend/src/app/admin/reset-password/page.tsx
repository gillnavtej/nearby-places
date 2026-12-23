"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { Button, Field } from "@/components/admin/ui";
import { AuthCard, Notice } from "@/components/admin/AuthCard";
import { PasswordInput, PasswordRules, passwordProblems } from "@/components/admin/PasswordInput";

function ResetForm() {
  const params = useSearchParams();
  const uid = params.get("uid") || "";
  const token = params.get("token") || "";
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!uid || !token) {
    return (
      <>
        <Notice tone="error">This reset link is incomplete. Open the link from the email again, or ask for a new one.</Notice>
        <Link href="/admin/forgot-password" className="block text-center text-sm text-[var(--color-accent)]">Ask for a new link</Link>
      </>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (pw !== confirm) return setFieldErrors({ new_password_confirm: ["The two passwords don't match."] });
    if (passwordProblems(pw).length) return setFieldErrors({ new_password: passwordProblems(pw) });
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await apiFetch("/auth/password-reset/confirm/", { method: "POST", body: JSON.stringify({ uid, token, new_password: pw, new_password_confirm: confirm }) });
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.fields) setFieldErrors(err.fields);
      else if (err instanceof ApiError && err.status === 429) setError("Too many attempts. Try again later.");
      else setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <>
        <Notice tone="success">Your password has been changed. Any other signed-in sessions were signed out.</Notice>
        <Link href="/admin/login" className="block"><Button className="w-full">Sign in</Button></Link>
      </>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? (
        <Notice tone="error">
          {error}{" "}
          {/expired|invalid/i.test(error) ? <Link href="/admin/forgot-password" className="underline">Ask for a new link</Link> : null}
        </Notice>
      ) : null}
      <Field label="New password" htmlFor="np" error={fieldErrors.new_password?.join(" ")}>
        <PasswordInput id="np" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <PasswordRules value={pw} />
      <Field label="Confirm new password" htmlFor="cp" error={fieldErrors.new_password_confirm?.join(" ")}>
        <PasswordInput id="cp" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Saving…" : "Set new password"}</Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password" subtitle="Admin panel">
      <Suspense><ResetForm /></Suspense>
      <Link href="/admin/login" className="block text-center text-xs text-muted hover:text-[var(--ink)]">Back to sign in</Link>
    </AuthCard>
  );
}

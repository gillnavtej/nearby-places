"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { adminFetch, changePassword, logout } from "@/lib/adminAuth";
import { ApiError } from "@/lib/api";
import { Button, Card, Field, PageHeader } from "@/components/admin/ui";
import { Notice } from "@/components/admin/AuthCard";
import { PasswordInput, PasswordRules, passwordProblems } from "@/components/admin/PasswordInput";

type Me = { id: number; username: string; email: string; is_staff: boolean; last_login: string | null };

export default function AccountPage() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => adminFetch<Me>("/auth/me/"), staleTime: 600_000 });
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const username = me.data?.username ?? "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setSaved(false);
    setError(null);
    if (pw !== confirm) return setFieldErrors({ new_password_confirm: ["The two passwords don't match."] });
    if (passwordProblems(pw, username).length) return setFieldErrors({ new_password: passwordProblems(pw, username) });
    setFieldErrors({});
    setBusy(true);
    try {
      await changePassword(current, pw, confirm);
      setCurrent(""); setPw(""); setConfirm("");
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.fields) setFieldErrors(err.fields);
      else setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 max-w-xl">
      <PageHeader title="Account" subtitle="Your admin profile and password" />
      <Card className="p-5 space-y-3">
        <h2 className="font-medium">Profile</h2>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
          <dt className="text-muted">Username</dt><dd className="font-medium" data-testid="account-username">{me.data?.username ?? "…"}</dd>
          <dt className="text-muted">Email</dt><dd>{me.data ? (me.data.email || <span className="text-muted">Not set (needed for password reset)</span>) : "…"}</dd>
          <dt className="text-muted">Role</dt><dd>{me.data?.is_staff ? "Administrator" : "…"}</dd>
          <dt className="text-muted">Last sign-in</dt><dd>{me.data?.last_login ? new Date(me.data.last_login).toLocaleString() : "—"}</dd>
        </dl>
      </Card>
      <Card className="p-5">
        <form onSubmit={submit} className="space-y-4">
          <div>
            <h2 className="font-medium">Change password</h2>
            <p className="text-xs text-muted">You stay signed in here; every other device and browser is signed out.</p>
          </div>
          {saved ? <Notice tone="success">Password changed. Other sessions have been signed out.</Notice> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field label="Current password" htmlFor="cur" error={fieldErrors.current_password?.join(" ")}>
            <PasswordInput id="cur" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field label="New password" htmlFor="np" error={fieldErrors.new_password?.join(" ")}>
            <PasswordInput id="np" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <PasswordRules value={pw} username={username} />
          <Field label="Confirm new password" htmlFor="cp" error={fieldErrors.new_password_confirm?.join(" ")}>
            <PasswordInput id="cp" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Change password"}</Button>
        </form>
      </Card>
      <Card className="p-5 flex items-center justify-between gap-3">
        <div><h2 className="font-medium">Sign out</h2><p className="text-xs text-muted">End this session on this browser.</p></div>
        <Button variant="outline" onClick={logout}><LogOut size={14} className="mr-1.5 inline" />Sign out</Button>
      </Card>
    </div>
  );
}

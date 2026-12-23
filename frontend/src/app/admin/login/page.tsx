"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { LogoMark } from "@/components/ui/Logo";
import { login } from "@/lib/adminAuth";
import { ApiError } from "@/lib/api";
import { Button, Field, inputCls } from "@/components/admin/ui";
import { PasswordInput } from "@/components/admin/PasswordInput";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(params.get("reason") === "expired" ? "Your session ended. Please sign in again." : null);
  const [lockedFor, setLockedFor] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (lockedFor <= 0) return;
    const t = setTimeout(() => setLockedFor((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [lockedFor]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || lockedFor > 0) return;
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
      const next = params.get("next");
      router.replace(next && next.startsWith("/admin") ? next : "/admin");
    } catch (err) {
      setPassword("");
      if (err instanceof ApiError && (err.status === 423 || err.status === 429)) {
        setLockedFor(Number(err.details?.retry_after) || err.retryAfter || 900);
        setError("Too many attempts.");
      } else if (err instanceof ApiError && err.status === 0) setError("Couldn't reach the server. Check your connection.");
      else if (err instanceof ApiError && [502, 503, 504].includes(err.status))
        setError("The server is starting up (free hosting pauses it when idle). Try again in about a minute.");
      else setError(err instanceof ApiError && err.status === 401 ? "Username or password is incorrect." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const mm = Math.floor(lockedFor / 60), ss = String(lockedFor % 60).padStart(2, "0");
  return (
    <main className="min-h-dvh flex items-center justify-center p-4 surface">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl float-card p-7 space-y-4">
        <div className="flex items-center gap-2">
          <LogoMark size={36} />
          <div><h1 className="font-semibold leading-tight">Sign in to nearby<span className="text-[var(--color-accent)]">.</span></h1><p className="text-xs text-muted">Admin panel</p></div>
        </div>
        {error ? (
          <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
            {error}{lockedFor > 0 ? <> Try again in <span className="mono">{mm}:{ss}</span>.</> : null}
          </p>
        ) : null}
        <Field label="Username" htmlFor="u"><input id="u" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} className={inputCls} /></Field>
        <Field label="Password" htmlFor="p"><PasswordInput id="p" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="flex justify-end -mt-2"><Link href="/admin/forgot-password" className="text-xs text-[var(--color-accent)] hover:underline">Forgot password?</Link></div>
        <Button type="submit" className="w-full" disabled={busy || lockedFor > 0}>{busy ? "Signing in…" : "Sign in"}</Button>
        <Link href="/" className="block text-center text-xs text-muted hover:text-[var(--ink)]">Back to the map</Link>
      </form>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}

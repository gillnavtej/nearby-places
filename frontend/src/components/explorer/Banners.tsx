"use client";
import { useEffect } from "react";
import { useNow, useOnline } from "@/lib/hooks";
import { useUI } from "@/store/ui";

/** Rate-limit countdown (F9): shown while blocked, then "Ready" for a moment. */
export function RateLimitBanner() {
  const blockedUntil = useUI((s) => s.blockedUntil);
  const unblock = useUI((s) => s.unblock);
  const now = useNow(250, !!blockedUntil);
  const left = blockedUntil ? Math.ceil((blockedUntil - now) / 1000) : 0;
  useEffect(() => {
    if (blockedUntil && left <= 0) unblock();
  }, [blockedUntil, left, unblock]);
  if (!blockedUntil || left <= 0) return null;
  return (
    <div role="status" aria-live="polite" className="mx-3 mt-2 rounded-lg bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 border border-amber-200 dark:border-amber-900 px-3 py-2 text-sm">
      You&apos;re searching too fast. Try again in <span className="mono font-semibold">{left} s</span>.
    </div>
  );
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="mx-3 mt-2 rounded-lg bg-[var(--surface)] border border-line px-3 py-2 text-sm">
      You&apos;re offline — showing your last results.
    </div>
  );
}

/** Free hosting puts the API to sleep when idle; the first request wakes it (about a minute). */
export function WakingBanner() {
  const waking = useUI((s) => s.waking);
  const online = useOnline();
  if (!waking || !online) return null;
  return (
    <div role="status" aria-live="polite" className="mx-3 mt-2 flex items-start gap-2.5 rounded-lg border border-line bg-[var(--accent-soft)] px-3 py-2.5 text-sm">
      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--color-accent)] pulse-dot" aria-hidden />
      <span>
        <span className="font-medium">Starting up the server…</span>{" "}
        <span className="text-muted">The free hosting pauses it when nobody is using it. This takes up to a minute, and results appear by themselves.</span>
      </span>
    </div>
  );
}

import type { ReactNode } from "react";
import { LogoMark } from "@/components/ui/Logo";

/** Shared frame for the signed-out admin pages (sign in, forgot password, reset password). */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="min-h-dvh flex items-center justify-center p-4 surface">
      <div className="w-full max-w-sm rounded-2xl float-card p-7 space-y-4">
        <div className="flex items-center gap-2">
          <LogoMark size={36} />
          <div>
            <h1 className="font-semibold leading-tight">{title}</h1>
            <p className="text-xs text-muted">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}

export function Notice({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  const cls = tone === "error"
    ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
    : "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300";
  return <p role={tone === "error" ? "alert" : "status"} className={`rounded-lg px-3 py-2 text-sm ${cls}`}>{children}</p>;
}

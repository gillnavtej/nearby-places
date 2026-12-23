"use client";
import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { inputCls } from "./ui";

/** Password field with a show/hide button (keyboard reachable, announced to screen readers). */
export function PasswordInput({ className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input {...rest} type={shown ? "text" : "password"} className={`${inputCls} pr-10 ${className ?? ""}`} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-[var(--ink)]"
      >
        {shown ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

/** Mirrors the server's rules so people see problems before submitting. The server stays the authority. */
export function passwordProblems(pw: string, username = ""): string[] {
  const out: string[] = [];
  if (pw.length < 10) out.push("At least 10 characters");
  if (pw && /^\d+$/.test(pw)) out.push("Not only numbers");
  if (username && pw.toLowerCase().includes(username.toLowerCase())) out.push("Shouldn't contain your username");
  return out;
}

export function PasswordRules({ value, username }: { value: string; username?: string }) {
  const problems = passwordProblems(value, username);
  const rules = ["At least 10 characters", "Not only numbers", "Not a common password like “password123”"];
  return (
    <ul className="space-y-0.5 text-xs text-muted" aria-live="polite">
      {rules.map((r) => {
        const ok = value.length > 0 && !problems.includes(r);
        return <li key={r} className={ok ? "text-emerald-700 dark:text-emerald-400" : undefined}>{ok ? "✓" : "•"} {r}</li>;
      })}
      {problems.filter((p) => !rules.includes(p)).map((p) => <li key={p} className="text-rose-600">• {p}</li>)}
    </ul>
  );
}

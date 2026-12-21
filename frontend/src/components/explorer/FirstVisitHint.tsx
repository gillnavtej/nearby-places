"use client";
import { useEffect, useState } from "react";
import { MousePointerClick, X } from "lucide-react";

const KEY = "nearby-hint-seen";

/** One-time tip about searching from any point on the map. */
export default function FirstVisitHint({ touch }: { touch: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(KEY) === "1";
    } catch {}
    if (seen) return;
    const t = setTimeout(() => setShow(true), 1500);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  const close = () => {
    setShow(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  };
  return (
    <div role="status" className="fade-in glass rounded-full pl-3 pr-1.5 py-1.5 flex items-center gap-2 text-xs">
      <MousePointerClick size={14} className="text-[var(--color-accent)] shrink-0" />
      <span>{touch ? "Long-press the map" : "Right-click the map"} to search around any point.</span>
      <button onClick={close} aria-label="Dismiss tip" className="rounded-full p-1 hover:bg-[var(--surface)]"><X size={13} /></button>
    </div>
  );
}

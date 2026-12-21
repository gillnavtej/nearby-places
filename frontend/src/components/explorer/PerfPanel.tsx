"use client";
import { Gauge, X } from "lucide-react";
import { useEffect } from "react";
import { useUI } from "@/store/ui";

/** Shows caching and rate limiting live, from response headers only (F13). */
export default function PerfPanel({ resultCount, sorted }: { resultCount: number | null; sorted: string }) {
  const perf = useUI((s) => s.perf);
  const open = useUI((s) => s.perfOpen);
  const toggle = useUI((s) => s.togglePerf);
  const rate = useUI((s) => s.rate);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      if (e.key === "p" || e.key === "P") toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  if (!open) {
    return (
      <button onClick={toggle} className="glass rounded-full p-2.5 shadow-lg" aria-label="Show performance panel (P)" title="Performance panel (P)">
        <Gauge size={18} />
      </button>
    );
  }
  const reads = perf.filter((p) => p.cache);
  const hits = reads.filter((p) => p.cache === "HIT").length;
  const ratio = rate ? rate.remaining / rate.limit : 1;
  const barColor = ratio <= 0 ? "#ef4444" : ratio <= 0.2 ? "#f59e0b" : "#22c55e";
  return (
    <div className="w-[280px] rounded-xl bg-[#0b0d10]/90 text-[#e6e8eb] shadow-xl backdrop-blur p-3 mono text-[11.5px]" role="region" aria-label="Performance panel">
      <div className="flex items-center justify-between mb-2">
        <span className="font-semibold tracking-wider text-[10.5px] text-[#9aa4b2]">LIVE API</span>
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-green-400" aria-hidden />
          <button onClick={toggle} aria-label="Hide performance panel" className="text-[#9aa4b2] hover:text-white"><X size={13} /></button>
        </span>
      </div>
      <ul className="space-y-1">
        {perf.slice(0, 5).map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <span className="flex-1 truncate text-[#c8ced6]">{p.path.replace("GET ", "")}</span>
            <span className="w-14 text-right">{p.ms} ms</span>
            <span className={`w-10 text-right font-semibold ${p.cache === "HIT" ? "text-green-400" : p.cache === "MISS" ? "text-amber-400" : "text-[#9aa4b2]"}`}>
              {p.cache ?? p.status}
            </span>
          </li>
        ))}
        {perf.length === 0 ? <li className="text-[#9aa4b2]">Waiting for requests…</li> : null}
      </ul>
      <div className="mt-2.5 pt-2 border-t border-white/10 space-y-1">
        <div className="flex justify-between"><span className="text-[#9aa4b2]">Cache hit rate</span><span>{reads.length ? Math.round((hits / reads.length) * 100) : 0}%</span></div>
        <div className="flex justify-between items-center">
          <span className="text-[#9aa4b2]">Searches left</span>
          <span className="flex items-center gap-2">
            {rate ? `${rate.remaining} / ${rate.limit}` : "—"}
            <span className="h-1.5 w-12 rounded-full bg-white/10 overflow-hidden">
              <span className="block h-full" style={{ width: `${Math.max(0, ratio) * 100}%`, background: barColor }} />
            </span>
          </span>
        </div>
        <div className="flex justify-between"><span className="text-[#9aa4b2]">Results</span><span>{resultCount ?? "—"} · {sorted}</span></div>
      </div>
    </div>
  );
}

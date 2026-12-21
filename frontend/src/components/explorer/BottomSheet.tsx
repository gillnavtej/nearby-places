"use client";
import { useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

const SNAPS = { peek: 112, half: 0.5, full: 0.92 } as const;
export type SheetState = keyof typeof SNAPS;

/** Apple Maps-style sheet for small screens: peek / half / full; the map stays usable above it. */
export default function BottomSheet({ state, onState, header, children }: { state: SheetState; onState: (s: SheetState) => void; header: React.ReactNode; children: React.ReactNode }) {
  const startY = useRef<number | null>(null);
  const [drag, setDrag] = useState(0);
  const height = state === "peek" ? `${SNAPS.peek}px` : `${SNAPS[state] * 100}dvh`;
  const order: SheetState[] = ["peek", "half", "full"];
  return (
    <section
      className="lg:hidden fixed inset-x-0 bottom-0 z-[800] panel overflow-hidden border-t border-line rounded-t-[20px] shadow-[0_-8px_24px_rgba(0,0,0,.12)] flex flex-col transition-[height] duration-[250ms]"
      style={{ height: `calc(${height} - ${drag}px)` }}
      aria-label="Results"
    >
      <button
        onClick={() => onState(state === "peek" ? "half" : "peek")}
        className="absolute right-3 top-2 z-10 inline-flex items-center gap-1 rounded-full fill-surface px-2.5 py-1 text-xs font-medium"
        aria-label={state === "peek" ? "Show results" : "Minimise results"}
        aria-expanded={state !== "peek"}
      >
        {state === "peek" ? <><ChevronUp size={14} /> Results</> : <><ChevronDown size={14} /> Minimise</>}
      </button>
      <div
        className="pt-2 pb-1 cursor-grab touch-none"
        onPointerDown={(e) => { startY.current = e.clientY; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (startY.current !== null) setDrag(e.clientY - startY.current); }}
        onPointerUp={() => {
          const i = order.indexOf(state);
          if (drag < -40) onState(order[Math.min(i + 1, 2)]);
          else if (drag > 40) onState(order[Math.max(i - 1, 0)]);
          startY.current = null;
          setDrag(0);
        }}
      >
        <button
          className="mx-auto block h-1.5 w-10 rounded-full bg-[var(--line)]"
          aria-label="Resize results panel"
          onClick={() => onState(order[(order.indexOf(state) + 1) % 3])}
        />
      </div>
      <div className="px-3">{header}</div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">{children}</div>
    </section>
  );
}

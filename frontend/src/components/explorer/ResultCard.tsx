"use client";
import { useEffect, useRef } from "react";
import { formatDistance } from "@/lib/format";
import type { CategoryMini } from "@/lib/types";
import { CategoryBadge, Stars } from "@/components/ui/CategoryDot";
import { useUI } from "@/store/ui";

export type ResultItem = { id: string; name: string; category?: CategoryMini; rating: number | null; distanceKm: number | null; rank?: number };

export default function ResultCard({ item, onOpen }: { item: ResultItem; onOpen: (id: string) => void }) {
  const selected = useUI((s) => s.selectedId === item.id);
  const hovered = useUI((s) => s.hoveredId === item.id);
  const hover = useUI((s) => s.hover);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (hovered || selected) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [hovered, selected]);
  const distance = formatDistance(item.distanceKm);
  return (
    <button
      ref={ref}
      onClick={() => onOpen(item.id)}
      onMouseEnter={() => hover(item.id)}
      onMouseLeave={() => hover(null)}
      onFocus={() => hover(item.id)}
      aria-label={`${item.name}, ${item.category?.name ?? ""}${distance ? `, ${distance}` : ""}`}
      className={`w-full text-left flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
        selected ? "border-[var(--color-accent)]/40 bg-[var(--accent-soft)]" : hovered ? "border-line bg-[var(--surface)]" : "border-transparent hover:bg-[var(--surface)]"
      }`}
    >
      {item.rank ? (
        <span className="mono inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: item.category?.color || "#64748B" }}>
          {item.rank}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-[14px] tracking-[-0.01em]">{item.name}</span>
        <span className="mt-0.5 flex items-center gap-2">
          <CategoryBadge cat={item.category} />
          <span className="text-muted">·</span>
          <Stars rating={item.rating} />
        </span>
      </span>
      {distance ? <span className="mono text-xs shrink-0" data-testid="distance">{distance}</span> : null}
    </button>
  );
}

export function ResultSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-0.5 p-1" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ opacity: 1 - i * 0.12 }}>
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5" style={{ width: `${[62, 48, 70, 55, 40][i % 5]}%` }} />
            <div className="flex items-center gap-2">
              <div className="skeleton h-4 w-16 !rounded-full" />
              <div className="skeleton h-3 w-8" />
            </div>
          </div>
          <div className="skeleton h-3 w-10" />
        </div>
      ))}
    </div>
  );
}

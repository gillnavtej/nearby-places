"use client";
import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { iconSvg } from "@/components/ui/icons";
import type { Category } from "@/lib/types";
import { useUI } from "@/store/ui";

/** Chips with counts; over 6 categories -> top 5 + "More" with search (A5, CAT-2). */
export default function CategoryChips({ categories, counts, disabled }: { categories: Category[]; counts?: Record<string, number>; disabled?: boolean }) {
  const selected = useUI((s) => s.selectedCategories);
  const toggle = useUI((s) => s.toggleCategory);
  const setCategories = useUI((s) => s.setCategories);
  const [moreOpen, setMoreOpen] = useState(false);
  const [filter, setFilter] = useState("");

  const visible = useMemo(() => {
    // Show groups and top-level categories as chips; children live under "More".
    const top = categories.filter((c) => !c.group);
    const count = (c: Category) => counts?.[c.slug] ?? c.count;
    return [...top].sort((a, b) => count(b) - count(a));
  }, [categories, counts]);
  const shown = visible.length > 6 ? visible.slice(0, 5) : visible;
  const rest = visible.length > 6 ? categories.filter((c) => !shown.includes(c)) : categories.filter((c) => c.group);
  const truncate = (s: string) => (s.length > 20 ? `${s.slice(0, 19)}…` : s);
  const chip = (c: Category) => {
    const on = selected.includes(c.slug);
    const n = counts?.[c.slug] ?? c.count;
    return (
      <button
        key={c.slug}
        disabled={disabled}
        onClick={() => toggle(c.slug)}
        aria-pressed={on}
        title={c.name}
        className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
          on ? "text-white border-transparent" : "border-line hover:bg-[var(--surface)]"
        }`}
        style={on ? { background: c.color } : undefined}
      >
        <span
          aria-hidden
          className="inline-flex h-4 w-4 items-center justify-center rounded-full"
          style={{ background: on ? "rgba(255,255,255,.25)" : c.color }}
          dangerouslySetInnerHTML={{ __html: iconSvg(c.icon, c.name, 10) }}
        />
        {truncate(c.name)}
        <span className={`mono ${on ? "opacity-90" : "text-muted"}`}>{n}</span>
      </button>
    );
  };

  if (!categories.length) return null; // CAT-1
  return (
    <div className="relative">
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <button
          disabled={disabled}
          onClick={() => setCategories([])}
          aria-pressed={selected.length === 0}
          className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
            selected.length === 0 ? "bg-[var(--ink)] text-[var(--bg)] border-transparent" : "border-line hover:bg-[var(--surface)]"
          }`}
        >
          All
        </button>
        {shown.map(chip)}
        {rest.length ? (
          <button
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            className="shrink-0 inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-medium hover:bg-[var(--surface)]"
          >
            More <ChevronDown size={12} />
          </button>
        ) : null}
      </div>
      {moreOpen ? (
        <div className="absolute left-0 right-0 top-full mt-1 z-[600] rounded-xl border border-line panel shadow-lg p-2">
          <input
            autoFocus
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setMoreOpen(false)}
            placeholder="Find a category"
            className="w-full rounded-md border border-line bg-transparent px-2 py-1.5 text-sm mb-2"
          />
          <div className="flex flex-wrap gap-1.5 max-h-48 overflow-auto">
            {rest.filter((c) => c.name.toLowerCase().includes(filter.toLowerCase())).map(chip)}
          </div>
        </div>
      ) : null}
    </div>
  );
}

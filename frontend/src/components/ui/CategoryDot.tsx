import { iconSvg } from "./icons";
import type { CategoryMini } from "@/lib/types";

export function CategoryBadge({ cat, size = "sm" }: { cat?: CategoryMini; size?: "sm" | "md" }) {
  if (!cat) return null;
  const d = size === "sm" ? 18 : 22;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium">
      <span
        aria-hidden
        className="inline-flex items-center justify-center rounded-full shrink-0"
        style={{ background: cat.color || "#64748B", width: d, height: d }}
        dangerouslySetInnerHTML={{ __html: iconSvg(cat.icon, cat.name, d - 8) }}
      />
      <span>{cat.name}</span>
    </span>
  );
}

export function Stars({ rating }: { rating: number | null }) {
  if (rating === null || rating === undefined) return <span className="text-muted text-xs">No rating</span>;
  return (
    <span className="text-xs font-medium" aria-label={`Rated ${rating} out of 5`}>
      <span className="text-amber-500">★</span> {Number(rating).toFixed(1)}
    </span>
  );
}

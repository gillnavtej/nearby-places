"use client";
import Link from "next/link";
import { Navigation } from "lucide-react";
import { formatDistance } from "@/lib/format";
import type { CategoryMini } from "@/lib/types";
import { CategoryBadge, Stars } from "@/components/ui/CategoryDot";

export default function MarkerCard({
  id, name, category, rating, distanceKm, lat, lng,
}: { id: string; name: string; category?: CategoryMini; rating: number | null; distanceKm: number | null; lat: number; lng: number }) {
  const distance = formatDistance(distanceKm);
  return (
    <div className="w-[260px] p-3.5 text-[var(--ink)]">
      <p className="font-semibold text-[15px] leading-snug line-clamp-2">{name}</p>
      <div className="mt-1.5 flex items-center gap-2">
        <CategoryBadge cat={category} />
        <span className="text-muted">·</span>
        <Stars rating={rating} />
      </div>
      {distance ? <p className="mt-1.5 text-xs"><span className="mono">{distance}</span> <span className="text-muted">from you</span></p> : null}
      <div className="mt-3 flex gap-2">
        <Link href={`/services/${id}`} className="flex-1 rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-center text-xs font-semibold !text-white hover:bg-[var(--color-accent-strong)]">
          Details
        </Link>
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold !text-[var(--ink)] hover:bg-[var(--surface)]"
        >
          <Navigation size={12} /> Directions
        </a>
      </div>
    </div>
  );
}

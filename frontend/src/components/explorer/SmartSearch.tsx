"use client";
import { useMemo, useRef, useState } from "react";
import { Loader2, MapPin, Search, Crosshair } from "lucide-react";
import { toast } from "sonner";
import { ApiError, apiFetch, qs } from "@/lib/api";
import { formatDistance } from "@/lib/format";
import { parseCoordinates } from "@/lib/geo";
import { useDebounced } from "@/lib/hooks";
import { useServiceSearch } from "@/lib/queries";
import type { Category, LatLng } from "@/lib/types";
import { useUI } from "@/store/ui";

type Place = { name: string; address: string; lat: number; lng: number };

/** One box: coordinates, category words, service names, and places on Enter only (F12). */
export default function SmartSearch({ categories, from, onPoint, onOpenService }: {
  categories: Category[];
  from: LatLng | null;
  onPoint: (p: LatLng) => void;
  onOpenService: (id: string, p: LatLng) => void;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [placeMsg, setPlaceMsg] = useState<string | null>(null);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [active, setActive] = useState(0);
  const toggleCategory = useUI((s) => s.toggleCategory);
  const selected = useUI((s) => s.selectedCategories);
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmed = text.trim();
  const coords = useMemo(() => parseCoordinates(trimmed), [trimmed]);
  const debounced = useDebounced(trimmed, 250);
  const nameQuery = !coords && debounced.length >= 2 ? debounced : "";
  const services = useServiceSearch(nameQuery, from);
  const catMatches = useMemo(() => {
    if (!trimmed || coords) return [];
    const words = trimmed.toLowerCase().split(/\s+/);
    return categories.filter((c) => words.some((w) => w.length >= 2 && (c.name.toLowerCase().startsWith(w) || c.slug.startsWith(w)))).slice(0, 3);
  }, [trimmed, coords, categories]);

  async function searchPlaces() {
    if (trimmed.length < 3) return;
    setLoadingPlaces(true);
    setPlaceMsg(null);
    try {
      const r = await apiFetch<{ results: Place[] }>(`/geocode/${qs({ q: trimmed })}`);
      setPlaces(r.results);
      if (!r.results.length) setPlaceMsg(`No places found for “${trimmed}”. Tap the map instead.`);
    } catch (e) {
      setPlaces([]);
      setPlaceMsg(e instanceof ApiError ? e.message : "Place search unavailable — tap the map instead.");
    } finally {
      setLoadingPlaces(false);
    }
  }

  function choosePoint(p: LatLng) {
    onPoint(p);
    setOpen(false);
    setText(`${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`);
  }

  type Row = { key: string; label: React.ReactNode; action: () => void };
  const rows: Row[] = [];
  if (coords) {
    rows.push({ key: "coords", label: <span className="flex items-center gap-2"><Crosshair size={14} /> Search around {coords.point.lat}, {coords.point.lng}</span>, action: () => choosePoint(coords.point) });
    if (coords.swappedSuggestion) {
      const s = coords.swappedSuggestion;
      rows.push({ key: "swap", label: <span className="flex items-center gap-2 text-amber-600"><Crosshair size={14} /> Did you mean {s.lat}, {s.lng}?</span>, action: () => choosePoint(s) });
    }
  }
  catMatches.forEach((c) =>
    rows.push({
      key: `cat-${c.slug}`,
      label: <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /> {selected.includes(c.slug) ? "Showing" : "Show"} {c.name}</span>,
      action: () => { if (!selected.includes(c.slug)) toggleCategory(c.slug); setOpen(false); setText(""); },
    }),
  );
  (services.data?.results || []).forEach((s) =>
    rows.push({
      key: `svc-${s.id}`,
      label: (
        <span className="flex items-center justify-between gap-2 w-full">
          <span className="truncate">{s.name}</span>
          <span className="mono text-xs text-muted shrink-0">{formatDistance(s.distance_km) ?? s.primary_category.name}</span>
        </span>
      ),
      action: () => { onOpenService(s.id, { lat: s.latitude, lng: s.longitude }); setOpen(false); },
    }),
  );
  (places || []).forEach((p, i) =>
    rows.push({
      key: `place-${i}`,
      label: <span className="flex flex-col"><span className="flex items-center gap-2"><MapPin size={14} /> {p.name}</span><span className="text-xs text-muted pl-6">{p.address}</span></span>,
      action: () => choosePoint({ lat: p.lat, lng: p.lng }),
    }),
  );
  if (!coords && trimmed.length >= 3 && places === null) {
    rows.push({ key: "places", label: <span className="flex items-center gap-2 text-[var(--color-accent)]"><Search size={14} /> Search places for “{trimmed}” ↵</span>, action: searchPlaces });
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 focus-within:border-[var(--color-accent)] panel">
        <Search size={16} className="text-muted shrink-0" />
        <input
          ref={inputRef}
          value={text}
          maxLength={200}
          onChange={(e) => { setText(e.target.value); setPlaces(null); setPlaceMsg(null); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, rows.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Escape") setOpen(false);
            else if (e.key === "Enter") {
              e.preventDefault();
              if (!trimmed) return; // SS-1
              if (rows[active] && (active > 0 || rows[active].key !== "places")) rows[active].action();
              else if (!coords) searchPlaces();
              else choosePoint(coords.point);
            }
          }}
          placeholder="Search services, a category, or paste coordinates"
          aria-label="Search"
          role="combobox"
          aria-expanded={open && rows.length > 0}
          aria-controls="smart-search-list"
          className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
        />
        {loadingPlaces || services.isFetching ? <Loader2 size={14} className="animate-spin text-muted" /> : null}
      </div>
      {open && (rows.length > 0 || placeMsg) ? (
        <ul id="smart-search-list" role="listbox" className="absolute left-0 right-0 top-full mt-1 z-[700] rounded-xl border border-line panel shadow-lg py-1 max-h-80 overflow-auto text-sm">
          {rows.map((r, i) => (
            <li key={r.key} role="option" aria-selected={i === active}>
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={r.action}
                onMouseEnter={() => setActive(i)}
                className={`w-full text-left px-3 py-2 ${i === active ? "bg-[var(--surface)]" : ""}`}
              >
                {r.label}
              </button>
            </li>
          ))}
          {placeMsg ? <li className="px-3 py-2 text-muted text-xs">{placeMsg}</li> : null}
          {places && places.length ? <li className="px-3 pt-1 pb-1.5 text-[10px] text-muted">© OpenStreetMap contributors</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

export function notifyLocationError(reason: string) {
  const msg =
    reason === "denied"
      ? "Location is off. Tap the map or search a place to set your point."
      : reason === "insecure"
        ? "Location needs a secure (https) connection."
        : "Couldn't get your location. Tap the map or search a place instead.";
  toast(msg);
}

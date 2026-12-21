"use client";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Crosshair, Hospital, Landmark, Layers, List, Map as MapIcon } from "lucide-react";
import { CITIES, RADIUS } from "@/lib/config";
import { formatDistance, haversineKm } from "@/lib/format";
import { isNearSeededCities, snapBbox } from "@/lib/geo";
import { useDarkMode, useDebounced, useMediaQuery } from "@/lib/hooks";
import { lastView, locate, rememberView } from "@/lib/location";
import { useCategories, useNearby, useViewportServices } from "@/lib/queries";
import type { CategoryMini, LatLng } from "@/lib/types";
import { restorePanelPrefs, useUI } from "@/store/ui";
import { OfflineBanner, RateLimitBanner, WakingBanner } from "./Banners";
import BottomSheet, { type SheetState } from "./BottomSheet";
import CategoryChips from "./CategoryChips";
import MarkerCard from "./MarkerCard";
import PerfPanel from "./PerfPanel";
import ResultCard, { ResultSkeleton, type ResultItem } from "./ResultCard";
import SmartSearch, { notifyLocationError } from "./SmartSearch";
import TopBar from "./TopBar";
import FirstVisitHint from "./FirstVisitHint";
import CountUp from "@/components/ui/CountUp";
import type { MapItem } from "@/components/map/MapView";

const MapView = dynamic(() => import("@/components/map/MapView"), {
  ssr: false,
  loading: () => <div className="h-full w-full skeleton !rounded-none" aria-label="Loading map" />,
});

type Mode = "browse" | "nearby";
type Row = MapItem & { rating: number | null; distanceKm: number | null };

export default function Explorer({ mode }: { mode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [dark] = useDarkMode();
  const ui = useUI();
  const { selectedCategories, radiusKm, searchPoint, userLocation, selectedId, blockedUntil } = ui;
  const blocked = !!blockedUntil && blockedUntil > Date.now();
  const sheet = useUI((s) => s.sheet);
  const setSheet = useUI((s) => s.setSheet) as (v: SheetState) => void;
  const collapsed = useUI((s) => s.panelCollapsed);
  const setCollapsed = useUI((s) => s.setPanelCollapsed);
  const legendOpen = useUI((s) => s.legendOpen);
  const setLegendOpen = useUI((s) => s.setLegendOpen);
  const [listView, setListView] = useState(false);
  const [bbox, setBbox] = useState<string | null>(null);
  const [mapCenter, setMapCenter] = useState<LatLng | null>(null);
  const [visibleCount, setVisibleCount] = useState(50);

  // ---- initial state from URL (B5) or last view (A1)
  const initial = useMemo(() => {
    const lat = Number(params.get("lat"));
    const lng = Number(params.get("lng"));
    const city = params.get("city") === "nashik" ? "nashik" : "pune";
    if (params.get("lat") && params.get("lng") && Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng, zoom: 14, fromUrl: true, city };
    const last = typeof window !== "undefined" ? lastView() : null;
    if (last) return { ...last, fromUrl: false, city };
    return { lat: CITIES[city].lat, lng: CITIES[city].lng, zoom: CITIES[city].zoom, fromUrl: false, city };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const cats = params.get("category");
    if (cats) ui.setCategories(cats.split(",").filter(Boolean).sort());
    const r = Number(params.get("radius"));
    if (r) ui.setRadius(r);
    if (mode === "nearby") ui.setSearchPoint({ lat: initial.lat, lng: initial.lng });
    if (params.get("city") === "nashik") ui.setCity("nashik");
    if (params.get("locate") === "1") doLocate();
    return () => ui.select(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => restorePanelPrefs(), []);

  // Below 1280px wide, start with the performance panel closed so it doesn't cover the map.
  useEffect(() => {
    if (!window.matchMedia("(min-width: 1280px)").matches) useUI.setState({ perfOpen: false });
  }, []);

  // ---- keep URL in sync (shareable, back/forward restores; B5, NET-7)
  const debouncedRadius = useDebounced(radiusKm, 300);
  const debouncedPoint = useDebounced(searchPoint, 300);
  useEffect(() => {
    const p = new URLSearchParams();
    const point = mode === "nearby" ? debouncedPoint : mapCenter;
    if (point) {
      p.set("lat", point.lat.toFixed(5));
      p.set("lng", point.lng.toFixed(5));
    }
    if (mode === "nearby") p.set("radius", String(debouncedRadius));
    if (selectedCategories.length) p.set("category", selectedCategories.join(","));
    const url = `${window.location.pathname}?${p.toString()}`;
    window.history.replaceState(window.history.state, "", url);
  }, [mode, debouncedPoint, debouncedRadius, selectedCategories, mapCenter]);

  // ---- data
  const categoriesQ = useCategories();
  const catList = useMemo(() => categoriesQ.data ?? [], [categoriesQ.data]);
  const catMap = useMemo(() => Object.fromEntries(catList.map((c) => [c.slug, c as CategoryMini])), [catList]);
  const viewport = useViewportServices(mode === "browse" ? bbox : null, selectedCategories);
  const nearby = useNearby(mode === "nearby" ? debouncedPoint : null, debouncedRadius, selectedCategories, mode === "nearby" && !blocked);

  const origin: LatLng | null = mode === "nearby" ? searchPoint : userLocation;

  const items: Row[] = useMemo(() => {
    if (mode === "nearby") {
      const rows = nearby.data?.pages.flatMap((p) => p.results) ?? [];
      return rows.map((s, i) => ({
        id: s.id, name: s.name, lat: s.latitude, lng: s.longitude, category: s.primary_category.slug,
        rank: i < 99 ? i + 1 : undefined, rating: s.rating, distanceKm: s.distance_km,
      }));
    }
    const rows = viewport.data?.results ?? [];
    const withDist = rows.map((m) => ({
      id: m.id, name: m.name, lat: m.lat, lng: m.lng, category: m.primary_category, rating: m.rating,
      distanceKm: userLocation ? haversineKm(userLocation, m) : null,
    }));
    return withDist.sort((a, b) => (a.distanceKm !== null && b.distanceKm !== null ? a.distanceKm - b.distanceKm : a.name.localeCompare(b.name)));
  }, [mode, nearby.data, viewport.data, userLocation]);

  const listItems: ResultItem[] = items.slice(0, mode === "browse" ? visibleCount : undefined).map((i) => ({
    id: i.id, name: i.name, rating: i.rating, distanceKm: i.distanceKm, rank: i.rank, category: catMap[i.category] ?? undefined,
  }));
  const count = mode === "nearby" ? nearby.data?.pages[0]?.count ?? null : viewport.data ? viewport.data.results.length : null;
  const loading = mode === "nearby" ? nearby.isLoading : viewport.isLoading || (!bbox && !viewport.data);
  const error = mode === "nearby" ? nearby.error : viewport.error;

  // ---- actions
  const doLocate = useCallback(async () => {
    try {
      const pos = await locate();
      ui.setUserLocation(pos);
      ui.fly({ lat: pos.lat, lng: pos.lng, zoom: 15 });
      if (mode === "nearby") ui.setSearchPoint({ lat: pos.lat, lng: pos.lng });
      if (pos.accuracy > 1000) notifyApprox();
    } catch (e) {
      notifyLocationError((e as Error).message);
    }
  }, [mode, ui]);

  const onViewport = useCallback(
    (b: { west: number; south: number; east: number; north: number }, center: LatLng, zoom: number) => {
      setBbox(snapBbox(b));
      setMapCenter(center);
      setVisibleCount(50);
      rememberView({ lat: center.lat, lng: center.lng, zoom });
    },
    [],
  );

  const openService = (id: string, p?: LatLng) => {
    ui.select(id);
    const item = items.find((i) => i.id === id);
    const target = p ?? (item ? { lat: item.lat, lng: item.lng } : null);
    if (target) ui.fly({ ...target, zoom: Math.max(15, 15) });
    if (!isDesktop) setSheet("half");
    else if (collapsed && !p) setCollapsed(false);
  };

  const pickPoint = (p: LatLng) => {
    if (mode === "nearby") ui.setSearchPoint(p);
    else router.push(`/nearby?lat=${p.lat.toFixed(5)}&lng=${p.lng.toFixed(5)}&radius=${radiusKm}${selectedCategories.length ? `&category=${selectedCategories.join(",")}` : ""}`);
    ui.fly({ ...p });
  };

  const quick = (slug: string) => {
    const p = new URLSearchParams({ category: slug, radius: "5", locate: "1" });
    const c = mapCenter ?? CITIES[ui.city];
    p.set("lat", c.lat.toFixed(5));
    p.set("lng", c.lng.toFixed(5));
    router.push(`/nearby?${p}`);
  };

  const selected = items.find((i) => i.id === selectedId);
  const popup = useCallback(
    (id: string) => {
      const it = items.find((i) => i.id === id);
      if (!it) return null;
      return <MarkerCard id={it.id} name={it.name} category={catMap[it.category]} rating={it.rating} distanceKm={it.distanceKm} lat={it.lat} lng={it.lng} />;
    },
    [items, catMap],
  );

  // ---- panel content
  const header = (
    <div className="space-y-2.5">
      <SmartSearch categories={catList} from={origin} onPoint={pickPoint} onOpenService={openService} />
      <CategoryChips categories={catList} disabled={blocked} />
      {mode === "nearby" ? (
        <div className="flex items-center gap-3">
          <label htmlFor="radius" className="text-xs text-muted shrink-0">Radius</label>
          <input
            id="radius" type="range" min={RADIUS.min} max={RADIUS.max} step={RADIUS.step} value={radiusKm} disabled={blocked}
            onChange={(e) => ui.setRadius(Number(e.target.value))}
            className="flex-1 accent-[var(--color-accent)] disabled:opacity-50"
            aria-valuetext={`${radiusKm} kilometres`}
          />
          <span className="mono text-xs w-14 text-right">{radiusKm.toFixed(1)} km</span>
        </div>
      ) : (
        <div className="flex gap-2">
          <button onClick={() => quick("hospital")} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--surface)]">
            <Hospital size={14} className="text-rose-600" /> Nearest hospital
          </button>
          <button onClick={() => quick("atm")} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--surface)]">
            <Landmark size={14} className="text-teal-600" /> Nearest ATM
          </button>
        </div>
      )}
      <div className="flex items-center justify-between text-sm" aria-live="polite">
        <span className="font-semibold">
          {count === null ? "\u00a0" : mode === "nearby" ? <><CountUp value={count} /> services within {formatDistance(debouncedRadius)}</> : <><CountUp value={count} />{viewport.data?.truncated ? "+" : ""} services in view</>}
        </span>
        {!isDesktop ? null : (
          <span className="text-xs text-muted">{mode === "nearby" ? "nearest first" : userLocation ? "nearest first" : "A–Z"}</span>
        )}
      </div>
    </div>
  );

  const nearSeeded = origin ? isNearSeededCities(origin) : mapCenter ? isNearSeededCities(mapCenter) : true;
  const body = (
    <>
      <RateLimitBanner />
      <OfflineBanner />
      <WakingBanner />
      {viewport.data?.truncated ? <p className="mx-3 mt-2 text-xs text-muted">Zoom in to see all services.</p> : null}
      {loading || (ui.waking && !items.length) ? (
        <ResultSkeleton />
      ) : error && !items.length && !ui.waking ? (
        <div className="m-3 rounded-xl border border-line p-4 text-sm">
          <p className="font-medium">Couldn&apos;t load services.</p>
          <button className="mt-2 text-[var(--color-accent)] font-medium" onClick={() => (mode === "nearby" ? nearby.refetch() : viewport.refetch())}>Retry</button>
        </div>
      ) : !items.length ? (
        <EmptyState mode={mode} nearSeeded={nearSeeded} radius={debouncedRadius} onWiden={() => ui.setRadius(Math.min(RADIUS.max, debouncedRadius * 2))} />
      ) : (
        <ul className="space-y-0.5 p-1">
          {listItems.map((it) => (
            <li key={it.id}><ResultCard item={it} onOpen={openService} /></li>
          ))}
        </ul>
      )}
      {mode === "nearby" && nearby.hasNextPage ? (
        <LoadMore onMore={() => nearby.fetchNextPage()} loading={nearby.isFetchingNextPage} />
      ) : mode === "browse" && items.length > visibleCount ? (
        <LoadMore onMore={() => setVisibleCount((v) => v + 50)} loading={false} />
      ) : null}
    </>
  );

  const showList = isDesktop || listView;
  return (
    <div className="h-dvh flex flex-col">
      <TopBar mode={mode} />
      <div className="flex-1 flex min-h-0 relative">
        {isDesktop ? (
          <aside
            aria-label="Results"
            className={`absolute left-3 top-3 bottom-3 w-[392px] xl:w-[420px] z-[460] transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] ${collapsed ? "-translate-x-[calc(100%+12px)]" : ""}`}
          >
            <div className="h-full flex flex-col min-h-0 float-card rounded-2xl overflow-hidden" inert={collapsed}>
              <div className="p-3.5 border-b border-line">{header}</div>
              <div className="flex-1 overflow-y-auto">{body}</div>
            </div>
            {/* Edge tab, Google Maps style: hides the card so the whole map is free. */}
            <button
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? "Show results panel" : "Hide results panel"}
              aria-expanded={!collapsed}
              title={collapsed ? "Show results" : "Hide results"}
              className={`absolute top-1/2 -translate-y-1/2 h-14 w-6 grid place-items-center float-card rounded-r-lg border-l-0 hover:bg-[var(--surface)] ${collapsed ? "-right-[30px]" : "-right-6"}`}
            >
              {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>
            {collapsed && count !== null ? (
              <button onClick={() => setCollapsed(false)} className="fade-in absolute top-0 glass rounded-full px-3.5 py-2 text-sm font-medium whitespace-nowrap" style={{ left: "calc(100% + 40px)" }}>
                <CountUp value={count} /> {mode === "nearby" ? "nearby" : "in view"} · Show list
              </button>
            ) : null}
          </aside>
        ) : null}
        <main className="flex-1 relative min-w-0">
          {!isDesktop && listView ? (
            <div className="absolute inset-0 z-[450] panel overflow-y-auto p-3 space-y-3">{header}{body}</div>
          ) : null}
          <MapView
            items={items}
            categories={catMap}
            center={{ lat: initial.lat, lng: initial.lng }}
            zoom={initial.zoom}
            mode={mode}
            radiusKm={radiusKm}
            onViewport={onViewport}
            onPick={pickPoint}
            onRadius={(km) => ui.setRadius(km)}
            popup={isDesktop ? popup : undefined}
            dark={dark}
            disabled={blocked}
            searching={mode === "nearby" && nearby.isFetching}
          />
          <div className="absolute top-3 right-3 z-[450] flex flex-col gap-2">
            <button onClick={doLocate} className="glass rounded-xl p-2.5" aria-label="Locate me (L)" title="Locate me">
              <Crosshair size={18} />
            </button>
            {!isDesktop ? (
              <button onClick={() => setListView((v) => !v)} className="glass rounded-xl p-2.5" aria-label={listView ? "Show map" : "Show list"}>
                {listView ? <MapIcon size={18} /> : <List size={18} />}
              </button>
            ) : null}
          </div>
          {isDesktop ? (
            <div className={`absolute bottom-6 z-[450] glass rounded-xl text-xs max-w-[180px] transition-[left] duration-300 ${collapsed ? "left-10" : "left-[420px] xl:left-[448px]"}`} aria-label="Legend">
              <button onClick={() => setLegendOpen(!legendOpen)} aria-expanded={legendOpen} className="w-full flex items-center gap-2 px-3 py-2 font-medium">
                <Layers size={13} className="text-muted" /> Legend
                <ChevronDown size={13} className={`ml-auto text-muted transition-transform ${legendOpen ? "" : "-rotate-90"}`} />
              </button>
              {legendOpen ? (
                <div className="px-3 pb-2 space-y-1">
                  {catList.filter((c) => c.count > 0).slice(0, 8).map((c) => (
                    <div key={c.slug} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: c.color }} /><span className="truncate">{c.name}</span></div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <div className={`absolute z-[450] ${isDesktop ? `bottom-6 ${collapsed ? "left-10" : "left-[420px] xl:left-[448px]"} right-0 flex justify-center pointer-events-none` : "top-3 left-3 right-16"}`}>
            <div className="pointer-events-auto w-fit"><FirstVisitHint touch={!isDesktop} /></div>
          </div>
          <div className={`absolute right-3 z-[450] ${isDesktop ? "bottom-6" : "top-28"}`}>
            <PerfPanel resultCount={count} sorted={mode === "nearby" || userLocation ? "by distance" : "by name"} />
          </div>
        </main>
        {!isDesktop && !showList ? (
          <BottomSheet state={sheet} onState={setSheet} header={header}>
            {selected && sheet !== "peek" ? (
              <div className="mb-2 rounded-xl border border-line">
                <MarkerCard id={selected.id} name={selected.name} category={catMap[selected.category]} rating={selected.rating} distanceKm={selected.distanceKm} lat={selected.lat} lng={selected.lng} />
              </div>
            ) : null}
            {body}
          </BottomSheet>
        ) : null}
      </div>
      <KeyboardShortcuts onLocate={doLocate} />
    </div>
  );
}

function notifyApprox() {
  import("sonner").then(({ toast }) => toast("Approximate location — accuracy is over 1 km."));
}

function LoadMore({ onMore, loading }: { onMore: () => void; loading: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && !loading && onMore(), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [onMore, loading]);
  return (
    <div className="p-3 text-center">
      <button ref={ref} onClick={onMore} disabled={loading} className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-[var(--surface)] disabled:opacity-50">
        {loading ? "Loading…" : "Load more"}
      </button>
    </div>
  );
}

function EmptyState({ mode, nearSeeded, radius, onWiden }: { mode: Mode; nearSeeded: boolean; radius: number; onWiden: () => void }) {
  const fly = useUI((s) => s.fly);
  const setSearchPoint = useUI((s) => s.setSearchPoint);
  const setCity = useUI((s) => s.setCity);
  if (!nearSeeded) {
    const go = (key: "pune" | "nashik") => {
      const c = CITIES[key];
      setCity(key);
      fly({ lat: c.lat, lng: c.lng, zoom: c.zoom });
      if (mode === "nearby") setSearchPoint({ lat: c.lat, lng: c.lng });
    };
    return (
      <div className="m-3 rounded-xl border border-line p-4 text-sm">
        <p className="font-medium">No services near you yet.</p>
        <p className="text-muted mt-1">The demo covers Pune and Nashik.</p>
        <div className="mt-3 flex gap-2">
          <button onClick={() => go("pune")} className="rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-white text-xs font-semibold">Go to Pune</button>
          <button onClick={() => go("nashik")} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Go to Nashik</button>
        </div>
      </div>
    );
  }
  if (mode === "nearby") {
    return (
      <div className="m-3 rounded-xl border border-line p-4 text-sm">
        {radius >= RADIUS.max ? (
          <p className="font-medium">No services in this area yet.</p>
        ) : (
          <>
            <p className="font-medium">Nothing within {formatDistance(radius)}.</p>
            <button onClick={onWiden} className="mt-2 rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-white text-xs font-semibold">
              Search {formatDistance(Math.min(RADIUS.max, radius * 2))}
            </button>
          </>
        )}
      </div>
    );
  }
  return <p className="m-3 text-sm text-muted">No services here. Try zooming out.</p>;
}

function KeyboardShortcuts({ onLocate }: { onLocate: () => void }) {
  const setRadius = useUI((s) => s.setRadius);
  const radius = useUI((s) => s.radiusKm);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || e.metaKey || e.ctrlKey) return;
      if (e.key === "/") {
        e.preventDefault();
        (document.querySelector('input[aria-label="Search"]') as HTMLInputElement | null)?.focus();
      } else if (e.key === "l" || e.key === "L") onLocate();
      else if (e.key === "[") setRadius(radius - 0.5);
      else if (e.key === "]") setRadius(radius + 0.5);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onLocate, setRadius, radius]);
  return null;
}

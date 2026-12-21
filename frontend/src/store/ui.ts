import { create } from "zustand";
import { RADIUS, type CityKey } from "@/lib/config";
import type { LatLng } from "@/lib/types";

export type PerfEntry = { id: number; path: string; ms: number; cache: string | null; status: number; at: number };
export type RateInfo = { limit: number; remaining: number; reset: number; scope?: string };

type UIState = {
  selectedCategories: string[];
  radiusKm: number;
  searchPoint: LatLng | null;
  userLocation: (LatLng & { accuracy?: number }) | null;
  selectedId: string | null;
  hoveredId: string | null;
  city: CityKey;
  flyTo: (LatLng & { zoom?: number; seq: number }) | null;
  perf: PerfEntry[];
  perfOpen: boolean;
  rate: RateInfo | null;
  blockedUntil: number | null;
  /** The API isn't answering yet (free hosting wakes it on the first request). */
  waking: boolean;
  setWaking: (v: boolean) => void;
  /** Desktop results card hidden to the left edge. */
  panelCollapsed: boolean;
  legendOpen: boolean;
  /** Phone/tablet results sheet height. */
  sheet: "peek" | "half" | "full";
  setPanelCollapsed: (v: boolean) => void;
  setLegendOpen: (v: boolean) => void;
  setSheet: (v: "peek" | "half" | "full") => void;
  setCategories: (c: string[]) => void;
  toggleCategory: (slug: string) => void;
  setRadius: (r: number) => void;
  setSearchPoint: (p: LatLng | null) => void;
  setUserLocation: (p: (LatLng & { accuracy?: number }) | null) => void;
  select: (id: string | null) => void;
  hover: (id: string | null) => void;
  setCity: (c: CityKey) => void;
  fly: (p: LatLng & { zoom?: number }) => void;
  logPerf: (e: Omit<PerfEntry, "id" | "at">) => void;
  togglePerf: () => void;
  setRate: (r: RateInfo | null) => void;
  block: (seconds: number) => void;
  unblock: () => void;
};

let seq = 0;

function remember(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {}
}

/** Restore panel preferences after hydration (call once on the client). */
export function restorePanelPrefs() {
  try {
    const c = localStorage.getItem("nearby-panel-collapsed");
    const l = localStorage.getItem("nearby-legend-open");
    useUI.setState({
      ...(c !== null ? { panelCollapsed: c === "1" } : {}),
      ...(l !== null ? { legendOpen: l === "1" } : {}),
    });
  } catch {}
}

export const useUI = create<UIState>((set) => ({
  selectedCategories: [],
  radiusKm: RADIUS.default,
  searchPoint: null,
  userLocation: null,
  selectedId: null,
  hoveredId: null,
  city: "pune",
  flyTo: null,
  perf: [],
  perfOpen: true,
  rate: null,
  blockedUntil: null,
  waking: false,
  setWaking: (waking) => set((s) => (s.waking === waking ? s : { waking })),
  panelCollapsed: false,
  legendOpen: true,
  sheet: "half",
  setPanelCollapsed: (panelCollapsed) => {
    remember("nearby-panel-collapsed", panelCollapsed);
    set({ panelCollapsed });
  },
  setLegendOpen: (legendOpen) => {
    remember("nearby-legend-open", legendOpen);
    set({ legendOpen });
  },
  setSheet: (sheet) => set({ sheet }),
  setCategories: (selectedCategories) => set({ selectedCategories }),
  toggleCategory: (slug) =>
    set((s) => ({
      selectedCategories: s.selectedCategories.includes(slug)
        ? s.selectedCategories.filter((c) => c !== slug)
        : [...s.selectedCategories, slug].sort(),
    })),
  setRadius: (r) => set({ radiusKm: Math.min(RADIUS.max, Math.max(RADIUS.min, Math.round(r * 2) / 2)) }),
  setSearchPoint: (searchPoint) => set({ searchPoint }),
  setUserLocation: (userLocation) => set({ userLocation }),
  select: (selectedId) => set({ selectedId }),
  hover: (hoveredId) => set({ hoveredId }),
  setCity: (city) => set({ city }),
  fly: (p) => set({ flyTo: { ...p, seq: ++seq } }),
  logPerf: (e) => set((s) => ({ perf: [{ ...e, id: ++seq, at: Date.now() }, ...s.perf].slice(0, 50) })),
  togglePerf: () => set((s) => ({ perfOpen: !s.perfOpen })),
  setRate: (rate) => set({ rate }),
  block: (seconds) => set({ blockedUntil: Date.now() + seconds * 1000 }),
  unblock: () => set({ blockedUntil: null }),
}));

import L from "leaflet";
import { iconSvg } from "@/components/ui/icons";

const cache = new Map<string, L.DivIcon>();

export function pinIcon(opts: { color: string; icon: string; label: string; rank?: number; selected?: boolean; dim?: boolean }) {
  const key = JSON.stringify(opts);
  const hit = cache.get(key);
  if (hit) return hit;
  const { color, icon, label, rank, selected, dim } = opts;
  const inner = rank
    ? `<text x="14" y="18" text-anchor="middle" font-size="12" font-weight="700" fill="white" font-family="var(--font-geist-sans),system-ui">${rank}</text>`
    : `<g transform="translate(7 6)">${iconSvg(icon, label, 14)}</g>`;
  const ring = selected ? `<path d="M14 1C7 1 2 6 2 12.5 2 21 14 33 14 33s12-12 12-20.5C26 6 21 1 14 1z" fill="none" stroke="#2f55d4" stroke-width="3"/>` : "";
  const html = `<div class="pin ${selected ? "pin-selected" : ""}" style="opacity:${dim ? 0.55 : 1}">
    <svg width="28" height="34" viewBox="0 0 28 34" aria-hidden="true">
      <path d="M14 1C7 1 2 6 2 12.5 2 21 14 33 14 33s12-12 12-20.5C26 6 21 1 14 1z" fill="${color}" stroke="white" stroke-width="2"/>
      ${ring}${inner}
    </svg></div>`;
  const div = L.divIcon({ html, className: "", iconSize: [28, 34], iconAnchor: [14, 33], popupAnchor: [0, -30] });
  cache.set(key, div);
  return div;
}

/** Cluster icon: a donut split by category colour, count in the middle. */
export function clusterIcon(cluster: { getAllChildMarkers(): L.Marker[] }) {
  const children = cluster.getAllChildMarkers();
  const counts = new Map<string, number>();
  children.forEach((m) => {
    const c = (m.options as L.MarkerOptions & { color?: string }).color || "#64748B";
    counts.set(c, (counts.get(c) || 0) + 1);
  });
  const total = children.length;
  const size = total < 10 ? 34 : total < 100 ? 42 : total < 1000 ? 50 : 56;
  const r = size / 2 - 4;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  const segments = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([color, n]) => {
      const len = (n / total) * circ;
      const seg = `<circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="butt" stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
      offset += len;
      return seg;
    })
    .join("");
  const html = `<div class="cluster" aria-label="${total} services"><svg width="${size}" height="${size}">
    <circle r="${r + 3}" cx="${size / 2}" cy="${size / 2}" fill="white" style="filter:drop-shadow(0 2px 4px rgba(28,27,25,.18))"/>
    ${segments}
    <text x="50%" y="50%" dy="4" text-anchor="middle" font-size="12" font-weight="700" fill="#1c1b19" font-family="var(--font-geist-mono),ui-monospace,monospace">${total}</text>
  </svg></div>`;
  return L.divIcon({ html, className: "", iconSize: [size, size] });
}

export const searchPinIcon = () =>
  L.divIcon({
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:#2f55d4;border:3px solid white;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
    className: "",
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

export const handleIcon = () =>
  L.divIcon({
    html: `<div style="width:16px;height:16px;border-radius:9999px;background:white;border:3px solid #2f55d4;cursor:ew-resize;box-shadow:0 1px 3px rgba(0,0,0,.3)"></div>`,
    className: "",
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });

export const userIcon = () =>
  L.divIcon({
    html: `<div class="pulse-dot" style="width:14px;height:14px;border-radius:9999px;background:#2f55d4;border:2px solid white"></div>`,
    className: "",
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });

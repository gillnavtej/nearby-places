/** Small inline SVG paths (24x24, stroke) for category icons used inside Leaflet divIcons. */
const PATHS: Record<string, string> = {
  cross: '<path d="M12 5v14M5 12h14"/>',
  banknote: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  "shopping-bag": '<path d="M6 7h12l1 13H5z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
  "map-pin": '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  pill: '<rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/>',
  fuel: '<path d="M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15"/><path d="M3 20h12"/><path d="M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/><path d="M7 8h4"/>',
  "heart-pulse": '<path d="M19.5 13.5 12 21l-7.5-7.5A5 5 0 0 1 12 6.5a5 5 0 0 1 7.5 7z"/><path d="M3.5 12h4l2-3 3 6 2-3h6"/>',
};

export const ICON_CHOICES = Object.keys(PATHS);

export function iconSvg(icon: string, label: string, size = 14, stroke = "white"): string {
  const path = PATHS[icon];
  if (!path) {
    const letter = (label || "?").trim().charAt(0).toUpperCase().replace(/[<>&"']/g, "");
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><text x="12" y="17" text-anchor="middle" font-size="15" font-weight="700" fill="${stroke}" font-family="system-ui">${letter}</text></svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

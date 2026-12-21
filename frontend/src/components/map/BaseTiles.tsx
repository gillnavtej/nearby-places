"use client";
import { TileLayer } from "react-leaflet";

/**
 * OpenStreetMap standard tiles: free, no API key. A CSS filter (globals.css, .base-tiles) mutes them
 * so the coloured pins stand out, and inverts them in dark mode. Swap TILE_URL for a keyed provider
 * (MapTiler, Stadia) in production with heavy traffic, per the OSM tile usage policy.
 */
export const TILE_URL = process.env.NEXT_PUBLIC_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function BaseTiles() {
  return <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} className="base-tiles" />;
}

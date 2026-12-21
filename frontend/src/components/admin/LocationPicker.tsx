"use client";
import BaseTiles from "@/components/map/BaseTiles";
import { useEffect } from "react";
import { MapContainer, Marker, useMap, useMapEvents } from "react-leaflet";
import { searchPinIcon } from "@/components/map/pins";
import type { LatLng } from "@/lib/types";

function Clicks({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) }) });
  return null;
}

function Follow({ point }: { point: LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (point && !map.getBounds().pad(-0.2).contains([point.lat, point.lng])) map.setView([point.lat, point.lng], Math.max(map.getZoom(), 14));
  }, [point, map]);
  return null;
}

/** Click to place, drag to adjust (CRUD-1). */
export default function LocationPicker({ value, onChange, fallback }: { value: LatLng | null; onChange: (p: LatLng) => void; fallback: LatLng }) {
  const start = value ?? fallback;
  return (
    <MapContainer center={[start.lat, start.lng]} zoom={value ? 15 : 12} className="h-full w-full rounded-xl" scrollWheelZoom>
      <BaseTiles />
      <Clicks onPick={onChange} />
      <Follow point={value} />
      {value ? (
        <Marker
          position={[value.lat, value.lng]}
          icon={searchPinIcon()}
          draggable
          eventHandlers={{ dragend: (e) => { const p = e.target.getLatLng(); onChange({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) }); } }}
        />
      ) : null}
    </MapContainer>
  );
}

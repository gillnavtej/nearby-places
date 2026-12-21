"use client";
import BaseTiles from "@/components/map/BaseTiles";
import { MapContainer, Marker } from "react-leaflet";
import { pinIcon } from "@/components/map/pins";

export default function DetailMap({ lat, lng, color, icon, name }: { lat: number; lng: number; color: string; icon: string; name: string }) {
  return (
    <MapContainer center={[lat, lng]} zoom={16} className="h-full w-full" scrollWheelZoom={false} zoomControl={false} attributionControl>
      <BaseTiles />
      <Marker position={[lat, lng]} icon={pinIcon({ color, icon, label: name, selected: true })} />
    </MapContainer>
  );
}

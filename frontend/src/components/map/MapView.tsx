"use client";
import BaseTiles from "./BaseTiles";
import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { Circle, MapContainer, Marker, Popup, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import { useLeafletContext } from "@react-leaflet/core";
import { haversineKm } from "@/lib/format";
import type { CategoryMini, LatLng } from "@/lib/types";
import { useUI } from "@/store/ui";
import { clusterIcon, handleIcon, pinIcon, searchPinIcon, userIcon } from "./pins";

export type MapItem = { id: string; name: string; lat: number; lng: number; category: string; rank?: number };

type Props = {
  items: MapItem[];
  categories: Record<string, CategoryMini>;
  center: LatLng;
  zoom: number;
  mode: "browse" | "nearby";
  radiusKm?: number;
  onViewport?: (b: { west: number; south: number; east: number; north: number }, center: LatLng, zoom: number) => void;
  onPick?: (p: LatLng) => void;
  onRadius?: (km: number) => void;
  popup?: (id: string) => React.ReactNode;
  dark?: boolean;
  searching?: boolean;
  disabled?: boolean;
};


function Events({ onViewport, onPick, disabled }: Pick<Props, "onViewport" | "onPick" | "disabled">) {
  const map = useMapEvents({
    moveend: () => {
      const b = map.getBounds();
      onViewport?.({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }, visibleCentre(map), map.getZoom());
    },
    contextmenu: (e) => {
      if (!disabled) onPick?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  useEffect(() => {
    // Desktop: shift the start position so it sits in the open part of the map, beside the results card.
    // Once per map: React runs effects twice in development.
    if (panelShift() && !shifted.has(map)) {
      shifted.add(map);
      map.setView(centreFor(map, map.getCenter(), map.getZoom()), map.getZoom(), { animate: false });
    }
    const b = map.getBounds();
    onViewport?.({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }, visibleCentre(map), map.getZoom());
    // MAP-4: keep the map sized when its container changes (sheet, rotation)
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** Opens the marker's card when it was selected from the list, not just when the pin is clicked. */
function OpenPopupOnSelect() {
  const ctx = useLeafletContext();
  useEffect(() => {
    const marker = ctx.overlayContainer as L.Marker | undefined;
    // Wait for the fly-to animation so the pin is out of its cluster and on screen.
    const t = setTimeout(() => {
      if (marker && !marker.isPopupOpen?.()) marker.openPopup?.();
    }, 700);
    return () => clearTimeout(t);
  }, [ctx]);
  return null;
}

const shifted = new WeakSet<L.Map>();

/**
 * Where the open part of the map sits relative to the map's real centre, in pixels.
 * Desktop: the results card covers the left side, so shift right by half its width.
 * Phones/tablets: the half-open sheet covers the bottom half, so shift up by a quarter of the screen.
 */
function visibleOffset(): L.Point {
  if (typeof window === "undefined") return L.point(0, 0);
  const { panelCollapsed, sheet } = useUI.getState();
  if (window.matchMedia("(min-width: 1024px)").matches) return L.point(panelCollapsed ? 0 : window.innerWidth >= 1280 ? 216 : 202, 0);
  if (sheet === "peek") return L.point(0, -56);
  if (sheet === "full") return L.point(0, 0);
  return L.point(0, -Math.round(window.innerHeight * 0.25));
}
const panelShift = () => {
  const d = visibleOffset();
  return d.x !== 0 || d.y !== 0;
};
/** Map centre that puts `p` in the middle of the visible area. */
function centreFor(map: L.Map, p: LatLng | L.LatLng, zoom: number): L.LatLng {
  return map.unproject(map.project([p.lat, p.lng], zoom).subtract(visibleOffset()), zoom);
}
/** The point people see in the middle of the visible area. */
function visibleCentre(map: L.Map): L.LatLng {
  const z = map.getZoom();
  return map.unproject(map.project(map.getCenter(), z).add(visibleOffset()), z);
}

function FlyTo() {
  const map = useMap();
  const flyTo = useUI((s) => s.flyTo);
  useEffect(() => {
    if (!flyTo) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const zoom = flyTo.zoom ?? Math.max(map.getZoom(), 14);
    const target = centreFor(map, flyTo, zoom);
    if (reduce) map.setView(target, zoom);
    else map.flyTo(target, zoom, { duration: 0.6 });
  }, [flyTo, map]);
  return null;
}

function RadiusRing({ radiusKm, onRadius, onPick, disabled, searching }: { radiusKm: number; onRadius?: (km: number) => void; onPick?: (p: LatLng) => void; disabled?: boolean; searching?: boolean }) {
  const point = useUI((s) => s.searchPoint);
  const handleRef = useRef<L.Marker>(null);
  if (!point) return null;
  const east = { lat: point.lat, lng: point.lng + radiusKm / (111.32 * Math.cos((point.lat * Math.PI) / 180)) };
  return (
    <>
      <Circle key={searching ? "searching" : "idle"} center={[point.lat, point.lng]} radius={radiusKm * 1000} pathOptions={{ color: "#2f55d4", weight: 1.5, dashArray: "6 4", fillOpacity: 0.06, className: searching ? "ring-breathing" : "" }} interactive={false} />
      <Marker
        position={[point.lat, point.lng]}
        icon={searchPinIcon()}
        draggable={!disabled}
        keyboard={false}
        title="Search point (drag to move)"
        eventHandlers={{ dragend: (e) => { const ll = (e.target as L.Marker).getLatLng(); onPick?.({ lat: ll.lat, lng: ll.lng }); } }}
      />
      <Marker
        ref={handleRef}
        position={[east.lat, east.lng]}
        icon={handleIcon()}
        draggable={!disabled}
        keyboard={false}
        title={`Radius ${radiusKm.toFixed(1)} km (drag to resize)`}
        eventHandlers={{
          drag: (e) => {
            const ll = (e.target as L.Marker).getLatLng();
            onRadius?.(haversineKm(point, { lat: ll.lat, lng: ll.lng }));
          },
        }}
      />
    </>
  );
}

export default function MapView(props: Props) {
  const { items, categories, center, zoom, mode, radiusKm = 5, popup, disabled } = props;
  const selectedId = useUI((s) => s.selectedId);
  const hoveredId = useUI((s) => s.hoveredId);
  const select = useUI((s) => s.select);
  const hover = useUI((s) => s.hover);
  const user = useUI((s) => s.userLocation);

  const markers = useMemo(
    () =>
      items.map((item) => {
        const cat = categories[item.category];
        const color = cat?.color || "#64748B";
        const active = item.id === selectedId || item.id === hoveredId;
        return (
          <Marker
            key={item.id}
            position={[item.lat, item.lng]}
            icon={pinIcon({ color, icon: cat?.icon || "map-pin", label: cat?.name || item.category, rank: item.rank, selected: active })}
            title={`${item.name}, ${cat?.name || item.category}`}
            alt={item.name}
            zIndexOffset={active ? 1000 : 0}
            // @ts-expect-error custom option read by the cluster icon
            color={color}
            eventHandlers={{
              click: () => select(item.id),
              mouseover: () => hover(item.id),
              mouseout: () => hover(null),
            }}
          >
            {popup && item.id === selectedId ? (
              <>
                <Popup autoPan closeButton eventHandlers={{ remove: () => select(null) }}>
                  {popup(item.id)}
                </Popup>
                <OpenPopupOnSelect />
              </>
            ) : null}
          </Marker>
        );
      }),
    [items, categories, selectedId, hoveredId, popup, select, hover],
  );

  return (
    <MapContainer center={[center.lat, center.lng]} zoom={zoom} className="h-full w-full" zoomControl={false} preferCanvas={false} worldCopyJump={false}>
      <BaseTiles />
      <ZoomControl position="topright" />
      <Events onViewport={props.onViewport} onPick={props.onPick} disabled={disabled} />
      <FlyTo />
      {mode === "nearby" ? <RadiusRing radiusKm={radiusKm} onRadius={props.onRadius} onPick={props.onPick} disabled={disabled} searching={props.searching} /> : null}
      {mode === "nearby" ? (
        markers
      ) : (
        <MarkerClusterGroup chunkedLoading iconCreateFunction={clusterIcon} showCoverageOnHover={false} maxClusterRadius={50} spiderfyOnMaxZoom>
          {markers}
        </MarkerClusterGroup>
      )}
      {user ? (
        <>
          <Marker position={[user.lat, user.lng]} icon={userIcon()} title="You are here" interactive={false} />
          {user.accuracy && user.accuracy > 1000 ? (
            <Circle center={[user.lat, user.lng]} radius={user.accuracy} pathOptions={{ color: "#2f55d4", weight: 1, fillOpacity: 0.05 }} interactive={false} />
          ) : null}
        </>
      ) : null}
    </MapContainer>
  );
}

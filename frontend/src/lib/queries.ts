"use client";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { apiFetch, qs } from "./api";
import type { Category, LatLng, Marker, Paged, Service } from "./types";

export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: ({ signal }) => apiFetch<{ results: Category[] }>("/categories/", { signal }).then((r) => r.results),
    staleTime: 5 * 60_000,
  });
}

export function useViewportServices(bbox: string | null, categories: string[]) {
  return useQuery({
    queryKey: ["services", "bbox", bbox, categories.join(",")],
    queryFn: ({ signal }) =>
      apiFetch<Paged<Marker>>(`/services/${qs({ bbox, category: categories.join(","), fields: "marker" })}`, { signal }),
    enabled: !!bbox,
    placeholderData: keepPreviousData,
  });
}

export function useNearby(point: LatLng | null, radiusKm: number, categories: string[], enabled = true) {
  return useInfiniteQuery({
    queryKey: ["nearby", point?.lat, point?.lng, radiusKm, categories.join(",")],
    queryFn: ({ signal, pageParam }) =>
      apiFetch<Paged<Service>>(
        `/services/nearby/${qs({ lat: point!.lat, lng: point!.lng, radius_km: radiusKm, category: categories.join(","), limit: 50, cursor: pageParam })}`,
        { signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    enabled: enabled && !!point,
    placeholderData: keepPreviousData,
  });
}

export function useServiceSearch(q: string, from: LatLng | null) {
  return useQuery({
    queryKey: ["search", q, from?.lat, from?.lng],
    queryFn: ({ signal }) =>
      apiFetch<Paged<Service>>(`/services/${qs({ q, limit: 6, from: from ? `${from.lat},${from.lng}` : undefined })}`, { signal }),
    enabled: q.trim().length >= 2,
    staleTime: 60_000,
  });
}

export function useService(id: string | null, from: LatLng | null) {
  return useQuery({
    queryKey: ["service", id, from?.lat, from?.lng],
    queryFn: ({ signal }) => apiFetch<Service>(`/services/${id}/${qs({ lat: from?.lat, lng: from?.lng })}`, { signal }),
    enabled: !!id,
  });
}

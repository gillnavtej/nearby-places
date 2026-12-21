export type CategoryMini = { slug: string; name: string; icon: string; color: string };
export type Category = CategoryMini & { group: string | null; count: number };

export type Marker = {
  id: string;
  name: string;
  primary_category: string;
  lat: number;
  lng: number;
  rating: number | null;
};

export type Service = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  primary_category: CategoryMini;
  categories: string[];
  rating: number | null;
  metadata: Record<string, unknown>;
  distance_km: number | null;
  created_at: string;
  updated_at: string;
};

export type AdminService = Service & { is_active: boolean; version: number; warnings?: { code: string; id: string; name: string }[] };

export type Paged<T> = { count: number | null; next_cursor: string | null; results: T[]; truncated?: boolean; radius_km?: number };

export type ApiErrorBody = {
  error: { code: string; message: string; fields?: Record<string, string[]>; details?: Record<string, unknown> };
  request_id?: string;
};

export type LatLng = { lat: number; lng: number };

import type { AdminService } from "./types";

export type AdminCategory = {
  id: number; slug: string; name: string; group: string | null; icon: string; color: string;
  sort_order: number; is_active: boolean; aliases: string[]; created_from_import: boolean; service_count: number; created_at: string;
};
export type PageResp<T> = { count: number; next: string | null; previous: string | null; results: T[] };
export type Stats = {
  total_active: number; added_last_7_days: number; deleted: number; open_reports: number;
  per_category: { slug: string; name: string; color: string; count: number }[];
  recent: { id: string; name: string; category: string; is_active: boolean; updated_at: string }[];
};
export type Report = {
  id: number; service_id: string; service_name: string; service_active: boolean; reason: string; note: string;
  status: "open" | "resolved" | "dismissed"; created_at: string; resolved_at: string | null; reports_for_service: number;
};
export type Job = {
  id: number; uploaded_by: string | null; file_name: string; file_format: string; unknown_categories: string;
  status: "queued" | "processing" | "completed" | "failed"; total: number; processed: number; imported: number;
  duplicates: number; failed: number; warnings: { code: string; [k: string]: unknown }[]; categories_created: string[];
  error_message: string; created_at: string; finished_at: string | null;
};
export type { AdminService };

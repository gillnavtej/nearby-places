"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { adminDownload, adminFetch } from "@/lib/adminAuth";
import type { AdminCategory, AdminService, PageResp } from "@/lib/adminTypes";
import { qs } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { Button, Card, ErrorBox, inputCls, Modal, PageHeader, Pill } from "@/components/admin/ui";

function ServicesTable() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const status = params.get("status") || "active";
  const category = params.get("category") || "";
  const ordering = params.get("ordering") || "-updated";
  const page = Number(params.get("page") || 1);
  const [search, setSearch] = useState(params.get("q") || "");
  const q = useDebounced(search.trim(), 300);
  const [confirm, setConfirm] = useState<AdminService | null>(null);
  const [exporting, setExporting] = useState(false);

  const set = (patch: Record<string, string | number | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") p.delete(k);
      else p.set(k, String(v));
    }
    if (!("page" in patch)) p.delete("page");
    router.replace(`/admin/services?${p}`);
  };

  const filters = { status, category: category || undefined, ordering, page, q: q.length >= 1 ? q : undefined };
  const list = useQuery({
    queryKey: ["admin", "services", filters],
    queryFn: () => adminFetch<PageResp<AdminService>>(`/admin/services/${qs(filters)}`),
    placeholderData: keepPreviousData,
  });
  const cats = useQuery({ queryKey: ["admin", "categories"], queryFn: () => adminFetch<AdminCategory[]>("/admin/categories/") });
  const pages = list.data ? Math.max(1, Math.ceil(list.data.count / 25)) : 1;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin"] });
    qc.invalidateQueries({ queryKey: ["services"] });
    qc.invalidateQueries({ queryKey: ["nearby"] });
  };

  async function remove(s: AdminService) {
    setConfirm(null);
    try {
      await adminFetch(`/admin/services/${s.id}/`, { method: "DELETE" });
      refresh();
      toast(`Deleted “${s.name}”`, {
        duration: 8000,
        action: { label: "Undo", onClick: () => restore(s, true) },
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function restore(s: AdminService, undo = false) {
    try {
      await adminFetch(`/admin/services/${s.id}/restore/`, { method: "POST" });
      refresh();
      toast.success(undo ? "Restored" : `Restored “${s.name}”`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function exportCsv() {
    setExporting(true);
    try {
      await adminDownload(`/admin/services/export/${qs({ status, category: category || undefined, q: q || undefined })}`, `services-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (e) {
      toast.error(`Export failed: ${(e as Error).message}`);
    } finally {
      setExporting(false);
    }
  }

  const sortBtn = (key: string, label: string) => {
    const active = ordering.replace("-", "") === key;
    const next = ordering === key ? `-${key}` : key;
    return (
      <button onClick={() => set({ ordering: next })} className={active ? "font-semibold text-[var(--ink)]" : ""}>
        {label}{active ? (ordering.startsWith("-") ? " ↓" : " ↑") : ""}
      </button>
    );
  };

  return (
    <>
      <PageHeader
        title="Services"
        subtitle={list.data ? `${list.data.count.toLocaleString("en-IN")} ${status === "deleted" ? "deleted" : status === "needs_category" ? "need a category" : "active"}` : "\u00a0"}
        actions={<>
          <Button variant="outline" onClick={exportCsv} disabled={exporting}><Download size={15} /> {exporting ? "Exporting…" : "Export CSV"}</Button>
          <Link href="/admin/services/new" className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3.5 py-2 text-sm font-medium text-white"><Plus size={15} /> Add service</Link>
        </>}
      />
      <div className="flex flex-wrap gap-2 mb-3">
        <input type="search" placeholder="Search by name…" aria-label="Search services" value={search} onChange={(e) => { setSearch(e.target.value); if (page !== 1) set({}); }} className={`${inputCls.replace("w-full", "")} w-full sm:w-64`} />
        <select aria-label="Category" value={category} onChange={(e) => set({ category: e.target.value })} className={`${inputCls.replace("w-full", "")} w-full sm:w-56`}>
          <option value="">All categories</option>
          {cats.data?.map((c) => <option key={c.slug} value={c.slug}>{c.group ? "— " : ""}{c.name}{c.is_active ? "" : " (inactive)"}</option>)}
        </select>
        <div className="inline-flex rounded-lg border border-line p-0.5" role="group" aria-label="Status">
          {[["active", "Active"], ["deleted", "Deleted"], ["needs_category", "Needs category"]].map(([v, l]) => (
            <button key={v} onClick={() => set({ status: v })} aria-pressed={status === v} className={`rounded-md px-3 py-1.5 text-xs font-medium ${status === v ? "bg-[var(--color-accent)] text-white" : ""}`}>{l}</button>
          ))}
        </div>
      </div>
      {list.error ? <ErrorBox error={list.error} onRetry={() => list.refetch()} /> : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted border-b border-line">
              <tr>
                <th className="px-4 py-2.5 font-medium">{sortBtn("name", "Name")}</th>
                <th className="px-4 py-2.5 font-medium">Category</th>
                <th className="px-4 py-2.5 font-medium hidden lg:table-cell">Location</th>
                <th className="px-4 py-2.5 font-medium">{sortBtn("rating", "Rating")}</th>
                <th className="px-4 py-2.5 font-medium hidden md:table-cell">{sortBtn("updated", "Updated")}</th>
                <th className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className={list.isFetching && list.data ? "opacity-60" : ""}>
              {list.isLoading ? Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-b border-line"><td colSpan={6} className="px-4 py-3"><div className="skeleton h-4" /></td></tr>
              )) : list.data?.results.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-muted">{q || category ? "No services match these filters." : status === "deleted" ? "Nothing deleted." : "No services yet."}</td></tr>
              ) : list.data?.results.map((s) => (
                <tr key={s.id} className="border-b border-line last:border-0 hover:bg-[var(--surface)]/60">
                  <td className="px-4 py-2.5 max-w-[280px]">
                    <Link href={`/admin/services/${s.id}/edit`} className="font-medium hover:text-[var(--color-accent)] line-clamp-1" title={s.name}>{s.name}</Link>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: s.primary_category.color }} />{s.primary_category.name}</span>
                    {s.categories.length > 1 ? <span className="ml-1 text-xs text-muted">+{s.categories.length - 1}</span> : null}
                  </td>
                  <td className="px-4 py-2.5 mono text-xs text-muted hidden lg:table-cell">{s.latitude.toFixed(5)}, {s.longitude.toFixed(5)}</td>
                  <td className="px-4 py-2.5 mono text-xs">{s.rating ?? "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-muted hidden md:table-cell">{relativeTime(s.updated_at)}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1">
                      {s.is_active ? (
                        <>
                          <Link href={`/admin/services/${s.id}/edit`} aria-label={`Edit ${s.name}`} className="rounded-md p-1.5 hover:bg-[var(--surface)]"><Pencil size={15} /></Link>
                          <button onClick={() => setConfirm(s)} aria-label={`Delete ${s.name}`} className="rounded-md p-1.5 text-rose-600 hover:bg-rose-500/10"><Trash2 size={15} /></button>
                        </>
                      ) : (
                        <>
                          <Pill tone="red">Deleted</Pill>
                          <Button size="sm" variant="outline" onClick={() => restore(s)}><RotateCcw size={13} /> Restore</Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {pages > 1 ? (
        <div className="mt-3 flex items-center justify-between text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => set({ page: page - 1 })}>Previous</Button>
          <span className="text-muted">Page {page} of {pages}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => set({ page: page + 1 })}>Next</Button>
        </div>
      ) : null}
      <Modal open={!!confirm} title="Delete this service?" onClose={() => setConfirm(null)}
        footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="danger" onClick={() => confirm && remove(confirm)}>Delete</Button></>}>
        <p className="text-sm">“{confirm?.name}” will disappear from the map. You can restore it from the Deleted tab.</p>
      </Modal>
    </>
  );
}

export default function ServicesPage() {
  return <Suspense><ServicesTable /></Suspense>;
}

"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Plus, Upload } from "lucide-react";
import { adminFetch } from "@/lib/adminAuth";
import type { Stats } from "@/lib/adminTypes";
import { relativeTime } from "@/lib/format";
import { Card, ErrorBox, PageHeader, Pill } from "@/components/admin/ui";

export default function Dashboard() {
  const q = useQuery({ queryKey: ["admin", "stats"], queryFn: () => adminFetch<Stats>("/admin/stats/") });
  const s = q.data;
  const max = Math.max(1, ...(s?.per_category.map((c) => c.count) ?? [1]));
  return (
    <>
      <PageHeader
        title="Dashboard"
        actions={<>
          <Link href="/admin/upload" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-sm font-medium hover:bg-[var(--surface)]"><Upload size={15} /> Bulk upload</Link>
          <Link href="/admin/services/new" className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3.5 py-2 text-sm font-medium text-white"><Plus size={15} /> Add service</Link>
        </>}
      />
      {q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : null}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {[
          ["Active services", s?.total_active, "/admin/services"],
          ["Added this week", s?.added_last_7_days, "/admin/services?ordering=-created"],
          ["Deleted", s?.deleted, "/admin/services?status=deleted"],
          ["Open reports", s?.open_reports, "/admin/reports"],
        ].map(([label, value, href]) => (
          <Link key={label as string} href={href as string}>
            <Card className="p-4 hover:border-[var(--color-accent)] transition">
              <p className="text-xs text-muted">{label}</p>
              {value === undefined ? <div className="skeleton h-7 w-16 mt-1" /> : <p className="mono text-2xl font-semibold mt-1">{(value as number).toLocaleString("en-IN")}</p>}
            </Card>
          </Link>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2 mt-4">
        <Card className="p-4">
          <h2 className="text-sm font-semibold mb-3">Services by category</h2>
          {!s ? <div className="skeleton h-40" /> : (
            <ul className="space-y-2">
              {s.per_category.filter((c) => c.count > 0).sort((a, b) => b.count - a.count).map((c) => (
                <li key={c.slug} className="grid grid-cols-[120px_1fr_48px] items-center gap-3 text-sm">
                  <span className="truncate">{c.name}</span>
                  <span className="h-2 rounded-full bg-[var(--surface)] overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${(c.count / max) * 100}%`, background: c.color }} /></span>
                  <span className="mono text-right text-xs">{c.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-4">
          <h2 className="text-sm font-semibold mb-3">Recently changed</h2>
          {!s ? <div className="skeleton h-40" /> : s.recent.length === 0 ? <p className="text-sm text-muted">Nothing yet. Add a service or upload a file.</p> : (
            <ul className="divide-y divide-[var(--line)]">
              {s.recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <Link href={`/admin/services/${r.id}/edit`} className="truncate hover:text-[var(--color-accent)]">{r.name}</Link>
                  <span className="flex items-center gap-2 shrink-0">
                    {!r.is_active ? <Pill tone="red">Deleted</Pill> : null}
                    <span className="text-xs text-muted">{relativeTime(r.updated_at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

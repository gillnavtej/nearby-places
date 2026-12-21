"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { adminFetch } from "@/lib/adminAuth";
import type { PageResp, Report } from "@/lib/adminTypes";
import { relativeTime } from "@/lib/format";
import { Button, Card, ErrorBox, PageHeader, Pill } from "@/components/admin/ui";

const REASONS: Record<string, string> = { closed: "Closed permanently", wrong_location: "Wrong location", wrong_details: "Wrong details", other: "Something else" };

export default function ReportsPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<"open" | "resolved" | "dismissed">("open");
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ["admin", "reports", status, page], queryFn: () => adminFetch<PageResp<Report>>(`/admin/reports/?status=${status}&page=${page}`) });
  async function setReport(r: Report, next: Report["status"]) {
    try {
      await adminFetch(`/admin/reports/${r.id}/`, { method: "PATCH", body: JSON.stringify({ status: next }) });
      qc.invalidateQueries({ queryKey: ["admin"] });
      toast(next === "open" ? "Reopened" : next === "resolved" ? "Marked resolved" : "Dismissed", { action: next !== "open" ? { label: "Undo", onClick: () => setReport(r, "open") } : undefined });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const pages = q.data ? Math.max(1, Math.ceil(q.data.count / 25)) : 1;
  return (
    <>
      <PageHeader title="Visitor reports" subtitle="Problems visitors flagged on service pages." />
      <div className="inline-flex rounded-lg border border-line p-0.5 mb-3" role="group" aria-label="Status">
        {(["open", "resolved", "dismissed"] as const).map((s) => (
          <button key={s} onClick={() => { setStatus(s); setPage(1); }} aria-pressed={status === s} className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${status === s ? "bg-[var(--color-accent)] text-white" : ""}`}>{s}</button>
        ))}
      </div>
      {q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : (
        <Card>
          {q.isLoading ? <div className="p-4 space-y-2">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-12" />)}</div>
            : q.data?.results.length === 0 ? <p className="p-10 text-center text-sm text-muted">{status === "open" ? "No open reports. Nice." : `No ${status} reports.`}</p>
            : (
              <ul>
                {q.data?.results.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-3 border-b border-line last:border-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/admin/services/${r.service_id}/edit`} className="font-medium text-sm hover:text-[var(--color-accent)]">{r.service_name}</Link>
                        <Pill tone={r.reason === "closed" ? "red" : "amber"}>{REASONS[r.reason] || r.reason}</Pill>
                        {r.reports_for_service > 1 && status === "open" ? <Pill tone="red">{r.reports_for_service} reports</Pill> : null}
                        {!r.service_active ? <Pill>Service deleted</Pill> : null}
                      </div>
                      {r.note ? <p className="mt-1 text-sm text-muted break-words">“{r.note}”</p> : null}
                      <p className="mt-1 text-xs text-muted">{relativeTime(r.created_at)}</p>
                    </div>
                    <div className="flex gap-1.5">
                      {status === "open" ? (<>
                        <Button size="sm" variant="outline" onClick={() => setReport(r, "dismissed")}>Dismiss</Button>
                        <Button size="sm" onClick={() => setReport(r, "resolved")}>Resolve</Button>
                      </>) : <Button size="sm" variant="outline" onClick={() => setReport(r, "open")}>Reopen</Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </Card>
      )}
      {pages > 1 ? (
        <div className="mt-3 flex items-center justify-between text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-muted">Page {page} of {pages}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      ) : null}
    </>
  );
}

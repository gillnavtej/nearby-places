"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Papa from "papaparse";
import { AlertTriangle, CheckCircle2, Download, FileUp, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { adminDownload, adminFetch } from "@/lib/adminAuth";
import type { AdminCategory, Job } from "@/lib/adminTypes";
import { ApiError } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { Button, Card, ErrorBox, PageHeader, Pill } from "@/components/admin/ui";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 10_000;
const REQUIRED = ["name", "category", "latitude", "longitude"];
const KNOWN = [...REQUIRED, "additional_categories", "rating", "metadata"];
const INDIA = (lat: number, lng: number) => lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 98;

type Row = Record<string, unknown>;
type Preview = {
  file: File; rows: Row[]; total: number; header: string[]; missing: string[]; extra: string[];
  problems: Map<number, string>; unknown: string[]; swapped: number;
};

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/[_\s]+/g, " ");

function checkRow(r: Row): string | null {
  const nm = String(r.name ?? "").trim();
  if (!nm) return "Name is empty";
  if (nm.length < 2) return "Name needs 2+ characters";
  if (!String(r.category ?? "").trim()) return "Category is empty";
  const latS = String(r.latitude ?? "").trim(), lngS = String(r.longitude ?? "").trim();
  if (latS.includes(",") || lngS.includes(",")) return "Use a dot for decimals";
  const lat = Number(latS), lng = Number(lngS);
  if (!latS || !Number.isFinite(lat) || Math.abs(lat) > 90) return "Latitude must be −90 to 90";
  if (!lngS || !Number.isFinite(lng) || Math.abs(lng) > 180) return "Longitude must be −180 to 180";
  if (r.rating !== undefined && r.rating !== "" && r.rating !== null) {
    const v = Number(r.rating);
    if (!Number.isFinite(v) || v < 0 || v > 5) return "Rating must be 0–5";
  }
  if (typeof r.metadata === "string" && r.metadata.trim()) {
    try {
      const m = JSON.parse(r.metadata);
      if (typeof m !== "object" || Array.isArray(m) || m === null) return "Metadata must be a JSON object";
    } catch {
      return "Metadata is not valid JSON";
    }
  }
  return null;
}

export default function UploadPage() {
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ["admin", "categories"], queryFn: () => adminFetch<AdminCategory[]>("/admin/categories/") });
  const history = useQuery({ queryKey: ["admin", "jobs"], queryFn: () => adminFetch<{ results: Job[] }>("/admin/bulk-jobs/") });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [option, setOption] = useState<"create" | "reject">("create");
  const [jobId, setJobId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const lookup = useMemo(() => {
    const set = new Set<string>();
    for (const c of cats.data ?? []) {
      set.add(norm(c.slug)); set.add(norm(c.name));
      c.aliases.forEach((a) => set.add(norm(a)));
    }
    return set;
  }, [cats.data]);

  const analyse = useCallback((file: File, rows: Row[], header: string[]) => {
    const h = header.map((x) => x.trim().toLowerCase());
    const missing = REQUIRED.filter((c) => !h.includes(c));
    const extra = h.filter((c) => c && !KNOWN.includes(c));
    const problems = new Map<number, string>();
    const unknown = new Set<string>();
    let swapped = 0;
    rows.forEach((r, i) => {
      const p = checkRow(r);
      if (p) problems.set(i, p);
      const names = [r.category, ...(Array.isArray(r.additional_categories) ? r.additional_categories : String(r.additional_categories ?? "").split("|"))];
      names.forEach((n) => { if (String(n ?? "").trim() && !lookup.has(norm(n))) unknown.add(String(n).trim()); });
      const lat = Number(r.latitude), lng = Number(r.longitude);
      if (!p && !INDIA(lat, lng) && INDIA(lng, lat)) swapped++;
    });
    setPreview({ file, rows, total: rows.length, header: h, missing, extra, problems, unknown: [...unknown], swapped });
  }, [lookup]);

  async function pick(file: File) {
    setFileError(null);
    setPreview(null);
    setJobId(null);
    if (file.size === 0) return setFileError("This file is empty.");
    if (file.size > MAX_BYTES) return setFileError(`This file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 5 MB — split it into smaller files.`);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".json")) return setFileError("Choose a .csv or .json file.");
    const text = (await file.text()).replace(/^\uFEFF/, "");
    if (lower.endsWith(".json")) {
      try {
        const data = JSON.parse(text);
        if (!Array.isArray(data)) return setFileError("The JSON file must contain a list of services: [ {…}, {…} ].");
        if (!data.length) return setFileError("The file has no rows.");
        if (data.length > MAX_ROWS) return setFileError(`The file has ${data.length.toLocaleString()} rows; the limit is 10,000.`);
        const rows = data.map((d: Row) => Object.fromEntries(Object.entries(d ?? {}).map(([k, v]) => [k.toLowerCase(), k.toLowerCase() === "metadata" && typeof v === "object" ? JSON.stringify(v) : v])));
        const header = [...new Set(rows.flatMap((r: Row) => Object.keys(r)))] as string[];
        analyse(file, rows, header);
      } catch {
        setFileError("This isn't valid JSON.");
      }
      return;
    }
    const res = Papa.parse<Row>(text, { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim().toLowerCase() });
    if (!res.data.length) return setFileError("The file has a header but no rows.");
    if (res.data.length > MAX_ROWS) return setFileError(`The file has ${res.data.length.toLocaleString()} rows; the limit is 10,000.`);
    analyse(file, res.data, res.meta.fields ?? []);
  }

  async function upload() {
    if (!preview) return;
    setUploading(true);
    const form = new FormData();
    form.append("file", preview.file);
    form.append("unknown_categories", option);
    try {
      const job = await adminFetch<Job>("/admin/services/bulk-upload/", { method: "POST", body: form });
      setJobId(job.id);
      const already = job.warnings.find((w) => w.code === "already_imported");
      if (already) toast.warning("This exact file was imported before. Duplicates will be skipped.");
      qc.invalidateQueries({ queryKey: ["admin", "jobs"] });
    } catch (e) {
      toast.error(e instanceof ApiError && e.status === 429 ? "Upload limit reached. Try again later." : (e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  const job = useQuery({
    queryKey: ["admin", "job", jobId],
    queryFn: () => adminFetch<Job>(`/admin/bulk-jobs/${jobId}/`),
    enabled: jobId !== null,
    refetchInterval: (q) => (q.state.data && ["completed", "failed"].includes(q.state.data.status) ? false : 1000),
  });
  const done = job.data && ["completed", "failed"].includes(job.data.status);
  useEffect(() => {
    if (done) {
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["services"] });
      qc.invalidateQueries({ queryKey: ["categories"] });
    }
  }, [done, qc]);

  const shown = preview?.rows.slice(0, 100) ?? [];
  const bad = preview?.problems.size ?? 0;
  const blocking = !!preview && preview.missing.length > 0;

  return (
    <>
      <PageHeader title="Bulk upload" subtitle="Add many services at once from a CSV or JSON file (up to 10,000 rows, 5 MB)."
        actions={<a href="/template.csv" download className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-sm font-medium hover:bg-[var(--surface)]"><Download size={15} /> CSV template</a>} />

      {!jobId ? (
        <>
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) pick(f); }}
            onClick={() => input.current?.click()}
            role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
            className={`rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition ${drag ? "border-[var(--color-accent)] bg-[var(--color-accent)]/5" : "border-line hover:border-[var(--color-accent)]"}`}
          >
            <FileUp className="mx-auto text-muted" />
            <p className="mt-2 text-sm font-medium">{preview ? preview.file.name : "Drop a file here, or click to choose"}</p>
            <p className="text-xs text-muted">Columns: name, category, latitude, longitude, plus optional additional_categories, rating, metadata</p>
            <input ref={input} type="file" accept=".csv,.json,text/csv,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ""; }} />
          </div>
          {fileError ? <p role="alert" className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">{fileError}</p> : null}

          {preview ? (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap gap-2 text-sm">
                <Pill tone="blue">{preview.total.toLocaleString()} rows</Pill>
                {bad ? <Pill tone="red">{bad} with problems{preview.total > 100 ? " (in full file)" : ""}</Pill> : <Pill tone="green">No problems found</Pill>}
              </div>
              {preview.missing.length ? <Notice tone="red">Missing required columns: <b>{preview.missing.join(", ")}</b>. Download the template to see the format.</Notice> : null}
              {preview.extra.length ? <Notice>These columns will be ignored: {preview.extra.join(", ")}.</Notice> : null}
              {preview.swapped ? <Notice>{preview.swapped} rows look like latitude and longitude are swapped. Check them before uploading.</Notice> : null}
              {preview.unknown.length ? (
                <Card className="p-4 space-y-2">
                  <p className="text-sm font-medium">New categories in this file: {preview.unknown.slice(0, 8).map((u) => <Pill key={u}>{u}</Pill>).reduce<React.ReactNode[]>((a, b) => [...a, " ", b], [])}{preview.unknown.length > 8 ? ` +${preview.unknown.length - 8} more` : ""}</p>
                  <div className="flex flex-wrap gap-4 text-sm">
                    <label className="flex items-center gap-2"><input type="radio" checked={option === "create"} onChange={() => setOption("create")} /> Create them</label>
                    <label className="flex items-center gap-2"><input type="radio" checked={option === "reject"} onChange={() => setOption("reject")} /> Skip those rows</label>
                  </div>
                </Card>
              ) : null}
              <Card className="overflow-x-auto max-h-[420px]">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 panel text-left text-muted border-b border-line">
                    <tr><th className="px-3 py-2">#</th>{["name", "category", "latitude", "longitude", "rating"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}<th className="px-3 py-2 font-medium">Status</th></tr>
                  </thead>
                  <tbody>
                    {shown.map((r, i) => {
                      const p = preview.problems.get(i);
                      return (
                        <tr key={i} className={`border-b border-line last:border-0 ${p ? "bg-rose-500/5" : ""}`}>
                          <td className="px-3 py-1.5 mono text-muted">{i + 2}</td>
                          <td className="px-3 py-1.5 max-w-[200px] truncate">{String(r.name ?? "")}</td>
                          <td className="px-3 py-1.5">{String(r.category ?? "")}</td>
                          <td className="px-3 py-1.5 mono">{String(r.latitude ?? "")}</td>
                          <td className="px-3 py-1.5 mono">{String(r.longitude ?? "")}</td>
                          <td className="px-3 py-1.5 mono">{String(r.rating ?? "")}</td>
                          <td className="px-3 py-1.5">{p ? <span className="text-rose-600">{p}</span> : <span className="text-emerald-600">OK</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {preview.total > 100 ? <p className="px-3 py-2 text-xs text-muted border-t border-line">Showing the first 100 of {preview.total.toLocaleString()} rows.</p> : null}
              </Card>
              <div className="flex items-center gap-3">
                <Button onClick={upload} disabled={uploading || blocking}>{uploading ? "Uploading…" : `Import ${(preview.total - bad).toLocaleString()} rows`}</Button>
                <Button variant="ghost" onClick={() => setPreview(null)}><X size={14} /> Clear</Button>
                {bad ? <span className="text-xs text-muted">Rows with problems are skipped and listed in an error report.</span> : null}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <JobProgress job={job.data} error={job.error} onAgain={() => { setJobId(null); setPreview(null); }} />
      )}

      <h2 className="mt-8 mb-2 text-sm font-semibold">Import history</h2>
      {history.error ? <ErrorBox error={history.error} onRetry={() => history.refetch()} /> : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted border-b border-line">
              <tr><th className="px-4 py-2 font-medium">File</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 font-medium">Imported</th><th className="px-4 py-2 font-medium">Failed</th><th className="px-4 py-2 font-medium hidden md:table-cell">When</th><th /></tr>
            </thead>
            <tbody>
              {history.data?.results.length === 0 ? <tr><td colSpan={6} className="px-4 py-6 text-center text-muted">No imports yet.</td></tr> : history.data?.results.map((j) => (
                <tr key={j.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2 max-w-[220px] truncate">{j.file_name}</td>
                  <td className="px-4 py-2"><StatusPill status={j.status} /></td>
                  <td className="px-4 py-2 mono text-xs">{j.imported}</td>
                  <td className="px-4 py-2 mono text-xs">{j.failed}{j.duplicates ? ` · ${j.duplicates} dup` : ""}</td>
                  <td className="px-4 py-2 text-xs text-muted hidden md:table-cell">{relativeTime(j.created_at)}{j.uploaded_by ? ` · ${j.uploaded_by}` : ""}</td>
                  <td className="px-4 py-2 text-right">{j.failed + j.duplicates > 0 ? <ErrorsLink id={j.id} /> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

function Notice({ children, tone = "amber" }: { children: React.ReactNode; tone?: "amber" | "red" }) {
  return (
    <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${tone === "red" ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" : "bg-amber-500/10 text-amber-800 dark:text-amber-300"}`}>
      <AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{children}</span>
    </p>
  );
}

function StatusPill({ status }: { status: Job["status"] }) {
  const tone = status === "completed" ? "green" : status === "failed" ? "red" : "blue";
  return <Pill tone={tone}>{status}</Pill>;
}

function ErrorsLink({ id }: { id: number }) {
  return (
    <button onClick={() => adminDownload(`/admin/bulk-jobs/${id}/errors.csv`, `import-${id}-errors.csv`).catch((e) => toast.error((e as Error).message))}
      className="inline-flex items-center gap-1 text-xs text-[var(--color-accent)] font-medium"><Download size={13} /> Error report</button>
  );
}

function JobProgress({ job, error, onAgain }: { job?: Job; error: unknown; onAgain: () => void }) {
  if (error) return <ErrorBox error={error} />;
  if (!job) return <Card className="p-6"><Loader2 className="animate-spin" /></Card>;
  const pct = job.total ? Math.round((job.processed / job.total) * 100) : 0;
  const finished = job.status === "completed" || job.status === "failed";
  return (
    <Card className="p-5 space-y-3" >
      <div className="flex items-center gap-2" aria-live="polite">
        {finished ? (job.status === "completed" ? <CheckCircle2 className="text-emerald-600" /> : <AlertTriangle className="text-rose-600" />) : <Loader2 className="animate-spin text-[var(--color-accent)]" />}
        <p className="font-medium">{job.status === "completed" ? "Import finished" : job.status === "failed" ? "Import failed" : job.status === "queued" ? "Waiting to start…" : "Importing…"}</p>
        <span className="ml-auto text-xs text-muted">{job.file_name}</span>
      </div>
      <div className="h-2 rounded-full bg-[var(--surface)] overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-[var(--color-accent)] transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="mono text-xs text-muted">{job.processed.toLocaleString()} / {job.total.toLocaleString()} rows</p>
      {job.error_message ? <p className="text-sm text-rose-600">{job.error_message}</p> : null}
      {job.status === "queued" && Date.now() - new Date(job.created_at).getTime() > 20_000 ? (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          Still waiting to start. The background worker may not be running; the import will begin as soon as it is.
        </p>
      ) : null}
      {finished ? (
        <>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-emerald-500/10 p-3"><p className="mono text-xl font-semibold">{job.imported}</p><p className="text-xs text-muted">imported</p></div>
            <div className="rounded-lg bg-amber-500/10 p-3"><p className="mono text-xl font-semibold">{job.duplicates}</p><p className="text-xs text-muted">duplicates skipped</p></div>
            <div className="rounded-lg bg-rose-500/10 p-3"><p className="mono text-xl font-semibold">{job.failed}</p><p className="text-xs text-muted">failed</p></div>
          </div>
          {job.categories_created.length ? <p className="text-sm">New categories created: {job.categories_created.join(", ")}</p> : null}
          <div className="flex gap-2">
            {job.failed + job.duplicates > 0 ? <ErrorsLink id={job.id} /> : null}
            <Button variant="outline" size="sm" onClick={onAgain} className="ml-auto">Upload another file</Button>
          </div>
        </>
      ) : null}
    </Card>
  );
}

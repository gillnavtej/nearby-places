"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Flag, Navigation, Phone } from "lucide-react";
import { toast } from "sonner";
import { ApiError, apiFetch, qs } from "@/lib/api";
import { formatDistance, haversineKm, phoneHref, relativeTime, safeUrl } from "@/lib/format";
import type { Paged, Service } from "@/lib/types";
import { useQuery } from "@tanstack/react-query";
import { CategoryBadge, Stars } from "@/components/ui/CategoryDot";
import { useUI } from "@/store/ui";

const DetailMap = dynamic(() => import("./DetailMap"), { ssr: false, loading: () => <div className="skeleton h-full w-full !rounded-none" /> });

const LABELS: Record<string, string> = { address: "Address", phone: "Phone", hours: "Hours", website: "Website", city: "City" };
const ORDER = ["address", "phone", "hours", "website"];

export default function DetailClient({ service }: { service: Service }) {
  const user = useUI((s) => s.userLocation);
  const distance = user ? haversineKm(user, { lat: service.latitude, lng: service.longitude }) : null;
  const meta = service.metadata || {};
  const keys = [...ORDER.filter((k) => k in meta), ...Object.keys(meta).filter((k) => !ORDER.includes(k))];
  const phone = phoneHref(meta.phone);
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${service.latitude},${service.longitude}`;

  const alternatives = useQuery({
    queryKey: ["alternatives", service.id],
    queryFn: () =>
      apiFetch<Paged<Service>>(`/services/nearby/${qs({ lat: service.latitude, lng: service.longitude, radius_km: 5, category: service.primary_category.slug, limit: 4 })}`),
  });
  const alts = (alternatives.data?.results || []).filter((s) => s.id !== service.id).slice(0, 3);

  return (
    <div className="min-h-dvh surface">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-[var(--ink)]"><ArrowLeft size={16} /> Back to map</Link>
        <article className="mt-4 rounded-2xl border border-line panel overflow-hidden">
          <div className="h-48 sm:h-60 isolate"><DetailMap lat={service.latitude} lng={service.longitude} color={service.primary_category.color} icon={service.primary_category.icon} name={service.name} /></div>
          <div className="p-5 sm:p-6">
            <h1 className="text-2xl font-semibold leading-tight">{service.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <CategoryBadge cat={service.primary_category} size="md" />
              <Stars rating={service.rating} />
              {distance !== null ? <span className="text-sm"><span className="mono">{formatDistance(distance)}</span> <span className="text-muted">from you</span></span> : null}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {phone ? (
                <a href={phone} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-white"><Phone size={15} /> Call</a>
              ) : null}
              <a href={directions} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-[var(--surface)]">
                <Navigation size={15} /> Directions
              </a>
            </div>
            {keys.length ? (
              <dl className="mt-6 divide-y divide-[var(--line)] border-y border-line text-sm">
                {keys.map((k) => {
                  const v = meta[k];
                  const text = typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v) : JSON.stringify(v);
                  const url = k === "website" ? safeUrl(v) : null;
                  const tel = k === "phone" ? phoneHref(v) : null;
                  return (
                    <div key={k} className="grid grid-cols-3 gap-3 py-2.5">
                      <dt className="text-muted">{LABELS[k] || k.replace(/_/g, " ")}</dt>
                      <dd className="col-span-2 break-words">
                        {url ? <a className="text-[var(--color-accent)] underline" href={url} target="_blank" rel="noopener noreferrer nofollow">{text}</a>
                          : tel ? <a className="text-[var(--color-accent)]" href={tel}>{text}</a> : text}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : null}
            <p className="mt-4 text-xs text-muted">
              Coordinates <span className="mono">{service.latitude}, {service.longitude}</span> · Updated {relativeTime(service.updated_at)}
            </p>
            <ReportLink serviceId={service.id} />
          </div>
        </article>
        <section className="mt-6">
          <h2 className="text-sm font-semibold mb-2">Nearby alternatives</h2>
          {alternatives.isLoading ? <div className="skeleton h-16" /> : alts.length ? (
            <ul className="grid gap-2 sm:grid-cols-3">
              {alts.map((a) => (
                <li key={a.id}>
                  <Link href={`/services/${a.id}`} className="block rounded-xl border border-line panel p-3 hover:border-[var(--color-accent)]">
                    <p className="font-medium text-sm truncate">{a.name}</p>
                    <p className="mt-1 text-xs"><span className="mono">{formatDistance(a.distance_km)}</span> <span className="text-muted">away</span></p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No other {service.primary_category.name.toLowerCase()} within 5 km.</p>}
        </section>
      </div>
    </div>
  );
}

function ReportLink({ serviceId }: { serviceId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("closed");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      const r = await apiFetch<{ message: string }>(`/services/${serviceId}/reports/`, { method: "POST", body: JSON.stringify({ reason, note }) });
      toast.success(r.message);
      setOpen(false);
      setNote("");
    } catch (e) {
      toast.error(e instanceof ApiError && e.status === 429 ? `Too many reports. Try again in ${Math.ceil((e.retryAfter || 60) / 60)} min.` : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted hover:text-[var(--ink)]"><Flag size={13} /> Report an issue</button>
      {open ? (
        <div role="dialog" aria-modal="true" aria-labelledby="report-title" className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
          <div className="w-full max-w-sm rounded-2xl panel border border-line p-5 shadow-xl">
            <h2 id="report-title" className="font-semibold">Report an issue</h2>
            <fieldset className="mt-3 space-y-1.5 text-sm">
              <legend className="sr-only">Reason</legend>
              {[["closed", "Closed permanently"], ["wrong_location", "Wrong location"], ["wrong_details", "Wrong details"], ["other", "Something else"]].map(([v, l]) => (
                <label key={v} className="flex items-center gap-2"><input type="radio" name="reason" value={v} checked={reason === v} onChange={() => setReason(v)} /> {l}</label>
              ))}
            </fieldset>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} placeholder="Anything else? (optional)" className="mt-3 w-full rounded-lg border border-line bg-transparent p-2 text-sm" />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-sm">Cancel</button>
              <button autoFocus onClick={submit} disabled={busy} className="rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Sending…" : "Send report"}</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

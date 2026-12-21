"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardPaste, Plus, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { adminFetch } from "@/lib/adminAuth";
import type { AdminCategory, AdminService } from "@/lib/adminTypes";
import { ApiError } from "@/lib/api";
import { CITIES } from "@/lib/config";
import { parseCoordinates } from "@/lib/geo";
import type { LatLng } from "@/lib/types";
import { CategoryBadge, Stars } from "@/components/ui/CategoryDot";
import { Button, Card, Field, inputCls, Modal } from "./ui";

const LocationPicker = dynamic(() => import("./LocationPicker"), { ssr: false, loading: () => <div className="skeleton h-full w-full" /> });

type Meta = { key: string; value: string };
const toRows = (m: Record<string, unknown>): Meta[] => Object.entries(m || {}).map(([key, v]) => ({ key, value: typeof v === "string" ? v : JSON.stringify(v) }));

export default function ServiceForm({ initial }: { initial?: AdminService }) {
  const router = useRouter();
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ["admin", "categories"], queryFn: () => adminFetch<AdminCategory[]>("/admin/categories/") });
  const [name, setName] = useState(initial?.name ?? "");
  const [primary, setPrimary] = useState(initial?.primary_category.slug ?? "");
  const [extra, setExtra] = useState<string[]>(initial ? initial.categories.filter((c) => c !== initial.primary_category.slug) : []);
  const [point, setPoint] = useState<LatLng | null>(initial ? { lat: initial.latitude, lng: initial.longitude } : null);
  const [latText, setLatText] = useState(initial ? String(initial.latitude) : "");
  const [lngText, setLngText] = useState(initial ? String(initial.longitude) : "");
  const [rating, setRating] = useState(initial?.rating != null ? String(initial.rating) : "");
  const [meta, setMeta] = useState<Meta[]>(initial ? toRows(initial.metadata) : [{ key: "address", value: "" }, { key: "phone", value: "" }, { key: "hours", value: "" }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [zeroConfirm, setZeroConfirm] = useState(false);
  const [conflict, setConflict] = useState(false);
  const readOnly = initial ? !initial.is_active : false;

  const active = useMemo(() => (cats.data ?? []).filter((c) => c.is_active || c.slug === primary || extra.includes(c.slug)), [cats.data, primary, extra]);
  const primaryCat = cats.data?.find((c) => c.slug === primary);

  const setFromPoint = (p: LatLng) => {
    setPoint(p);
    setLatText(String(p.lat));
    setLngText(String(p.lng));
    setErrors((e) => ({ ...e, latitude: "", longitude: "" }));
  };
  const onCoordText = (lat: string, lng: string) => {
    setLatText(lat);
    setLngText(lng);
    const a = Number(lat.replace(/\s/g, "")), b = Number(lng.replace(/\s/g, ""));
    if (lat && lng && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) setPoint({ lat: a, lng: b });
  };
  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      const parsed = parseCoordinates(text);
      if (!parsed) return toast.error("Clipboard doesn't contain coordinates like 18.5204, 73.8567");
      setFromPoint(parsed.swappedSuggestion ?? parsed.point);
      if (parsed.swappedSuggestion) toast("Coordinates looked swapped — we flipped them.");
    } catch {
      toast.error("Couldn't read the clipboard. Paste into the fields instead.");
    }
  }

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = "Use at least 2 characters.";
    if (!primary) e.primary_category = "Choose a category.";
    const lat = Number(latText), lng = Number(lngText);
    if (latText.includes(",") || lngText.includes(",")) e.latitude = "Use a dot for decimals, e.g. 18.5204.";
    else if (!latText || !Number.isFinite(lat) || Math.abs(lat) > 90) e.latitude = "Latitude must be between -90 and 90.";
    if (!lngText || !Number.isFinite(lng) || Math.abs(lng) > 180) e.longitude = "Longitude must be between -180 and 180.";
    if (rating && (!Number.isFinite(Number(rating)) || Number(rating) < 0 || Number(rating) > 5)) e.rating = "Rating is 0 to 5.";
    const keys = meta.filter((m) => m.key.trim()).map((m) => m.key.trim().toLowerCase());
    if (new Set(keys).size !== keys.length) e.metadata = "Each detail name can appear once.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function save(force = false) {
    if (!validate()) return;
    if (!force && Number(latText) === 0 && Number(lngText) === 0) return setZeroConfirm(true);
    setZeroConfirm(false);
    setBusy(true);
    const metadata = Object.fromEntries(meta.filter((m) => m.key.trim() && m.value.trim()).map((m) => [m.key.trim(), m.value.trim()]));
    const body = {
      name: name.trim(), primary_category: primary, additional_categories: extra.filter((s) => s !== primary),
      latitude: Number(latText), longitude: Number(lngText), rating: rating === "" ? null : rating, metadata,
      ...(initial ? { version: initial.version } : {}),
    };
    try {
      const saved = await adminFetch<AdminService>(initial ? `/admin/services/${initial.id}/` : "/admin/services/", { method: initial ? "PATCH" : "POST", body: JSON.stringify(body) });
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["services"] });
      qc.invalidateQueries({ queryKey: ["nearby"] });
      const dup = saved.warnings?.find((w) => w.code === "possible_duplicate");
      if (dup) toast.warning(`Saved. A similar service exists nearby: “${dup.name}”.`, { action: { label: "Open", onClick: () => router.push(`/admin/services/${dup.id}/edit`) } });
      else toast.success(initial ? "Changes saved" : "Service added");
      router.push("/admin/services");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setConflict(true);
      else if (err instanceof ApiError && err.fields) {
        setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k === "non_field_errors" ? "form" : k, v.join(" ")])));
      } else toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!initial) return;
    await adminFetch(`/admin/services/${initial.id}/restore/`, { method: "POST" });
    qc.invalidateQueries({ queryKey: ["admin"] });
    toast.success("Restored");
    router.refresh();
    window.location.reload();
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {readOnly ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <span>This service is deleted and hidden from the map.</span>
            <Button type="button" size="sm" variant="outline" onClick={restore}><RotateCcw size={13} /> Restore</Button>
          </div>
        ) : null}
        {errors.form ? <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-700">{errors.form}</p> : null}
        <fieldset disabled={readOnly || busy} className="space-y-4">
          <Card className="p-4 space-y-4">
            <Field label="Name" htmlFor="name" error={errors.name}>
              <input id="name" value={name} maxLength={250} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="e.g. City Care Hospital" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Primary category" htmlFor="cat" error={errors.primary_category}>
                <select id="cat" value={primary} onChange={(e) => { setPrimary(e.target.value); setExtra((x) => x.filter((s) => s !== e.target.value)); }} className={inputCls}>
                  <option value="">Choose…</option>
                  {active.map((c) => <option key={c.slug} value={c.slug}>{c.name}{c.is_active ? "" : " (inactive)"}</option>)}
                </select>
              </Field>
              <Field label="Rating" htmlFor="rating" error={errors.rating} hint="Optional, 0–5">
                <input id="rating" inputMode="decimal" value={rating} onChange={(e) => setRating(e.target.value)} className={inputCls} placeholder="4.2" />
              </Field>
            </div>
            <Field label="Also listed under" hint="Optional extra categories" error={errors.additional_categories}>
              <div className="flex flex-wrap gap-1.5">
                {active.filter((c) => c.slug !== primary).map((c) => {
                  const on = extra.includes(c.slug);
                  return (
                    <button type="button" key={c.slug} aria-pressed={on} onClick={() => setExtra((x) => (on ? x.filter((s) => s !== c.slug) : [...x, c.slug]))}
                      className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-transparent text-white" : "border-line"}`} style={on ? { background: c.color } : undefined}>
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </Field>
          </Card>
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Location</h2>
              <Button type="button" size="sm" variant="ghost" onClick={paste}><ClipboardPaste size={13} /> Paste coordinates</Button>
            </div>
            <p className="text-xs text-muted">Click the map to place the pin, then drag it to adjust.</p>
            <div className="h-64 isolate"><LocationPicker value={point} onChange={setFromPoint} fallback={CITIES.pune} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Latitude" htmlFor="lat" error={errors.latitude}><input id="lat" inputMode="decimal" value={latText} onChange={(e) => onCoordText(e.target.value, lngText)} className={`${inputCls} mono`} placeholder="18.520400" /></Field>
              <Field label="Longitude" htmlFor="lng" error={errors.longitude}><input id="lng" inputMode="decimal" value={lngText} onChange={(e) => onCoordText(latText, e.target.value)} className={`${inputCls} mono`} placeholder="73.856700" /></Field>
            </div>
          </Card>
          <Card className="p-4 space-y-3">
            <h2 className="text-sm font-semibold">Details</h2>
            {errors.metadata ? <p className="text-xs text-rose-600">{errors.metadata}</p> : null}
            {meta.map((m, i) => (
              <div key={i} className="flex gap-2">
                <input aria-label="Detail name" value={m.key} onChange={(e) => setMeta((rows) => rows.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))} className={`${inputCls} w-36`} placeholder="name" />
                <input aria-label={`${m.key || "Detail"} value`} value={m.value} onChange={(e) => setMeta((rows) => rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))} className={inputCls} placeholder="value" />
                <button type="button" aria-label="Remove detail" onClick={() => setMeta((rows) => rows.filter((_, j) => j !== i))} className="rounded-md p-2 hover:bg-[var(--surface)]"><X size={15} /></button>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={() => setMeta((r) => [...r, { key: "", value: "" }])}><Plus size={13} /> Add detail</Button>
          </Card>
        </fieldset>
        {!readOnly ? (
          <div className="flex gap-2 sticky bottom-0 z-10 py-3 surface">
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : initial ? "Save changes" : "Add service"}</Button>
            <Link href="/admin/services" className="inline-flex items-center rounded-lg px-3.5 py-2 text-sm hover:bg-[var(--surface)]">Cancel</Link>
          </div>
        ) : null}
      </form>
      <aside className="space-y-2 lg:sticky lg:top-8 self-start">
        <p className="text-xs font-medium text-muted uppercase tracking-wide">Preview</p>
        <Card className="p-4">
          <p className="font-semibold">{name.trim() || "Service name"}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {primaryCat ? <CategoryBadge cat={primaryCat} /> : <span className="text-xs text-muted">No category</span>}
            <Stars rating={rating === "" ? null : Number(rating)} />
          </div>
          {meta.filter((m) => m.key && m.value).slice(0, 3).map((m) => <p key={m.key} className="mt-1.5 text-xs text-muted truncate">{m.value}</p>)}
        </Card>
        <p className="text-xs text-muted">This is how the card looks on the map.</p>
      </aside>
      <Modal open={zeroConfirm} title="Use 0, 0?" onClose={() => setZeroConfirm(false)}
        footer={<><Button variant="ghost" onClick={() => setZeroConfirm(false)}>Go back</Button><Button onClick={() => save(true)}>Save anyway</Button></>}>
        <p className="text-sm">0, 0 is in the Atlantic Ocean. It usually means the location was left empty.</p>
      </Modal>
      <Modal open={conflict} title="Someone else changed this service" onClose={() => setConflict(false)}
        footer={<><Button variant="ghost" onClick={() => setConflict(false)}>Keep editing</Button><Button onClick={() => window.location.reload()}>Load latest</Button></>}>
        <p className="text-sm">It was updated after you opened it. Load the latest version and apply your changes again.</p>
      </Modal>
    </div>
  );
}

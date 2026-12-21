"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GitMerge, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { adminFetch } from "@/lib/adminAuth";
import type { AdminCategory } from "@/lib/adminTypes";
import { ApiError } from "@/lib/api";
import { ICON_CHOICES, iconSvg } from "@/components/ui/icons";
import { Button, Card, ErrorBox, Field, inputCls, Modal, PageHeader, Pill } from "@/components/admin/ui";

type Dialog = { kind: "edit"; cat?: AdminCategory } | { kind: "merge"; cat: AdminCategory } | { kind: "delete"; cat: AdminCategory } | null;

export default function CategoriesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "categories"], queryFn: () => adminFetch<AdminCategory[]>("/admin/categories/") });
  const [dialog, setDialog] = useState<Dialog>(null);
  const cats = q.data ?? [];
  const groups = cats.filter((c) => !c.group);
  const children = (slug: string) => cats.filter((c) => c.group === slug);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin"] });
    qc.invalidateQueries({ queryKey: ["categories"] });
    qc.invalidateQueries({ queryKey: ["services"] });
  };

  async function toggle(c: AdminCategory) {
    try {
      await adminFetch(`/admin/categories/${c.slug}/`, { method: "PATCH", body: JSON.stringify({ is_active: !c.is_active }) });
      refresh();
      toast.success(c.is_active ? `“${c.name}” hidden from the map` : `“${c.name}” is visible again`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const row = (c: AdminCategory, nested = false) => (
    <li key={c.slug} className={`flex items-center gap-3 px-4 py-2.5 border-b border-line last:border-0 ${nested ? "pl-10" : ""}`}>
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full" style={{ background: c.color }} aria-hidden dangerouslySetInnerHTML={{ __html: iconSvg(c.icon, c.name) }} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{c.name} <span className="mono text-xs text-muted font-normal">{c.slug}</span></p>
        <p className="text-xs text-muted">{c.service_count} services{children(c.slug).length ? ` · group of ${children(c.slug).length}` : ""}</p>
      </div>
      <div className="hidden sm:flex gap-1.5">
        {c.created_from_import ? <Pill tone="blue">From import</Pill> : null}
        {!c.is_active ? <Pill tone="amber">Hidden</Pill> : null}
      </div>
      <label className="flex items-center gap-1.5 text-xs" title="Show on the public map">
        <input type="checkbox" checked={c.is_active} onChange={() => toggle(c)} aria-label={`${c.name} visible`} /> <span className="hidden md:inline">Visible</span>
      </label>
      <div className="flex gap-0.5">
        <button onClick={() => setDialog({ kind: "edit", cat: c })} aria-label={`Edit ${c.name}`} className="rounded-md p-1.5 hover:bg-[var(--surface)]"><Pencil size={15} /></button>
        <button onClick={() => setDialog({ kind: "merge", cat: c })} aria-label={`Merge ${c.name}`} className="rounded-md p-1.5 hover:bg-[var(--surface)]"><GitMerge size={15} /></button>
        <button onClick={() => setDialog({ kind: "delete", cat: c })} aria-label={`Delete ${c.name}`} className="rounded-md p-1.5 text-rose-600 hover:bg-rose-500/10"><Trash2 size={15} /></button>
      </div>
    </li>
  );

  return (
    <>
      <PageHeader title="Categories" subtitle="Categories are open-ended. Add new ones any time, group related ones, merge duplicates." actions={<Button onClick={() => setDialog({ kind: "edit" })}><Plus size={15} /> Add category</Button>} />
      {q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : (
        <Card>
          {q.isLoading ? <div className="p-4 space-y-2">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-8" />)}</div> : (
            <ul>{groups.map((g) => [row(g), ...children(g.slug).map((c) => row(c, true))])}</ul>
          )}
        </Card>
      )}
      {dialog?.kind === "edit" ? <EditDialog cat={dialog.cat} groups={groups.filter((g) => g.slug !== dialog.cat?.slug && g.service_count >= 0)} onClose={() => setDialog(null)} onDone={refresh} /> : null}
      {dialog?.kind === "merge" ? <MergeDialog cat={dialog.cat} all={cats} onClose={() => setDialog(null)} onDone={refresh} /> : null}
      {dialog?.kind === "delete" ? <DeleteDialog cat={dialog.cat} onClose={() => setDialog(null)} onDone={refresh} onMerge={() => setDialog({ kind: "merge", cat: dialog.cat })} /> : null}
    </>
  );
}

function EditDialog({ cat, groups, onClose, onDone }: { cat?: AdminCategory; groups: AdminCategory[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(cat?.name ?? "");
  const [group, setGroup] = useState(cat?.group ?? "");
  const [icon, setIcon] = useState(cat?.icon ?? "");
  const [color, setColor] = useState(cat?.color ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (name.trim().length < 2) return setError("Use at least 2 characters.");
    setBusy(true);
    try {
      const body: Record<string, unknown> = { name: name.trim(), group: group || null };
      if (icon) body.icon = icon;
      if (color) body.color = color;
      await adminFetch(cat ? `/admin/categories/${cat.slug}/` : "/admin/categories/", { method: cat ? "PATCH" : "POST", body: JSON.stringify(body) });
      toast.success(cat ? "Category updated" : `Added “${name.trim()}”`);
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError && e.fields ? Object.values(e.fields).flat().join(" ") : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open title={cat ? `Edit ${cat.name}` : "Add category"} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button></>}>
      {error ? <p role="alert" className="text-sm text-rose-600">{error}</p> : null}
      <Field label="Name" htmlFor="cn"><input id="cn" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} className={inputCls} placeholder="e.g. Blood Banks" /></Field>
      <Field label="Group" htmlFor="cg" hint="Optional. Groups can hold categories; a filter on a group includes all of them.">
        <select id="cg" value={group} onChange={(e) => setGroup(e.target.value)} className={inputCls}>
          <option value="">No group</option>
          {groups.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Icon" htmlFor="ci">
          <select id="ci" value={icon} onChange={(e) => setIcon(e.target.value)} className={inputCls}>
            <option value="">{cat ? "Keep" : "Automatic"}</option>
            {ICON_CHOICES.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </Field>
        <Field label="Colour" htmlFor="cc">
          <input id="cc" type="color" value={color || "#64748b"} onChange={(e) => setColor(e.target.value)} className="h-[38px] w-full rounded-lg border border-line bg-transparent" />
        </Field>
      </div>
    </Modal>
  );
}

function MergeDialog({ cat, all, onClose, onDone }: { cat: AdminCategory; all: AdminCategory[]; onClose: () => void; onDone: () => void }) {
  const [into, setInto] = useState("");
  const [busy, setBusy] = useState(false);
  const target = all.find((c) => c.slug === into);
  async function merge() {
    setBusy(true);
    try {
      await adminFetch(`/admin/categories/${cat.slug}/merge/`, { method: "POST", body: JSON.stringify({ into }) });
      toast.success(`Merged “${cat.name}” into “${target?.name}”`);
      onDone();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open title={`Merge ${cat.name}`} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={merge} disabled={!into || busy}>{busy ? "Merging…" : "Merge"}</Button></>}>
      <p className="text-sm">Move all {cat.service_count} services into another category. “{cat.name}” is kept as a search alias.</p>
      <Field label="Merge into" htmlFor="mi">
        <select id="mi" value={into} onChange={(e) => setInto(e.target.value)} className={inputCls}>
          <option value="">Choose…</option>
          {all.filter((c) => c.slug !== cat.slug && c.group !== cat.slug).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
      </Field>
    </Modal>
  );
}

function DeleteDialog({ cat, onClose, onDone, onMerge }: { cat: AdminCategory; onClose: () => void; onDone: () => void; onMerge: () => void }) {
  const [busy, setBusy] = useState(false);
  const blocked = cat.service_count > 0;
  async function del() {
    setBusy(true);
    try {
      await adminFetch(`/admin/categories/${cat.slug}/`, { method: "DELETE" });
      toast.success(`Deleted “${cat.name}”`);
      onDone();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open title={`Delete ${cat.name}?`} onClose={onClose}
      footer={blocked ? <><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={onMerge}>Merge instead</Button></>
        : <><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={del} disabled={busy}>Delete</Button></>}>
      <p className="text-sm">{blocked ? `${cat.service_count} services use this category. Merge it into another category, or hide it instead.` : "No services use this category. This can't be undone."}</p>
    </Modal>
  );
}

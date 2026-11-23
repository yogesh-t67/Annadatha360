"use client";

import { Ban, BookOpenCheck, CircleCheck, FlaskConical, Lightbulb, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR, { useSWRConfig } from "swr";

import { Dialog } from "@/components/dialog";
import { Alert, Badge, Button, Card, EmptyState, Field, PageTitle, SelectField, Spinner, StatCard, Tabs, TextAreaField } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import {
  type CropRef,
  type CropUse,
  day,
  KIND_LABELS,
  loadCrops,
  PRODUCT_KINDS,
  PRODUCT_STATUS,
  PRODUCT_STATUSES,
  type ProductKind,
  type ProductStatus,
  type RuleProduct,
  type RuleSummary,
  type RuleTip,
  TIP_TOPICS,
  type TipTopic,
  TOPIC_LABELS,
} from "@/lib/passport";

type Tab = "products" | "tips";

const errText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** The rule book farmers' entries are checked against: pesticides and fertilisers per crop, and crop-stage tips. */
export default function RuleBookPage() {
  const [tab, setTab] = useState<Tab>("products");
  const { data: summary } = useSWR<RuleSummary>("/admin/rules/summary", fetcher);
  const { data: crops = [] } = useSWR<CropRef[]>("rule-crops", loadCrops, { revalidateOnFocus: false });
  const cropNames = useMemo(() => Object.fromEntries(crops.map((c) => [c.code, c.name])), [crops]);

  return (
    <>
      <PageTitle title="Rule book" subtitle="What farmers' crop entries are checked against" />

      <div className="mb-5">
        <Alert kind="warning">
          <strong>The starting data is sample data.</strong> An agronomist must check every product against its CIB&amp;RC label claim (crops,
          dose, waiting days) and mark it reviewed. Until then, farmers are told the rule isn&apos;t checked yet.
        </Alert>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={FlaskConical} label="Products" value={summary?.products ?? "–"} />
        <StatCard
          icon={BookOpenCheck}
          label="Products not reviewed"
          value={summary?.products_unreviewed ?? "–"}
          tone={summary?.products_unreviewed ? "warning" : "success"}
        />
        <StatCard icon={Ban} label="Banned" value={summary?.banned ?? "–"} tone="danger" />
        <StatCard
          icon={Lightbulb}
          label="Crop tips"
          value={summary?.tips ?? "–"}
          tone="info"
          note={summary ? (summary.tips_unreviewed ? `${summary.tips_unreviewed} not reviewed` : "All reviewed") : undefined}
        />
      </div>

      <div className="mb-4">
        <Tabs<Tab>
          label="Rule book"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "products", label: "Products", count: summary?.products },
            { value: "tips", label: "Crop tips", count: summary?.tips },
          ]}
        />
      </div>

      {tab === "products" ? <Products crops={crops} cropNames={cropNames} /> : <Tips crops={crops} cropNames={cropNames} />}
    </>
  );
}

function Reviewed({ at, by }: { at: string | null; by: string | null }) {
  return at ? (
    <span className="inline-flex flex-col">
      <Badge tone="success">
        <CircleCheck className="size-3" aria-hidden /> Reviewed
      </Badge>
      <span className="mt-0.5 text-micro text-muted">
        {day(at)}
        {by && ` · ${by}`}
      </span>
    </span>
  ) : (
    <Badge tone="warning">Not reviewed</Badge>
  );
}

// ---------- products ----------

type CropProps = { crops: CropRef[]; cropNames: Record<string, string> };

function Products({ crops, cropNames }: CropProps) {
  const { mutate: mutateKey } = useSWRConfig();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [crop, setCrop] = useState("");
  const [unreviewed, setUnreviewed] = useState(false);
  const [editing, setEditing] = useState<RuleProduct | "new" | null>(null);
  const [deleting, setDeleting] = useState<RuleProduct | null>(null);
  const [failure, setFailure] = useState("");

  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (kind) params.set("kind", kind);
  if (status) params.set("status", status);
  if (crop) params.set("crop", crop);
  if (unreviewed) params.set("unreviewed", "true");
  const { data: rows, error, mutate } = useSWR<RuleProduct[]>(`/admin/rules/products?${params}`, fetcher, { keepPreviousData: true });

  async function refresh() {
    await Promise.all([mutate(), mutateKey("/admin/rules/summary")]);
  }

  async function review(p: RuleProduct) {
    setFailure("");
    try {
      await api(`/admin/rules/products/${p.id}/review`, { method: "POST" });
      await refresh();
    } catch (e) {
      setFailure(errText(e, "Couldn't mark it reviewed."));
    }
  }

  async function remove(p: RuleProduct) {
    setFailure("");
    try {
      await api(`/admin/rules/products/${p.id}`, { method: "DELETE" });
      setDeleting(null);
      await refresh();
    } catch (e) {
      setFailure(errText(e, "Couldn't delete it."));
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="relative block min-w-[14rem] flex-1">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            className="h-11 w-full rounded-sm border border-border-input bg-surface pl-9 pr-3 text-body focus:border-brand-600"
            placeholder="Search name, brand or ingredient"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <SelectField
          label="Kind"
          className="w-full sm:w-40 [&_label]:sr-only"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          placeholder="All kinds"
          options={PRODUCT_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
        />
        <SelectField
          label="Status"
          className="w-full sm:w-36 [&_label]:sr-only"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          placeholder="Any status"
          options={PRODUCT_STATUSES.map((s) => ({ value: s, label: PRODUCT_STATUS[s].label }))}
        />
        <SelectField
          label="Crop"
          className="w-full sm:w-40 [&_label]:sr-only"
          value={crop}
          onChange={(e) => setCrop(e.target.value)}
          placeholder="All crops"
          options={crops.map((c) => ({ value: c.code, label: c.name }))}
        />
        <label className="flex h-11 cursor-pointer items-center gap-2 rounded-sm border border-line bg-surface px-3 text-body">
          <input type="checkbox" className="size-4 accent-brand-600" checked={unreviewed} onChange={(e) => setUnreviewed(e.target.checked)} />
          Not reviewed only
        </label>
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" aria-hidden /> Add product
        </Button>
      </div>

      {failure && !deleting && <Alert kind="error">{failure}</Alert>}
      {error && <Alert kind="error">{error.message ?? "Couldn't load products."}</Alert>}
      {!rows && !error && <Spinner />}
      {rows && rows.length === 0 && <EmptyState icon={FlaskConical} title="No products match">Try other filters.</EmptyState>}
      {rows && rows.length > 0 && (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-left text-body">
              <thead className="border-b border-line bg-canvas text-micro uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Product</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">Approved on (waiting days)</th>
                  <th className="px-4 py-2.5 font-semibold">Review</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((p) => {
                  const s = PRODUCT_STATUS[p.status];
                  return (
                    <tr key={p.id} className="align-top">
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => setEditing(p)} className="text-left font-medium hover:text-brand-700 hover:underline">
                          {p.name}
                        </button>
                        <p className="text-caption text-muted">
                          {[KIND_LABELS[p.kind] ?? p.kind, p.active_ingredient].filter(Boolean).join(" · ")}
                        </p>
                        {p.brands && <p className="line-clamp-1 text-micro text-muted">{p.brands}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={s?.tone}>{s?.label ?? p.status}</Badge>
                        {p.status_note && <p className="mt-1 max-w-[14rem] text-micro text-muted">{p.status_note}</p>}
                      </td>
                      <td className="px-4 py-3">
                        {p.uses.length === 0 ? (
                          <span className="text-caption text-muted">—</span>
                        ) : (
                          <ul className="flex max-w-[22rem] flex-wrap gap-1">
                            {p.uses.map((u, i) => (
                              <li key={i} className="rounded-sm bg-canvas px-1.5 py-0.5 text-micro" title={[u.target, u.dose].filter(Boolean).join(" · ")}>
                                {cropNames[u.crop_code] ?? u.crop_code}
                                {u.waiting_days != null && <span className="text-muted"> ({u.waiting_days}d)</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Reviewed at={p.reviewed_at} by={p.reviewed_by} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          {!p.reviewed_at && (
                            <Button variant="secondary" className="h-9 text-caption" onClick={() => review(p)}>
                              Mark reviewed
                            </Button>
                          )}
                          <Button variant="ghost" className="h-9 px-2" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                          <Button variant="ghost" className="h-9 px-2" aria-label={`Delete ${p.name}`} onClick={() => setDeleting(p)}>
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {editing && (
        <ProductDialog
          key={editing === "new" ? "new" : editing.id}
          product={editing === "new" ? null : editing}
          crops={crops}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
        />
      )}

      <Dialog open={!!deleting} onClose={() => setDeleting(null)} title={`Delete ${deleting?.name ?? ""}?`}>
        <p className="mb-4 text-body text-muted">
          It leaves the rule book. Farmers&apos; entries naming it will show as &ldquo;not in our list&rdquo;. Usually it&apos;s better to mark it
          banned or restricted instead.
        </p>
        {failure && <Alert kind="error">{failure}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => deleting && remove(deleting)}>
            Delete
          </Button>
        </div>
      </Dialog>
    </>
  );
}

type ProductForm = {
  name: string;
  kind: ProductKind;
  active_ingredient: string;
  brands: string;
  status: ProductStatus;
  status_note: string;
  source: string;
  uses: { crop_code: string; target: string; dose: string; waiting_days: string }[];
};

function ProductDialog({
  product,
  crops,
  onClose,
  onSaved,
}: {
  product: RuleProduct | null;
  crops: CropRef[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<ProductForm>(() => ({
    name: product?.name ?? "",
    kind: product?.kind ?? "insecticide",
    active_ingredient: product?.active_ingredient ?? "",
    brands: product?.brands ?? "",
    status: product?.status ?? "approved",
    status_note: product?.status_note ?? "",
    source: product?.source ?? "",
    uses: (product?.uses ?? []).map((u) => ({
      crop_code: u.crop_code,
      target: u.target,
      dose: u.dose ?? "",
      waiting_days: u.waiting_days != null ? String(u.waiting_days) : "",
    })),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof ProductForm>(k: K, v: ProductForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setUse = (i: number, k: keyof ProductForm["uses"][number], v: string) =>
    setForm((f) => ({ ...f, uses: f.uses.map((u, j) => (j === i ? { ...u, [k]: v } : u)) }));

  async function save(e: { preventDefault(): void }, review = false) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const uses: CropUse[] = form.uses
      .filter((u) => u.crop_code)
      .map((u) => ({
        crop_code: u.crop_code,
        target: u.target.trim(),
        dose: u.dose.trim() || null,
        waiting_days: u.waiting_days === "" ? null : Number(u.waiting_days),
      }));
    const body = {
      name: form.name.trim(),
      kind: form.kind,
      active_ingredient: form.active_ingredient.trim() || null,
      brands: form.brands.trim() || null,
      status: form.status,
      status_note: form.status_note.trim() || null,
      source: form.source.trim() || null,
      uses,
    };
    try {
      const saved = product
        ? await api<RuleProduct>(`/admin/rules/products/${product.id}`, { method: "PUT", body })
        : await api<RuleProduct>("/admin/rules/products", { method: "POST", body });
      if (review) await api(`/admin/rules/products/${saved.id}/review`, { method: "POST" });
      onSaved();
    } catch (err) {
      setError(errText(err, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={product ? `Edit ${product.name}` : "Add product"} wide>
      <form onSubmit={(e) => save(e)} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required value={form.name} onChange={(e) => set("name", e.target.value)} hint="The active ingredient, e.g. Chlorantraniliprole" />
          <SelectField label="Kind" value={form.kind} onChange={(e) => set("kind", e.target.value as ProductKind)} options={PRODUCT_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))} />
          <Field label="Active ingredient / strength" optional value={form.active_ingredient} onChange={(e) => set("active_ingredient", e.target.value)} />
          <SelectField
            label="Status"
            value={form.status}
            onChange={(e) => set("status", e.target.value as ProductStatus)}
            options={PRODUCT_STATUSES.map((s) => ({ value: s, label: PRODUCT_STATUS[s].label }))}
          />
        </div>
        <Field label="Brand names" optional value={form.brands} onChange={(e) => set("brands", e.target.value)} hint="Comma separated. Farmers' entries are matched on these." />
        {form.status !== "approved" && (
          <TextAreaField label="Why banned / restricted" optional rows={2} value={form.status_note} onChange={(e) => set("status_note", e.target.value)} />
        )}
        <Field label="Source" optional value={form.source} onChange={(e) => set("source", e.target.value)} placeholder="CIB&RC label claim, Govt order no." />

        <fieldset className="space-y-2 pt-1">
          <legend className="mb-1 text-body font-medium">Approved crop uses</legend>
          {form.uses.length === 0 && <p className="text-caption text-muted">Not approved on any crop yet.</p>}
          {form.uses.map((u, i) => (
            <div key={i} className="grid gap-2 rounded-sm border border-line p-2.5 sm:grid-cols-[10rem_1fr_8rem_6rem_auto] sm:items-end">
              <SelectField label="Crop" value={u.crop_code} onChange={(e) => setUse(i, "crop_code", e.target.value)} placeholder="Choose" options={crops.map((c) => ({ value: c.code, label: c.name }))} />
              <Field label="Target pest / use" value={u.target} onChange={(e) => setUse(i, "target", e.target.value)} />
              <Field label="Dose" value={u.dose} onChange={(e) => setUse(i, "dose", e.target.value)} placeholder="per acre" />
              <Field label="Wait (days)" inputMode="numeric" value={u.waiting_days} onChange={(e) => setUse(i, "waiting_days", e.target.value.replace(/\D/g, ""))} />
              <Button
                type="button"
                variant="ghost"
                className="px-2"
                aria-label="Remove this crop"
                onClick={() => setForm((f) => ({ ...f, uses: f.uses.filter((_, j) => j !== i) }))}
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            className="h-9 text-caption"
            onClick={() => setForm((f) => ({ ...f, uses: [...f.uses, { crop_code: "", target: "", dose: "", waiting_days: "" }] }))}
          >
            <Plus className="size-4" aria-hidden /> Add crop
          </Button>
        </fieldset>

        {product?.reviewed_at && <p className="text-micro text-muted">Saving a change clears the review; it must be checked again.</p>}
        {error && <Alert kind="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="secondary" loading={busy} disabled={form.name.trim().length < 2} onClick={(e) => save(e, true)}>
            Save &amp; mark reviewed
          </Button>
          <Button type="submit" loading={busy} disabled={form.name.trim().length < 2}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ---------- tips ----------

function Tips({ crops, cropNames }: CropProps) {
  const { mutate: mutateKey } = useSWRConfig();
  const [crop, setCrop] = useState("");
  const [editing, setEditing] = useState<RuleTip | "new" | null>(null);
  const [deleting, setDeleting] = useState<RuleTip | null>(null);
  const [failure, setFailure] = useState("");
  const { data: rows, error, mutate } = useSWR<RuleTip[]>(`/admin/rules/tips${crop ? `?crop=${crop}` : ""}`, fetcher, { keepPreviousData: true });

  async function refresh() {
    await Promise.all([mutate(), mutateKey("/admin/rules/summary")]);
  }

  async function review(t: RuleTip) {
    setFailure("");
    try {
      await api(`/admin/rules/tips/${t.id}/review`, { method: "POST" });
      await refresh();
    } catch (e) {
      setFailure(errText(e, "Couldn't mark it reviewed."));
    }
  }

  async function remove(t: RuleTip) {
    setFailure("");
    try {
      await api(`/admin/rules/tips/${t.id}`, { method: "DELETE" });
      setDeleting(null);
      await refresh();
    } catch (e) {
      setFailure(errText(e, "Couldn't delete it."));
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <SelectField
          label="Crop"
          className="w-full sm:w-56 [&_label]:sr-only"
          value={crop}
          onChange={(e) => setCrop(e.target.value)}
          placeholder="All crops"
          options={crops.map((c) => ({ value: c.code, label: c.name }))}
        />
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" aria-hidden /> Add tip
        </Button>
      </div>

      {failure && !deleting && <Alert kind="error">{failure}</Alert>}
      {error && <Alert kind="error">{error.message ?? "Couldn't load tips."}</Alert>}
      {!rows && !error && <Spinner />}
      {rows && rows.length === 0 && <EmptyState icon={Lightbulb} title="No tips for this crop">Add the first one: what to do between which days after sowing.</EmptyState>}
      {rows && rows.length > 0 && (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-line">
            {rows.map((t) => (
              <li key={t.id} className="flex flex-wrap items-start gap-4 px-5 py-3.5">
                <div className="w-28 shrink-0">
                  <p className="font-semibold tabular-nums">
                    Day {t.from_day}–{t.to_day}
                  </p>
                  {!crop && <p className="text-micro text-muted">{cropNames[t.crop_code] ?? t.crop_code}</p>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="info">{TOPIC_LABELS[t.topic] ?? t.topic}</Badge>
                    <button type="button" onClick={() => setEditing(t)} className="text-left font-medium hover:text-brand-700 hover:underline">
                      {t.title_en}
                    </button>
                  </div>
                  <p className="mt-0.5 font-[family-name:var(--font-noto-telugu)] text-caption text-muted">{t.title_te}</p>
                </div>
                <div className="flex shrink-0 items-start gap-2">
                  <Reviewed at={t.reviewed_at} by={t.reviewed_by} />
                  {!t.reviewed_at && (
                    <Button variant="secondary" className="h-9 text-caption" onClick={() => review(t)}>
                      Mark reviewed
                    </Button>
                  )}
                  <Button variant="ghost" className="h-9 px-2" aria-label="Edit tip" onClick={() => setEditing(t)}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button variant="ghost" className="h-9 px-2" aria-label="Delete tip" onClick={() => setDeleting(t)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {editing && (
        <TipDialog
          key={editing === "new" ? "new" : editing.id}
          tip={editing === "new" ? null : editing}
          defaultCrop={crop}
          crops={crops}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
        />
      )}

      <Dialog open={!!deleting} onClose={() => setDeleting(null)} title="Delete this tip?">
        <p className="mb-4 text-body text-muted">&ldquo;{deleting?.title_en}&rdquo; stops showing to farmers.</p>
        {failure && <Alert kind="error">{failure}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => deleting && remove(deleting)}>
            Delete
          </Button>
        </div>
      </Dialog>
    </>
  );
}

function TipDialog({
  tip,
  defaultCrop,
  crops,
  onClose,
  onSaved,
}: {
  tip: RuleTip | null;
  defaultCrop: string;
  crops: CropRef[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(() => ({
    crop_code: tip?.crop_code ?? defaultCrop,
    from_day: tip ? String(tip.from_day) : "",
    to_day: tip ? String(tip.to_day) : "",
    topic: (tip?.topic ?? "general") as TipTopic,
    title_en: tip?.title_en ?? "",
    title_te: tip?.title_te ?? "",
    body_en: tip?.body_en ?? "",
    body_te: tip?.body_te ?? "",
    source: tip?.source ?? "",
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const digits = (k: "from_day" | "to_day") => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value.replace(/\D/g, "") }));

  const ready =
    form.crop_code && form.from_day !== "" && form.to_day !== "" && [form.title_en, form.title_te, form.body_en, form.body_te].every((s) => s.trim().length >= 2);

  async function save(e: { preventDefault(): void }, review = false) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = {
      ...form,
      from_day: Number(form.from_day),
      to_day: Number(form.to_day),
      source: form.source.trim() || null,
    };
    try {
      const saved = tip
        ? await api<RuleTip>(`/admin/rules/tips/${tip.id}`, { method: "PUT", body })
        : await api<RuleTip>("/admin/rules/tips", { method: "POST", body });
      if (review) await api(`/admin/rules/tips/${saved.id}/review`, { method: "POST" });
      onSaved();
    } catch (err) {
      setError(errText(err, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={tip ? "Edit tip" : "Add tip"} wide>
      <form onSubmit={(e) => save(e)} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-4">
          <SelectField label="Crop" required className="sm:col-span-2" value={form.crop_code} onChange={set("crop_code")} placeholder="Choose" options={crops.map((c) => ({ value: c.code, label: c.name }))} />
          <Field label="From day" required inputMode="numeric" value={form.from_day} onChange={digits("from_day")} />
          <Field label="To day" required inputMode="numeric" value={form.to_day} onChange={digits("to_day")} />
        </div>
        <SelectField label="Topic" value={form.topic} onChange={set("topic")} options={TIP_TOPICS.map((t) => ({ value: t, label: TOPIC_LABELS[t] }))} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-3">
            <Field label="Title (English)" required value={form.title_en} onChange={set("title_en")} />
            <TextAreaField label="Advice (English)" required rows={4} value={form.body_en} onChange={set("body_en")} />
          </div>
          <div className="space-y-3" lang="te">
            <Field label="Title (Telugu)" required value={form.title_te} onChange={set("title_te")} />
            <TextAreaField label="Advice (Telugu)" required rows={4} value={form.body_te} onChange={set("body_te")} />
          </div>
        </div>
        <Field label="Source" optional value={form.source} onChange={set("source")} placeholder="ANGRAU / PJTSAU package of practices" />
        <p className="text-micro text-muted">Days count from the farmer&apos;s sowing date.</p>
        {error && <Alert kind="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="secondary" loading={busy} disabled={!ready} onClick={(e) => save(e, true)}>
            Save &amp; mark reviewed
          </Button>
          <Button type="submit" loading={busy} disabled={!ready}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

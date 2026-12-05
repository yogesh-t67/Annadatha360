"use client";

import clsx from "clsx";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import useSWR from "swr";

import { Alert, Badge, Button, Card, EmptyState, SelectField, Skeleton } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import { BADGE_BY_CODE, BADGES, CATEGORY_LABELS, type Highlight, type MerchOut, type MerchRow } from "@/lib/mart";

const HIGHLIGHTS: { value: "" | Highlight; label: string }[] = [
  { value: "", label: "No highlight" },
  { value: "annadata_choice", label: "Annadata's choice" },
  { value: "festival_offer", label: "Festival offer" },
];

/** One colour per ranking part (design tokens), so a part looks the same in every row's bar and in the legend. */
const PART_COLOUR: Record<string, string> = {
  sales: "var(--color-brand-600)",
  stock: "var(--color-info)",
  offer: "var(--color-accent)",
  complete: "var(--color-brand-100)",
  fresh: "var(--color-muted)",
  crop: "var(--color-brand-700)",
  featured: "var(--color-warning)",
  priority: "var(--color-ink)",
};
const colourOf = (key: string) => PART_COLOUR[key] ?? "var(--color-line)";

function ScoreBar({ row }: { row: MerchRow }) {
  const positive = row.parts.filter((p) => p.value > 0);
  const total = positive.reduce((n, p) => n + p.value, 0) || 1;
  return (
    <div className="flex w-40 items-center gap-2">
      <span className="w-12 text-right text-sm font-semibold tabular-nums">{row.score}</span>
      <div
        className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-canvas"
        role="img"
        aria-label={row.parts.map((p) => `${p.label} ${p.value}`).join(", ")}
        title={row.parts.map((p) => `${p.label}: ${p.value} of ${p.max}`).join("\n")}
      >
        {positive.map((p) => (
          <span key={p.key} className="h-full" style={{ width: `${(p.value / total) * 100}%`, backgroundColor: colourOf(p.key) }} />
        ))}
      </div>
    </div>
  );
}

function Breakdown({ row }: { row: MerchRow }) {
  return (
    <div className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-4">
      {row.parts.map((p) => (
        <div key={p.key} className="flex items-center gap-2 text-sm">
          <span className="size-2.5 shrink-0 rounded-sm border border-line" style={{ backgroundColor: colourOf(p.key) }} aria-hidden />
          <span className="flex-1 text-muted">{p.label}</span>
          <span className={clsx("tabular-nums", p.value < 0 && "font-semibold text-danger")}>
            {p.value > 0 ? "+" : ""}
            {p.value}
          </span>
          <span className="w-12 text-right text-micro text-muted">of {p.max}</span>
        </div>
      ))}
    </div>
  );
}

/** Marks the vendor as Annadata's own store (all its products rank higher), or takes the mark off. */
function AnnadataStore({ row, onSaved }: { row: MerchRow; onSaved: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle(value: boolean) {
    setBusy(true);
    setError("");
    try {
      await api(`/admin/mart/vendors/${row.vendor_id}/annadata`, { method: "PUT", body: { value } });
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="basis-full rounded-md border border-line bg-canvas p-3">
      <label className="flex items-start gap-2 text-sm font-medium">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-brand-600"
          checked={row.vendor_annadata}
          disabled={busy}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span>
          {row.vendor_name} is Annadata&apos;s own store{" "}
          <span className="block text-micro font-normal text-muted">
            Every product from this vendor gets +20 in the ranking, so Annadata&apos;s products show first. It applies to all of this vendor&apos;s products.
          </span>
        </span>
      </label>
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}

function Controls({ row, onSaved }: { row: MerchRow; onSaved: () => Promise<unknown> }) {
  const [featured, setFeatured] = useState(row.featured);
  const [priority, setPriority] = useState(row.priority);
  const [highlight, setHighlight] = useState<"" | Highlight>((row.highlight as Highlight | null) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const dirty = featured !== row.featured || priority !== row.priority || highlight !== (row.highlight ?? "");

  async function save() {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await api<MerchRow>(`/admin/mart/listings/${row.listing_id}/promotion`, {
        method: "PUT",
        body: { featured, priority, highlight: highlight || null },
      });
      await onSaved();
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          className="size-4 accent-brand-600"
          checked={featured}
          onChange={(e) => {
            setFeatured(e.target.checked);
            setSaved(false);
          }}
        />
        Featured <span className="text-micro font-normal text-muted">(+30, shown first on the AgriMart home)</span>
      </label>
      <label className="block min-w-56 text-sm">
        <span className="mb-1 flex justify-between font-medium">
          Priority <span className="tabular-nums text-brand-700">{priority > 0 ? `+${priority}` : priority}</span>
        </span>
        <input
          type="range"
          min={-50}
          max={50}
          step={5}
          value={priority}
          aria-label={`Priority for ${row.name}`}
          className="w-full accent-brand-600"
          onChange={(e) => {
            setPriority(Number(e.target.value));
            setSaved(false);
          }}
        />
        <span className="flex justify-between text-micro text-muted">
          <span>Push down</span>
          <span>Push up</span>
        </span>
      </label>
      <SelectField
        label="Highlight"
        className="w-48"
        value={highlight}
        onChange={(e) => {
          setHighlight(e.target.value as "" | Highlight);
          setSaved(false);
        }}
        options={HIGHLIGHTS}
      />
      <div className="flex items-center gap-3 pb-1">
        <Button onClick={save} loading={busy} disabled={!dirty}>
          Save
        </Button>
        {saved && !dirty && <span className="text-sm font-medium text-success">Saved. Ranking updated.</span>}
      </div>
      {error && (
        <div className="basis-full">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <AnnadataStore row={row} onSaved={onSaved} />
    </div>
  );
}

/** Which AgriMart products come first, and which carry a badge: the ranking rules, every product's score, and the controls. */
export function MerchandisingPanel() {
  const [q, setQ] = useState("");
  const [vendor, setVendor] = useState("");
  const [category, setCategory] = useState("");
  const [onlyVisible, setOnlyVisible] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const { data: vendors } = useSWR<{ vendor_id: string; vendor_name: string }[]>("/admin/catalog/vendors", fetcher, { revalidateOnFocus: false });
  const qs = new URLSearchParams();
  if (vendor) qs.set("vendor", vendor);
  if (category) qs.set("category", category);
  const key = `/admin/mart/merchandising${qs.size ? `?${qs}` : ""}`;
  const { data, error, mutate } = useSWR<MerchOut>(key, fetcher, { keepPreviousData: true });

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.rows ?? []).filter((r) => {
      if (onlyVisible && !r.visible) return false;
      return !needle || [r.name, r.vendor_name, r.category].some((s) => s.toLowerCase().includes(needle));
    });
  }, [data, q, onlyVisible]);

  return (
    <div className="space-y-6">
      <Card className="space-y-3 p-4">
        <div>
          <h2 className="text-base font-semibold">How ranking works</h2>
          <p className="mt-0.5 text-sm text-muted">
            Every product gets a score. Farmers see the highest scores first in AgriMart, and featured products are pinned to the top of the home page.
          </p>
        </div>
        {!data ? (
          <Skeleton className="h-24 rounded-md" />
        ) : (
          <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {data.rules.map((r) => (
              <li key={r.key} className="flex items-start gap-2 text-sm">
                <span className="mt-1.5 size-2.5 shrink-0 rounded-sm border border-line" style={{ backgroundColor: colourOf(r.key) }} aria-hidden />
                <span>
                  <span className="font-medium">{r.label}</span>{" "}
                  <span className="text-muted">
                    (up to {r.max}
                    {r.key === "priority" ? " either way" : ""}): {r.help}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="text-base font-semibold">Badges farmers see</h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {BADGES.map((b) => (
            <li key={b.code} className="flex items-start gap-2 text-sm">
              <Badge tone={b.tone}>{b.label}</Badge>
              <span className="text-muted">
                <strong className="font-medium text-ink">{b.manual ? "You set it. " : "Automatic. "}</strong>
                {b.how}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <div className="flex flex-wrap items-end gap-3">
        <label className="relative block min-w-56 flex-1 sm:max-w-sm">
          <span className="sr-only">Search products</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            className="h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm focus:border-brand-600"
            placeholder="Search product, vendor or category"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <SelectField
          label="Vendor"
          className="w-52"
          value={vendor}
          onChange={(e) => setVendor(e.target.value)}
          placeholder="All vendors"
          options={(vendors ?? []).map((v) => ({ value: v.vendor_id, label: v.vendor_name }))}
        />
        <SelectField
          label="Category"
          className="w-44"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="All categories"
          options={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <label className="flex h-10 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-brand-600" checked={onlyVisible} onChange={(e) => setOnlyVisible(e.target.checked)} />
          Only products farmers can see
        </label>
      </div>

      {error && <Alert kind="error">Couldn&apos;t load the products. Try again.</Alert>}
      {!data ? (
        <Skeleton className="h-64 rounded-md" />
      ) : rows.length === 0 ? (
        <EmptyState icon={Search} title="No products match">
          Change the filters, or wait for vendors to list products.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-md border border-line bg-surface shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[60rem] text-sm">
              <thead className="border-b border-line bg-canvas text-left text-micro uppercase tracking-wide text-muted">
                <tr>
                  <th className="w-8 px-3 py-2" />
                  <th className="px-2 py-2 font-semibold">Product</th>
                  <th className="px-3 py-2 font-semibold">Score</th>
                  <th className="px-3 py-2 text-right font-semibold">Sold (30d)</th>
                  <th className="px-3 py-2 text-right font-semibold">Stock</th>
                  <th className="px-3 py-2 text-right font-semibold">Off</th>
                  <th className="px-3 py-2 font-semibold">Farmers see</th>
                  <th className="px-4 py-2 font-semibold">Badges</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const expanded = open === r.listing_id;
                  return (
                    <Fragment key={r.listing_id}>
                      <tr className={clsx("align-top", expanded && "bg-brand-50")}>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            className="rounded p-0.5 text-muted hover:text-ink"
                            aria-expanded={expanded}
                            aria-label={expanded ? `Close controls for ${r.name}` : `Open controls for ${r.name}`}
                            onClick={() => setOpen(expanded ? null : r.listing_id)}
                          >
                            {expanded ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
                          </button>
                        </td>
                        <td className="px-2 py-3">
                          <span className="font-medium">{r.name}</span>
                          <span className="block text-micro text-muted">
                            {r.vendor_name} · {CATEGORY_LABELS[r.category] ?? r.category}
                          </span>
                          {(r.featured || r.priority !== 0) && (
                            <span className="mt-0.5 block text-micro text-brand-700">
                              {r.featured ? "Featured" : ""}
                              {r.featured && r.priority !== 0 ? " · " : ""}
                              {r.priority !== 0 ? `Priority ${r.priority > 0 ? "+" : ""}${r.priority}` : ""}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <ScoreBar row={r} />
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{r.units_30d.toLocaleString("en-IN")}</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          <span className={r.stock === 0 ? "font-semibold text-danger" : ""}>{r.stock.toLocaleString("en-IN")}</span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{r.discount_percent ? `${r.discount_percent}%` : "–"}</td>
                        <td className="px-3 py-3">
                          {r.visible ? (
                            <Badge tone="success" dot>
                              Visible
                            </Badge>
                          ) : (
                            <span className="inline-flex flex-col gap-0.5">
                              <Badge tone="warning" dot>
                                Hidden
                              </Badge>
                              {r.hidden_reason && <span className="max-w-48 text-micro text-muted">{r.hidden_reason}</span>}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {r.badges.length === 0 && <span className="text-muted">–</span>}
                            {r.badges.map((b) => (
                              <Badge key={b} tone={BADGE_BY_CODE[b]?.tone ?? "neutral"}>
                                {BADGE_BY_CODE[b]?.label ?? b}
                              </Badge>
                            ))}
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="bg-brand-50">
                          <td />
                          <td colSpan={7} className="space-y-4 px-2 pb-4 pt-1">
                            <div>
                              <p className="mb-2 text-micro font-semibold uppercase tracking-wide text-muted">Why it ranks here</p>
                              <Breakdown row={r} />
                            </div>
                            <div className="border-t border-line pt-3">
                              <Controls key={`${r.listing_id}-${r.featured}-${r.priority}-${r.highlight}`} row={r} onSaved={() => mutate()} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

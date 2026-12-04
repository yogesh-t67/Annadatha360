"use client";

import clsx from "clsx";
import { CircleCheckBig, Clock, IndianRupee, PackageCheck, PackageX, Search, ShoppingBag, TriangleAlert, Wallet, XCircle } from "lucide-react";
import { type ReactNode, useId, useMemo, useState } from "react";
import useSWR from "swr";

import { Alert, Badge, EmptyState, Panel, SelectField, Skeleton, StatCard } from "@/components/ui";
import { fetcher } from "@/lib/api";
import { CATEGORY_LABELS, type GroupRow, type MartDashboard as Dashboard, ORDER_STATUS, type StockRow, type TrendPoint, rs, rsShort } from "@/lib/mart";
import type { VendorOptions } from "@/lib/vendor";

export type DashboardScope = "admin" | "vendor";

const DAY_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

const plural = (n: number, word: string) => `${n.toLocaleString("en-IN")} ${word}${n === 1 ? "" : "s"}`;

/** The AgriMart dashboard for a vendor (their own products) or for Admin / Super Admin (everyone, filterable). */
export function MartDashboard({ scope }: { scope: DashboardScope }) {
  const [days, setDays] = useState("30");
  const [vendor, setVendor] = useState("");
  const [district, setDistrict] = useState("");
  const [category, setCategory] = useState("");
  const admin = scope === "admin";

  const { data: options } = useSWR<VendorOptions>("/vendor-options", fetcher, { revalidateOnFocus: false });
  const { data: vendors } = useSWR<{ vendor_id: string; vendor_name: string }[]>(admin ? "/admin/catalog/vendors" : null, fetcher, {
    revalidateOnFocus: false,
  });

  const params = new URLSearchParams({ days });
  if (admin && vendor) params.set("vendor", vendor);
  if (district) params.set("district", district);
  if (category) params.set("category", category);
  const { data, error, isLoading } = useSWR<Dashboard>(`/${scope}/mart/dashboard?${params}`, fetcher, { keepPreviousData: true });

  const categories = (options?.capabilities ?? []).filter((c) => c.group === "products" && !c.code.endsWith("_organic"));

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField label="Period" value={days} onChange={(e) => setDays(e.target.value)} options={DAY_OPTIONS} />
        {admin && (
          <SelectField
            label="Vendor"
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
            placeholder="All vendors"
            options={(vendors ?? []).map((v) => ({ value: v.vendor_id, label: v.vendor_name }))}
          />
        )}
        <SelectField
          label="Delivered to"
          value={district}
          onChange={(e) => setDistrict(e.target.value)}
          placeholder="All districts"
          options={(options?.districts ?? []).map((d) => ({ value: d.code, label: d.name }))}
        />
        <SelectField
          label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="All categories"
          options={categories.map((c) => ({ value: c.code, label: CATEGORY_LABELS[c.code] ?? c.name }))}
        />
      </div>
      {error && <Alert kind="error">Couldn&apos;t load the dashboard. Try again.</Alert>}
      {!data && isLoading ? <DashboardSkeleton /> : data ? <DashboardView data={data} showVendors={admin} /> : null}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-md" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-md" />
    </div>
  );
}

/** Everything the dashboard shows for one period. */
export function DashboardView({ data, showVendors }: { data: Dashboard; showVendors: boolean }) {
  const k = data.kpis;
  const noSales = k.orders === 0;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={IndianRupee} label="Sales" value={rs(k.revenue)} note={`Since ${new Date(data.since).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`} />
        <StatCard icon={ShoppingBag} label="Orders" value={k.orders.toLocaleString("en-IN")} note={`Average ${rs(k.average_order)}`} />
        <StatCard icon={PackageCheck} label="Units sold" value={k.units.toLocaleString("en-IN")} />
        <StatCard icon={CircleCheckBig} label="Delivered" value={k.delivered_orders.toLocaleString("en-IN")} tone="success" />
        <StatCard icon={Clock} label="To pack and send" value={k.awaiting_dispatch.toLocaleString("en-IN")} tone={k.awaiting_dispatch ? "warning" : "neutral"} note="Paid, nothing packed yet" />
        <StatCard icon={Wallet} label="Waiting for payment" value={k.pending_payment.toLocaleString("en-IN")} tone="neutral" />
        <StatCard icon={XCircle} label="Cancelled" value={k.cancelled.toLocaleString("en-IN")} tone={k.cancelled ? "danger" : "neutral"} />
        <StatCard icon={PackageX} label="Out of stock" value={data.stock.out.toLocaleString("en-IN")} tone={data.stock.out ? "danger" : "neutral"} note={`${data.stock.low} running low`} />
      </div>

      <Panel title="Sales over time" action={<span className="text-micro text-muted">Sales per day, paid orders</span>}>
        {noSales ? (
          <p className="py-8 text-center text-sm text-muted">No paid orders in this period yet. Sales appear here as farmers order and pay.</p>
        ) : (
          <TrendChart points={data.trend} />
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Sales by district" action={<span className="text-micro text-muted">Where it was delivered</span>}>
          <BarRows
            empty="No district sales yet."
            rows={data.by_district.map((d) => ({ key: d.district_code, name: d.district_name, orders: d.orders, units: d.units, revenue: d.revenue }))}
          />
        </Panel>
        <Panel title="Top products">
          <BarRows
            empty="No product has sold yet."
            rows={data.top_products.map((p) => ({ key: p.listing_id, name: p.name, sub: p.vendor_name, units: p.units, revenue: p.revenue }))}
          />
        </Panel>
        <Panel title="By category">
          <BarRows empty="No sales yet." rows={data.by_category.map((c: GroupRow) => ({ ...c, name: CATEGORY_LABELS[c.key] ?? c.name }))} />
        </Panel>
        {showVendors ? (
          <Panel title="By vendor">
            <BarRows empty="No sales yet." rows={data.by_vendor} />
          </Panel>
        ) : (
          <Panel title="Orders by status">
            <StatusCounts data={data} />
          </Panel>
        )}
      </div>

      {showVendors && (
        <Panel title="Orders by status">
          <StatusCounts data={data} />
        </Panel>
      )}

      <StockSection data={data} />

      <Panel title="Products" action={<span className="text-micro text-muted">{plural(data.listings.live + data.listings.waiting_approval + data.listings.hidden_by_vendor + data.listings.hidden_other + data.listings.taken_down, "product")}</span>}>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Count label="Live for farmers" value={data.listings.live} tone="success" />
          <Count label="Waiting for approval" value={data.listings.waiting_approval} tone="warning" />
          <Count label="Hidden by the vendor" value={data.listings.hidden_by_vendor} tone="neutral" />
          <Count label="Hidden: licence or account" value={data.listings.hidden_other} tone="danger" />
          <Count label="Taken down" value={data.listings.taken_down} tone="danger" />
        </dl>
      </Panel>
    </div>
  );
}

function Count({ label, value, tone }: { label: string; value: number; tone: "success" | "warning" | "neutral" | "danger" }) {
  return (
    <div className="rounded-sm border border-line px-3 py-2.5">
      <dt className="text-micro text-muted">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-2 font-display text-h1 font-bold tabular-nums">
        {value.toLocaleString("en-IN")}
        {value > 0 && tone !== "neutral" && (
          <span aria-hidden className={clsx("size-2 rounded-full", tone === "success" ? "bg-success" : tone === "warning" ? "bg-warning" : "bg-danger")} />
        )}
      </dd>
    </div>
  );
}

function StatusCounts({ data }: { data: Dashboard }) {
  if (data.by_status.length === 0) return <p className="py-4 text-sm text-muted">No orders in this period.</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {data.by_status.map((s) => (
        <li key={s.status} className="flex items-center gap-2 rounded-sm border border-line px-3 py-2">
          <Badge tone={ORDER_STATUS[s.status]?.tone ?? "neutral"}>{ORDER_STATUS[s.status]?.label ?? s.status}</Badge>
          <span className="font-display text-h2 font-bold tabular-nums">{s.count}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Charts ---------- */

/** A "nice" top for the axis: 1, 2, 2.5, 5 times a power of ten. */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const f = v / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
}

/** One bar per day, drawn to scale from zero, with a labelled axis. Each bar says its day, sales and orders. */
function TrendChart({ points }: { points: TrendPoint[] }) {
  const id = useId();
  const W = 720;
  const H = 240;
  const m = { top: 12, right: 8, bottom: 28, left: 52 };
  const innerW = W - m.left - m.right;
  const innerH = H - m.top - m.bottom;
  const top = niceMax(Math.max(...points.map((p) => p.revenue), 0));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const slot = innerW / points.length;
  const barW = Math.max(2, Math.min(28, slot * 0.72));
  const labelEvery = Math.ceil(points.length / 8);
  const total = points.reduce((s, p) => s + p.revenue, 0);
  const best = points.reduce((a, p) => (p.revenue > a.revenue ? p : a), points[0]);
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${id}-t`} className="h-auto w-full">
        <title id={`${id}-t`}>{`Sales per day: ${rs(total)} in total, best day ${day(best.date)} with ${rs(best.revenue)}`}</title>
        {ticks.map((t) => {
          const y = m.top + innerH - (t / top) * innerH;
          return (
            <g key={t}>
              <line x1={m.left} x2={W - m.right} y1={y} y2={y} className="stroke-line" strokeWidth={1} />
              <text x={m.left - 8} y={y + 4} textAnchor="end" className="fill-muted" fontSize={11}>
                {rsShort(t)}
              </text>
            </g>
          );
        })}
        {points.map((p, i) => {
          const h = (p.revenue / top) * innerH;
          const x = m.left + i * slot + (slot - barW) / 2;
          return (
            <g key={p.date}>
              <rect x={x} y={m.top + innerH - h} width={barW} height={Math.max(h, p.revenue > 0 ? 1 : 0)} rx={2} className="fill-brand-600">
                <title>{`${day(p.date)}: ${rs(p.revenue)}, ${plural(p.orders, "order")}, ${plural(p.units, "unit")}`}</title>
              </rect>
              {i % labelEvery === 0 && (
                <text x={x + barW / 2} y={H - 8} textAnchor="middle" className="fill-muted" fontSize={11}>
                  {day(p.date)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 text-micro text-muted">
        Best day: {day(best.date)}, {rs(best.revenue)} from {plural(best.orders, "order")}. Hover or tap a bar for its day.
      </figcaption>
    </figure>
  );
}

type BarRow = { key: string; name: string; sub?: string; orders?: number; units: number; revenue: number };

/** A ranked list: name, a bar scaled to the biggest revenue, then units and rupees. */
function BarRows({ rows, empty }: { rows: BarRow[]; empty: string }) {
  if (rows.length === 0) return <p className="py-4 text-sm text-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.revenue), 1);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium">
              {r.name}
              {r.sub && <span className="ml-2 text-micro font-normal text-muted">{r.sub}</span>}
            </span>
            <span className="shrink-0 tabular-nums font-semibold">{rs(r.revenue)}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray100" aria-hidden>
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(2, (r.revenue / max) * 100)}%` }} />
          </div>
          <p className="mt-0.5 text-micro text-muted">
            {plural(r.units, "unit")}
            {r.orders !== undefined && ` · ${plural(r.orders, "order")}`}
          </p>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Stock ---------- */

type SortKey = "sold" | "stock" | "revenue" | "name";

function StockSection({ data }: { data: Dashboard }) {
  const s = data.stock;
  return (
    <section className="space-y-4" aria-labelledby="stock-h">
      <h2 id="stock-h" className="font-display text-h2 font-bold">
        Stock
      </h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard icon={PackageCheck} label="Units in stock" value={s.units_in_stock.toLocaleString("en-IN")} />
        <StatCard icon={ShoppingBag} label="Products" value={s.products.toLocaleString("en-IN")} />
        <StatCard icon={ShoppingBag} label="Pack sizes" value={s.pack_sizes.toLocaleString("en-IN")} tone="neutral" />
        <StatCard icon={TriangleAlert} label="Running low" value={s.low.toLocaleString("en-IN")} tone={s.low ? "warning" : "neutral"} note="10 or fewer left" />
        <StatCard icon={PackageX} label="Out of stock" value={s.out.toLocaleString("en-IN")} tone={s.out ? "danger" : "neutral"} />
      </div>
      {(s.low_items.length > 0 || s.out_items.length > 0) && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Running low" flush>
            <AlertList rows={s.low_items} tone="warning" empty="Nothing is running low." />
          </Panel>
          <Panel title="Out of stock" flush>
            <AlertList rows={s.out_items} tone="danger" empty="Nothing is out of stock." />
          </Panel>
        </div>
      )}
      <StockTable rows={data.stock_table} days={data.days} />
    </section>
  );
}

function AlertList({ rows, tone, empty }: { rows: StockRow[]; tone: "warning" | "danger"; empty: string }) {
  if (rows.length === 0) return <p className="px-5 py-4 text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.variant_id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
          <span className="min-w-0">
            <span className="block truncate font-medium">{r.name}</span>
            <span className="block truncate text-micro text-muted">
              {r.pack} · {r.vendor_name}
            </span>
          </span>
          <Badge tone={tone}>{r.stock === 0 ? "Out" : `${r.stock} left`}</Badge>
        </li>
      ))}
    </ul>
  );
}

/** Every pack size: what is left, what sold in the period, and the rupees. Searchable and sortable. */
function StockTable({ rows, days }: { rows: StockRow[]; days: number }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("sold");
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? rows.filter((r) => [r.name, r.pack, r.vendor_name].some((x) => x.toLowerCase().includes(needle))) : rows;
    return [...list].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : sort === "stock" ? a.stock - b.stock : b[sort] - a[sort]));
  }, [rows, q, sort]);

  return (
    <Panel
      title="Stock, sold and left"
      flush
      action={
        <div className="flex items-center gap-2">
          <label className="relative block">
            <span className="sr-only">Search products</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              className="h-9 w-44 rounded-md border border-line bg-surface pl-8 pr-2 text-sm focus:border-brand-600"
              placeholder="Search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <select
            aria-label="Sort by"
            className="h-9 rounded-md border border-line bg-surface px-2 text-sm"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
          >
            <option value="sold">Most sold</option>
            <option value="stock">Least left</option>
            <option value="revenue">Most sales</option>
            <option value="name">Name</option>
          </select>
        </div>
      }
    >
      {shown.length === 0 ? (
        <div className="px-5 pb-5">
          <EmptyState icon={ShoppingBag} title="No products to show">
            Products appear here once they are listed. Sold counts cover the last {days} days.
          </EmptyState>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="border-y border-line bg-canvas text-left text-micro uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-2 font-semibold">Product</th>
                <th className="px-3 py-2 font-semibold">Vendor</th>
                <th className="px-3 py-2 text-right font-semibold">Left</th>
                <th className="px-3 py-2 text-right font-semibold">Sold ({days}d)</th>
                <th className="px-5 py-2 text-right font-semibold">Sales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => (
                <tr key={r.variant_id}>
                  <td className="px-5 py-2.5">
                    <span className="block font-medium">{r.name}</span>
                    <span className="block text-micro text-muted">{r.pack}</span>
                  </td>
                  <td className="px-3 py-2.5 text-muted">{r.vendor_name}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    <span className={clsx("font-semibold", r.stock === 0 ? "text-danger" : r.stock <= 10 ? "text-warning" : "")}>{r.stock.toLocaleString("en-IN")}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.sold.toLocaleString("en-IN")}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{rs(r.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** Used by the home pages: a few headline numbers from the last 30 days. */
export function useMartSummary(scope: DashboardScope, enabled = true) {
  return useSWR<Dashboard>(enabled ? `/${scope}/mart/dashboard?days=30` : null, fetcher, { revalidateOnFocus: false });
}

export function SummaryNote({ children }: { children: ReactNode }) {
  return <p className="text-micro text-muted">{children}</p>;
}

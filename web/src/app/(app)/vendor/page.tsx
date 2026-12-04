"use client";

import clsx from "clsx";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CircleCheckBig,
  ImageOff,
  IndianRupee,
  Info,
  MapPin,
  Megaphone,
  Package,
  PackagePlus,
  PackageX,
  ShoppingBag,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { can, useMe } from "@/components/app-shell";
import { useMartSummary } from "@/components/mart-dashboard";
import { Alert, Badge, ButtonLink, Panel, Skeleton, StatCard } from "@/components/ui";
import { rs } from "@/lib/mart";
import { LOW_STOCK, listingState, outOfStock, type Listing } from "@/lib/catalog";
import { fmtDate, type Promotion } from "@/lib/promotions";
import { currentLicences, useVendorSignals, type AttentionItem } from "@/lib/vendor-signals";
import { mediaUrl, STATUS_LABELS, stepOf, type Vendor } from "@/lib/vendor";

const APPLICATION_STEPS = [
  { key: "business", label: "Business details", hint: "Name, GSTIN, PAN, address" },
  { key: "offerings", label: "What you offer", hint: "Products you sell" },
  { key: "areas", label: "Districts", hint: "Where farmers find you" },
  { key: "bank", label: "Bank account", hint: "Where you get paid" },
  { key: "licences", label: "Licences", hint: "Needed for some products" },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/* ---------- Before approval: the steps to get there ---------- */

function SetupCard({ vendor }: { vendor: Vendor }) {
  const open = new Set(vendor.missing.map((m) => stepOf(m.code)));
  const done = APPLICATION_STEPS.filter((s) => !open.has(s.key)).length;
  const ready = vendor.editable && vendor.missing.length === 0;
  const heading =
    vendor.status === "rejected"
      ? "Annadata asked for some changes"
      : vendor.status === "suspended"
        ? "Your account is suspended"
        : vendor.editable
          ? ready
            ? "Ready to submit"
            : "Finish setting up your business"
          : "Your application is being reviewed";
  const text =
    vendor.status === "suspended"
      ? "Farmers can't see your products right now. Contact Annadata to find out why."
      : !vendor.editable
        ? "Annadata is checking your documents. We'll email you as soon as it's decided."
        : ready
          ? "Everything is filled in. Submit your application so Annadata can approve it and you can start adding products."
          : `Complete the remaining steps, then submit. Once Annadata approves you, farmers in your districts can find you.`;

  return (
    <section className="mb-8 overflow-hidden rounded-md border border-line bg-surface shadow-sm">
      <div className="grid gap-0 lg:grid-cols-[1fr_22rem]">
        <div className="relative flex flex-col justify-between gap-6 overflow-hidden bg-brand-800 p-6 text-white md:p-8">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-white/6" />
          <div aria-hidden className="pointer-events-none absolute -bottom-24 right-24 size-48 rounded-full bg-accent/20" />
          <div className="relative">
            <p className="text-sm font-medium text-brand-100">
              {vendor.editable ? `${done} of ${APPLICATION_STEPS.length} steps done` : STATUS_LABELS[vendor.status]?.label}
            </p>
            <h2 className="mt-1 font-display text-display font-bold leading-tight">{heading}</h2>
            <p className="mt-2 max-w-xl text-caption text-white/80">{text}</p>
          </div>
          {vendor.editable && (
            <div className="relative">
              <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-white/15" aria-hidden>
                <div className="h-2 rounded-full bg-accent transition-all" style={{ width: `${(done / APPLICATION_STEPS.length) * 100}%` }} />
              </div>
            </div>
          )}
          <div className="relative">
            <Link
              href={ready ? "/vendor/application?step=submit" : "/vendor/application"}
              className="inline-flex h-11 items-center gap-2 rounded-sm bg-white px-5 text-sm font-semibold text-brand-800 shadow-sm transition hover:bg-brand-50"
            >
              {vendor.editable ? (ready ? "Submit application" : "Continue application") : "View application"}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
        <ol className="divide-y divide-line">
          {APPLICATION_STEPS.map((s) => {
            const isDone = !open.has(s.key);
            return (
              <li key={s.key}>
                <Link
                  href={vendor.editable ? `/vendor/application?step=${s.key}` : "/vendor/application"}
                  className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-canvas"
                >
                  <span
                    className={clsx(
                      "flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                      isDone ? "border-brand-600 bg-brand-600 text-white" : "border-line text-transparent",
                    )}
                  >
                    <Check className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={clsx("block text-sm font-semibold", isDone && "text-muted")}>{s.label}</span>
                    <span className="block text-micro text-muted">{s.hint}</span>
                  </span>
                  <span className="sr-only">{isDone ? "done" : "to do"}</span>
                  {!isDone && vendor.editable && <ArrowRight className="size-4 text-muted" aria-hidden />}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/* ---------- After approval ---------- */

const SEVERITY: Record<AttentionItem["severity"], { bar: string; icon: LucideIcon; iconCls: string }> = {
  danger: { bar: "bg-danger", icon: TriangleAlert, iconCls: "bg-danger-bg text-danger" },
  warning: { bar: "bg-accent", icon: TriangleAlert, iconCls: "bg-warning-bg text-warning" },
  info: { bar: "bg-info", icon: Info, iconCls: "bg-info-bg text-info" },
};

function Attention({ items, total }: { items: AttentionItem[]; total: number }) {
  if (items.length === 0) {
    return (
      <section className="mb-6 flex items-center gap-4 rounded-md border border-tint-leaf-border bg-tint-leaf-bg px-5 py-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-brand-700 shadow-sm">
          <CircleCheckBig className="size-5" aria-hidden />
        </span>
        <div>
          <p className="font-semibold text-brand-800">All good. Nothing needs your attention.</p>
          <p className="text-sm text-muted">
            {total > 0 ? `Farmers can see your ${plural(total, "live product")}.` : "Add your first product so farmers can find you."}
          </p>
        </div>
      </section>
    );
  }
  return (
    <section aria-labelledby="attention" className="mb-6 overflow-hidden rounded-md border border-line bg-surface shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-line bg-warning-bg/60 px-5 py-3">
        <h2 id="attention" className="flex items-center gap-2 text-caption font-bold text-warning">
          <TriangleAlert className="size-4" aria-hidden />
          {items.length === 1 ? "1 thing needs your attention" : `${items.length} things need your attention`}
        </h2>
        <span className="hidden text-micro text-muted sm:block">Most urgent first</span>
      </div>
      <ul className="divide-y divide-line">
        {items.slice(0, 6).map((item) => {
          const s = SEVERITY[item.severity];
          return (
            <li key={item.key} className="relative flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 pl-6 pr-5">
              <span className={clsx("absolute inset-y-0 left-0 w-1", s.bar)} aria-hidden />
              <span className={clsx("hidden size-9 shrink-0 items-center justify-center rounded-full sm:flex", s.iconCls)}>
                <s.icon className="size-[18px]" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-caption font-semibold">{item.title}</p>
                {item.detail && <p className="text-sm text-muted">{item.detail}</p>}
              </div>
              <ButtonLink href={item.href} size="sm" variant={item.severity === "danger" ? "primary" : "secondary"}>
                {item.action}
              </ButtonLink>
            </li>
          );
        })}
      </ul>
      {items.length > 6 && <p className="border-t border-line px-5 py-2.5 text-sm text-muted">And {items.length - 6} more on the Products and Licences pages.</p>}
    </section>
  );
}

function Thumb({ url, className }: { url?: string | null; className?: string }) {
  return (
    <div className={clsx("shrink-0 overflow-hidden rounded-sm border border-line bg-canvas", className ?? "size-11")}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- vendor photos served by our API
        <img src={mediaUrl(url)} alt="" className="size-full object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center text-gray400">
          <ImageOff className="size-4" aria-hidden />
        </div>
      )}
    </div>
  );
}

function daysLeft(p: Promotion) {
  if (!p.ends_at) return null;
  return Math.max(0, Math.ceil((new Date(p.ends_at).getTime() - Date.now()) / 86_400_000));
}

function AdsPanel({ promotions }: { promotions: Promotion[] }) {
  const running = promotions
    .filter((p) => p.status === "live" || p.status === "scheduled")
    .sort((a, b) => (a.status === b.status ? (a.ends_at ?? "").localeCompare(b.ends_at ?? "") : a.status === "live" ? -1 : 1));
  return (
    <Panel
      title="Your ads"
      flush
      action={
        <Link href="/vendor/promote" className="text-sm font-semibold text-brand-700 hover:underline">
          All promotions
        </Link>
      }
    >
      {running.length === 0 ? (
        <div className="flex flex-wrap items-center gap-4 px-5 pb-4 pt-2">
          <span className="flex size-11 items-center justify-center rounded-full bg-brand-50">
            <Megaphone className="size-5 text-brand-700" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 basis-56 text-sm text-muted">
            No ads running. Put a product at the top of the farmer app in the districts you choose, from one day at a time.
          </p>
          <ButtonLink href="/vendor/promote/new" size="sm">
            Promote a product
          </ButtonLink>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {running.map((p) => {
            const left = daysLeft(p);
            const pct = p.status === "live" && left !== null ? Math.min(100, Math.max(4, ((p.days - left) / p.days) * 100)) : 0;
            return (
              <li key={p.id}>
                <Link href={`/vendor/promote/${p.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-canvas">
                  <Thumb url={p.image_url} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-caption font-semibold">{p.product_name}</p>
                      {p.status === "live" ? (
                        <Badge tone={p.showing_reason ? "warning" : "success"} dot>
                          {p.showing_reason ? "Not showing" : "Live"}
                        </Badge>
                      ) : (
                        <Badge tone="info" dot>
                          Starts {fmtDate(p.starts_at)}
                        </Badge>
                      )}
                    </div>
                    <p className="truncate text-micro text-muted">
                      {p.placement_name} · {p.district_names.join(", ")}
                    </p>
                    {p.status === "live" && (
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray100" aria-hidden>
                        <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                  <p className="shrink-0 text-right text-micro text-muted tabular-nums">
                    {p.status === "live" && left !== null ? (
                      <>
                        <span className="block font-display text-h2 font-bold leading-none text-ink">{left}</span>
                        {left === 1 ? "day left" : "days left"}
                      </>
                    ) : (
                      plural(p.days, "day")
                    )}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function StockPanel({ listings }: { listings: Listing[] }) {
  const rows = listings
    .filter((l) => l.kind === "product" && listingState(l) !== "fix")
    .flatMap((l) => l.variants.filter((v) => v.stock_qty !== null && v.stock_qty <= LOW_STOCK).map((v) => ({ l, v })))
    .sort((a, b) => (a.v.stock_qty ?? 0) - (b.v.stock_qty ?? 0));
  return (
    <Panel
      title="Running low"
      flush
      action={<span className="text-micro text-muted">{LOW_STOCK} or fewer left</span>}
    >
      {rows.length === 0 ? (
        <p className="px-5 pb-4 pt-1 text-sm text-muted">Every pack size has more than {LOW_STOCK} in stock.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.slice(0, 6).map(({ l, v }) => (
            <li key={v.id} className="flex items-center gap-3 px-5 py-2.5">
              <Thumb url={l.images[0]?.url} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-caption font-semibold">{l.name.en}</p>
                <p className="text-micro text-muted">{v.label}</p>
              </div>
              <Badge tone={v.stock_qty === 0 ? "danger" : "warning"}>{v.stock_qty === 0 ? "Out of stock" : `${v.stock_qty} left`}</Badge>
              <Link href={`/vendor/listings?tab=stock&edit=${l.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                Update
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 6 && (
        <Link href="/vendor/listings?tab=stock" className="block border-t border-line px-5 py-2.5 text-sm font-semibold text-brand-700 hover:bg-canvas">
          See all {rows.length} pack sizes running low
        </Link>
      )}
    </Panel>
  );
}

function LicenceBar({ daysLeft }: { daysLeft: number }) {
  const pct = daysLeft <= 0 ? 100 : Math.max(4, Math.min(100, (daysLeft / 365) * 100));
  const tone = daysLeft <= 0 ? "bg-danger" : daysLeft <= 30 ? "bg-accent" : "bg-brand-600";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray100" aria-hidden>
      <div className={clsx("h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
    </div>
  );
}

function LicencesPanel({ vendor }: { vendor: Vendor }) {
  const licences = currentLicences(vendor.licences);
  const renewing = new Set(vendor.licences.filter((l) => l.status === "pending_review").map((l) => l.licence_type));
  return (
    <Panel
      title="Licences"
      action={
        <Link href="/vendor/licences" className="text-sm font-semibold text-brand-700 hover:underline">
          Manage
        </Link>
      }
    >
      {licences.length === 0 ? (
        <p className="text-sm text-muted">No licences on file. Some products, like seeds, fertilisers and pesticides, need one.</p>
      ) : (
        <ul className="space-y-4">
          {licences.slice(0, 5).map((l) => (
            <li key={l.id}>
              <div className="mb-1.5 flex items-start justify-between gap-2 text-sm">
                <span className="font-semibold">{l.licence_name.split(" (")[0]}</span>
                <span
                  className={clsx(
                    "shrink-0 text-micro tabular-nums",
                    renewing.has(l.licence_type) ? "text-info" : l.days_left <= 0 ? "font-semibold text-danger" : l.days_left <= 30 ? "font-semibold text-warning" : "text-muted",
                  )}
                >
                  {renewing.has(l.licence_type)
                    ? "Renewal being checked"
                    : l.days_left <= 0
                      ? "Expired"
                      : l.days_left <= 30
                        ? `${l.days_left} days left`
                        : `Until ${new Date(l.valid_until).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}`}
                </span>
              </div>
              <LicenceBar daysLeft={l.days_left} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ReachPanel({ vendor, listings }: { vendor: Vendor; listings: Listing[] }) {
  const live = listings.filter((l) => listingState(l) === "live");
  const areas = [...vendor.service_areas].sort((a, b) => (a.code === vendor.district_code ? -1 : b.code === vendor.district_code ? 1 : 0));
  return (
    <Panel
      title="Where farmers find you"
      flush
      action={
        <Link href="/vendor/application" className="text-sm font-semibold text-brand-700 hover:underline">
          Edit
        </Link>
      }
    >
      {areas.length === 0 ? (
        <p className="px-5 pb-4 pt-1 text-sm text-muted">No districts yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {areas.map((a) => {
            const n = live.filter((l) => l.district_codes.includes(a.code)).length;
            return (
              <li key={a.code} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <MapPin className="size-4 shrink-0 text-brand-600" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {a.name}
                  {a.code === vendor.district_code && <span className="ml-2 text-micro font-normal text-muted">Main district</span>}
                </span>
                <span className={clsx("tabular-nums", n === 0 ? "text-muted" : "font-semibold")}>{plural(n, "product")}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function LoadingOverview() {
  return (
    <div aria-busy="true" aria-label="Loading your business">
      <Skeleton className="mb-2 h-4 w-48" />
      <Skeleton className="mb-8 h-9 w-72" />
      <Skeleton className="mb-6 h-28 w-full rounded-md" />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-md" />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Skeleton className="h-72 rounded-md xl:col-span-2" />
        <Skeleton className="h-72 rounded-md" />
      </div>
    </div>
  );
}

export default function VendorHome() {
  const me = useMe();
  const { vendor, error, approved, listings, promotions, ready, items } = useVendorSignals(me);
  const canList = can(me, "vendor.catalog.edit");
  const canPromote = can(me, "vendor.promote");
  const { data: sales } = useMartSummary("vendor", canList);

  if (error) return <Alert kind="error">{error.message ?? "Couldn't load your business."}</Alert>;
  if (!vendor || !ready) return <LoadingOverview />;

  const status = STATUS_LABELS[vendor.status] ?? { label: vendor.status, tone: "neutral" as const };
  const all = listings ?? [];
  const live = all.filter((l) => listingState(l) === "live");
  const notLive = all.length - live.length;
  const empty = live.filter((l) => outOfStock(l).length > 0).length;
  const low = live.filter((l) => l.kind === "product" && l.variants.some((v) => v.stock_qty !== null && v.stock_qty > 0 && v.stock_qty <= LOW_STOCK)).length;
  const ads = promotions ?? [];
  const liveAds = ads.filter((p) => p.status === "live").length;
  const soonAds = ads.filter((p) => p.status === "scheduled").length;
  const monthSpend = ads
    .filter((p) => p.payment && new Date(p.payment.paid_at).getMonth() === new Date().getMonth() && new Date(p.payment.paid_at).getFullYear() === new Date().getFullYear())
    .reduce((s, p) => s + (p.payment?.amount_paise ?? 0), 0);
  const licences = currentLicences(vendor.licences);
  const nextExpiry = licences.find((l) => l.days_left > 0);
  const lapsed = licences.filter((l) => l.days_left <= 0).length;

  const header: ReactNode = (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm text-muted">
          {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </p>
        <h1 className="font-display text-h1 font-bold tracking-tight">
          {greeting()}, {me.full_name.split(" ")[0]}
        </h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span className="font-semibold text-ink">{vendor.trade_name}</span>
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
          {vendor.service_areas.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" aria-hidden />
              {vendor.service_areas.length <= 3 ? vendor.service_areas.map((a) => a.name).join(", ") : plural(vendor.service_areas.length, "district")}
            </span>
          )}
        </div>
      </div>
      {approved && (
        <div className="flex flex-wrap gap-2">
          {canPromote && (
            <ButtonLink href="/vendor/promote/new" variant="secondary">
              <Megaphone className="size-4" aria-hidden /> Promote a product
            </ButtonLink>
          )}
          {canList && (
            <ButtonLink href="/vendor/listings/new">
              <PackagePlus className="size-4" aria-hidden /> Add product
            </ButtonLink>
          )}
        </div>
      )}
    </div>
  );

  if (!approved) {
    return (
      <>
        {header}
        <SetupCard vendor={vendor} />
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="What happens after approval">
            <ul className="space-y-3 text-sm">
              {[
                ["List your products and services", "Farmers in your districts see them in the Annadata app."],
                ["Keep stock up to date", "We warn you here when a pack size runs low or out."],
                canPromote
                  ? ["Promote what you want to sell", "Put a product at the top of the farmer app, from one day at a time."]
                  : ["Advertise to farmers", "Ask Annadata to put your product at the top of the farmer app."],
              ].map(([t, d]) => (
                <li key={t} className="flex gap-3">
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                    <Check className="size-3.5" aria-hidden />
                  </span>
                  <span>
                    <span className="block font-semibold">{t}</span>
                    <span className="text-muted">{d}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <LicencesPanel vendor={vendor} />
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      <Attention items={items} total={live.length} />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          icon={Package}
          label="Live products"
          value={live.length}
          note={all.length === 0 ? "None yet" : notLive ? `of ${all.length} · ${notLive} not visible` : "All visible to farmers"}
          href="/vendor/listings"
        />
        <StatCard
          icon={PackageX}
          tone={empty ? "danger" : low ? "warning" : "brand"}
          label="Stock alerts"
          value={empty + low}
          note={empty || low ? `${empty} out of stock · ${low} running low` : "Stock looks healthy"}
          href="/vendor/listings?tab=stock"
        />
        {canPromote && (
          <StatCard
            icon={Megaphone}
            tone="info"
            label="Ads running"
            value={liveAds}
            note={soonAds ? `${soonAds} starting soon` : monthSpend ? `₹${(monthSpend / 100).toLocaleString("en-IN")} spent this month` : "Reach more farmers"}
            href="/vendor/promote"
          />
        )}
        <StatCard
          icon={BadgeCheck}
          tone={lapsed ? "danger" : nextExpiry && nextExpiry.days_left <= 30 ? "warning" : "brand"}
          label="Licences"
          value={licences.length}
          note={
            lapsed
              ? `${lapsed} expired`
              : nextExpiry
                ? nextExpiry.days_left <= 60
                  ? `Next renewal due in ${plural(nextExpiry.days_left, "day")}`
                  : `All valid · next renewal ${new Date(nextExpiry.valid_until).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}`
                : "None on file"
          }
          href="/vendor/licences"
        />
      </div>

      {canList && (
        <Panel
          title="AgriMart, last 30 days"
          action={
            <span className="flex gap-4 text-sm font-medium">
              <Link href="/vendor/orders" className="text-brand-700 hover:underline">
                Orders
              </Link>
              <Link href="/vendor/sales" className="text-brand-700 hover:underline">
                Sales and stock
              </Link>
            </span>
          }
          className="mb-6"
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard icon={IndianRupee} label="Sales" value={sales ? rs(sales.kpis.revenue) : <Skeleton className="h-8 w-20" />} note={sales ? `${sales.kpis.units.toLocaleString("en-IN")} units sold` : undefined} href="/vendor/sales" />
            <StatCard icon={ShoppingBag} label="Orders" value={sales ? sales.kpis.orders.toLocaleString("en-IN") : <Skeleton className="h-8 w-10" />} note={sales ? `${sales.kpis.delivered_orders} delivered` : undefined} href="/vendor/orders" />
            <StatCard
              icon={PackagePlus}
              tone={sales?.kpis.awaiting_dispatch ? "warning" : "neutral"}
              label="To pack and send"
              value={sales ? sales.kpis.awaiting_dispatch.toLocaleString("en-IN") : <Skeleton className="h-8 w-10" />}
              note="Paid, not packed yet"
              href="/vendor/orders"
            />
            <StatCard
              icon={PackageX}
              tone={sales && sales.stock.low + sales.stock.out > 0 ? "danger" : "neutral"}
              label="Stock left"
              value={sales ? sales.stock.units_in_stock.toLocaleString("en-IN") : <Skeleton className="h-8 w-14" />}
              note={sales ? `${sales.stock.out} out · ${sales.stock.low} running low` : undefined}
              href="/vendor/sales"
            />
          </div>
        </Panel>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {canPromote && <AdsPanel promotions={ads} />}
          {canList && <StockPanel listings={all} />}
        </div>
        <div className="space-y-6">
          <LicencesPanel vendor={vendor} />
          <ReachPanel vendor={vendor} listings={all} />
        </div>
      </div>
    </>
  );
}

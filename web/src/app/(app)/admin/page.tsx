"use client";

import clsx from "clsx";
import {
  ArrowRight,
  IndianRupee,
  CircleCheckBig,
  ClipboardCheck,
  FileClock,
  History,
  Megaphone,
  Package,
  PackagePlus,
  RefreshCw,
  ShoppingBag,
  Store,
  TimerOff,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import useSWR from "swr";

import { can, useMe } from "@/components/app-shell";
import { useMartSummary } from "@/components/mart-dashboard";
import { Badge, ButtonLink, Panel, Skeleton, StatCard } from "@/components/ui";
import { fetcher, type Schemas } from "@/lib/api";
import { ACTION_LABELS, ROUTINE_ACTIONS } from "@/lib/audit";
import { type AdminPromotion, inr, type PromotionSummary } from "@/lib/promotions";
import { rs } from "@/lib/mart";
import { type VendorOptions } from "@/lib/vendor";

type VendorRow = Schemas["VendorSummary"];
type OfferingRow = Schemas["OfferingRequestRow"];
type LicenceRow = Schemas["LicenceRow"];
type ListingRow = Schemas["AdminListingOut"];
type AuditRow = Schemas["AuditEntry"];

/** One decision waiting for the admin, whatever page it lives on. */
type Decision = {
  key: string;
  icon: LucideIcon;
  kind: string;
  title: string;
  detail: string;
  /** When the vendor asked; null when the backend doesn't say (licence renewals). */
  since: string | null;
  href: string;
};

const QUEUE_SHOWN = 8;
const WATCH_SHOWN = 5;
const ACTIVITY_SHOWN = 6;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function ago(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 6e4);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** How long a request has waited: green today, amber from a day, red from three. */
function waitTone(days: number) {
  return days >= 3 ? "danger" : days >= 1 ? "warning" : "brand";
}

/**
 * The admin's home: what is waiting for a decision (oldest first, across vendors, offerings, renewals and
 * listings), the few numbers that say how the platform is doing, licences about to stop sellers, and what the
 * team did recently. Every block is shown only to staff allowed to see it.
 */
export default function AdminHome() {
  const me = useMe();
  const vendors = can(me, "vendors.view");
  const listings = can(me, "catalog.review");
  const promotions = can(me, "promotions.view");
  const audit = can(me, "audit.view");

  const { data: counts } = useSWR<Record<string, number>>(vendors ? "/admin/vendors/counts" : null, fetcher);
  const { data: applications } = useSWR<VendorRow[]>(vendors ? "/admin/vendors?limit=50" : null, fetcher);
  const { data: offerings } = useSWR<OfferingRow[]>(vendors ? "/admin/offering-requests" : null, fetcher);
  const { data: renewals } = useSWR<LicenceRow[]>(vendors ? "/admin/licences?show=pending" : null, fetcher);
  const { data: expiring } = useSWR<LicenceRow[]>(vendors ? "/admin/licences?show=expiring" : null, fetcher);
  const { data: expired } = useSWR<LicenceRow[]>(vendors ? "/admin/licences?show=expired" : null, fetcher);
  const { data: pendingListings } = useSWR<ListingRow[]>(listings ? "/admin/catalog/listings?pending=true&limit=50" : null, fetcher);
  const { data: promo } = useSWR<PromotionSummary>(promotions ? "/admin/promotions/summary" : null, fetcher);
  const approver = can(me, "promotions.approve");
  const { data: adsToApprove } = useSWR<AdminPromotion[]>(approver ? "/admin/promotions?state=in_review&limit=50" : null, fetcher);
  const { data: activity } = useSWR<AuditRow[]>(audit ? "/audit?action=erp.&limit=50" : null, fetcher);
  const { data: mart } = useMartSummary("admin", listings);
  const { data: options } = useSWR<VendorOptions>(vendors ? "/vendor-options" : null, fetcher, { revalidateOnFocus: false });
  const capName = (code: string) => options?.capabilities.find((c) => c.code === code)?.name ?? code;

  const sources = [vendors && applications, vendors && offerings, vendors && renewals, listings && pendingListings, approver && adsToApprove];
  const queueLoading = sources.some((s) => s === undefined);
  const decisions: Decision[] = [
    ...(applications ?? []).map((v) => ({
      key: `vendor-${v.id}`,
      icon: Store,
      kind: v.status === "under_review" ? "Application · in review" : "New seller application",
      title: v.trade_name,
      detail: [v.district, v.capabilities.map(capName).join(", ")].filter(Boolean).join(" · "),
      since: v.submitted_at ?? null,
      href: `/admin/vendors/${v.id}`,
    })),
    ...(offerings ?? []).map((o) => ({
      key: `offering-${o.vendor_id}-${o.code}`,
      icon: PackagePlus,
      kind: "Wants to sell more",
      title: o.vendor_name,
      detail: o.licences.length ? `${o.name} · ${plural(o.licences.length, "licence")} to check` : o.name,
      since: o.requested_at ?? null,
      href: `/admin/vendors/${o.vendor_id}`,
    })),
    ...(renewals ?? []).map((l) => ({
      key: `renewal-${l.id}`,
      icon: RefreshCw,
      kind: "Licence renewal",
      title: l.vendor_name,
      detail: `${l.licence_name} · no. ${l.number}`,
      since: null,
      href: "/admin/licences",
    })),
    ...(pendingListings ?? []).map((l) => ({
      key: `listing-${l.id}`,
      icon: Package,
      kind: "Product to approve",
      title: l.name.en ?? Object.values(l.name)[0] ?? "Product",
      detail: `${l.vendor_name} · ${l.category_name}`,
      since: l.created_at,
      href: "/admin/listings?show=pending",
    })),
    // Ads someone else made: the maker can't approve their own
    ...(adsToApprove ?? [])
      .filter((p) => !(promo?.two_person_approval !== false && p.created_by_user_id === me.id))
      .map((p) => ({
        key: `ad-${p.id}`,
        icon: Megaphone,
        kind: p.complimentary_reason ? "Free ad to approve" : "Ad to approve",
        title: p.product_name,
        detail: `${p.vendor_name} · ${p.placement_name} · ${p.district_names.join(", ")}`,
        since: p.created_at,
        href: "/admin/promotions?state=in_review",
      })),
  ].sort((a, b) => (a.since ?? "9").localeCompare(b.since ?? "9"));
  const oldest = decisions.find((d) => d.since);

  const watch = [...(expired ?? []), ...(expiring ?? [])].sort((a, b) => a.days_left - b.days_left);
  const recent = (activity ?? []).filter((e) => !ROUTINE_ACTIONS.has(e.action)).slice(0, ACTIVITY_SHOWN);

  return (
    <>
      <Hero
        name={me.full_name.split(" ")[0]}
        loading={queueLoading}
        waiting={decisions.length}
        oldestDays={oldest?.since ? daysSince(oldest.since) : null}
      >
        {vendors && <Kpi icon={Store} label="Live sellers" value={counts?.approved} href="/admin/vendors" />}
        {promotions && (
          <>
            <Kpi
              icon={Megaphone}
              label="Ads live now"
              value={promo?.live_count}
              note={promo?.scheduled_count ? `${promo.scheduled_count} scheduled` : undefined}
              href="/admin/promotions"
            />
            <Kpi
              icon={IndianRupee}
              label="Ad revenue this month"
              value={promo ? inr(promo.revenue_this_month_paise) : undefined}
              note={promo ? `${inr(promo.revenue_paise)} all time` : undefined}
              href="/admin/promotions"
            />
          </>
        )}
      </Hero>

      {listings && (
        <Panel
          title={
            <span className="flex items-center gap-2">
              <ShoppingBag className="size-5 text-brand-700" aria-hidden />
              AgriMart, last 30 days
            </span>
          }
          action={
            <Link href="/admin/mart" className="text-sm font-medium text-brand-700 hover:underline">
              Dashboard, orders and stock
            </Link>
          }
          className="mb-6"
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard icon={ShoppingBag} label="Orders sold" value={mart ? mart.kpis.orders.toLocaleString("en-IN") : <Skeleton className="h-8 w-14" />} note={mart ? `${mart.kpis.units.toLocaleString("en-IN")} units` : undefined} href="/admin/mart?tab=orders" />
            <StatCard icon={IndianRupee} label="Sales" value={mart ? rs(mart.kpis.revenue) : <Skeleton className="h-8 w-20" />} note={mart ? `Average order ${rs(mart.kpis.average_order)}` : undefined} href="/admin/mart" />
            <StatCard
              icon={PackagePlus}
              tone={mart?.kpis.awaiting_dispatch ? "warning" : "neutral"}
              label="To pack and send"
              value={mart ? mart.kpis.awaiting_dispatch.toLocaleString("en-IN") : <Skeleton className="h-8 w-10" />}
              note="Paid, not packed yet"
              href="/admin/mart?tab=orders"
            />
            <StatCard
              icon={Package}
              tone={mart && mart.stock.low + mart.stock.out > 0 ? "danger" : "neutral"}
              label="Low or out of stock"
              value={mart ? (mart.stock.low + mart.stock.out).toLocaleString("en-IN") : <Skeleton className="h-8 w-10" />}
              note={mart ? `${mart.stock.out} out · ${mart.stock.low} low` : undefined}
              href="/admin/mart?tab=products"
            />
            <StatCard
              icon={ClipboardCheck}
              tone={mart?.listings.waiting_approval ? "warning" : "neutral"}
              label="Products to approve"
              value={mart ? mart.listings.waiting_approval.toLocaleString("en-IN") : <Skeleton className="h-8 w-10" />}
              note="Organic and bio products"
              href="/admin/listings?show=pending"
            />
          </div>
        </Panel>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        {(vendors || listings) && (
          <section aria-labelledby="queue" className="overflow-hidden rounded-md border border-line bg-surface shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <h2 id="queue" className="flex items-center gap-2 font-display text-h2 font-bold">
                <ClipboardCheck className="size-5 text-brand-700" aria-hidden />
                Waiting for your decision
                {decisions.length > 0 && <Badge tone="warning">{decisions.length}</Badge>}
              </h2>
              <span className="hidden text-micro text-muted sm:block">Oldest first</span>
            </div>
            {queueLoading && decisions.length === 0 ? (
              <ListSkeleton rows={3} />
            ) : decisions.length === 0 ? (
              <div className="flex items-center gap-4 px-5 py-8">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-tint-leaf-bg text-brand-700">
                  <CircleCheckBig className="size-6" aria-hidden />
                </span>
                <div>
                  <p className="font-semibold text-brand-800">Nothing is waiting for you.</p>
                  <p className="text-sm text-muted">New seller applications, offering requests, licence renewals and products to approve will show up here.</p>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {decisions.slice(0, QUEUE_SHOWN).map((d) => (
                  <DecisionRow key={d.key} decision={d} />
                ))}
              </ul>
            )}
            {decisions.length > QUEUE_SHOWN && (
              <p className="border-t border-line px-5 py-2.5 text-sm text-muted">
                And {decisions.length - QUEUE_SHOWN} more.{" "}
                <Link href="/admin/vendors" className="font-medium text-brand-700 hover:underline">
                  Open the review queue
                </Link>
              </p>
            )}
          </section>
        )}

        <div className="grid gap-6">
          {vendors && (
            <SidePanel
              icon={FileClock}
              title="Licence watch"
              link={{ href: `/admin/licences?show=${expired?.length ? "expired" : "expiring"}`, label: "All licences" }}
            >
              {!expired || !expiring ? (
                <ListSkeleton rows={2} />
              ) : watch.length === 0 ? (
                <p className="px-5 py-4 text-sm text-muted">No licence has ended or ends in the next 30 days.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {watch.slice(0, WATCH_SHOWN).map((l) => (
                    <li key={l.id}>
                      <Link href={`/admin/vendors/${l.vendor_id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-canvas">
                        <span
                          className={clsx(
                            "flex size-8 shrink-0 items-center justify-center rounded-full",
                            l.days_left <= 0 ? "bg-danger-bg text-danger" : "bg-warning-bg text-warning",
                          )}
                        >
                          {l.days_left <= 0 ? <TimerOff className="size-4" aria-hidden /> : <FileClock className="size-4" aria-hidden />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{l.vendor_name}</span>
                          <span className="block truncate text-micro text-muted">{l.licence_name}</span>
                        </span>
                        <Badge tone={l.days_left <= 0 ? "danger" : l.days_left <= 7 ? "warning" : "neutral"}>
                          {l.days_left <= 0 ? "Expired · products hidden" : `${plural(l.days_left, "day")} left`}
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {watch.length > WATCH_SHOWN && <p className="border-t border-line px-5 py-2.5 text-micro text-muted">And {watch.length - WATCH_SHOWN} more.</p>}
            </SidePanel>
          )}

          {audit && (
            <SidePanel icon={History} title="Recent activity" link={{ href: "/admin/audit", label: "Audit log" }}>
              {!activity ? (
                <ListSkeleton rows={4} />
              ) : recent.length === 0 ? (
                <p className="px-5 py-4 text-sm text-muted">Nothing yet.</p>
              ) : (
                <ol className="px-5 py-2">
                  {recent.map((e, i) => (
                    <li key={e.id} className="relative flex gap-3 pb-3 last:pb-1">
                      {i < recent.length - 1 && <span aria-hidden className="absolute left-[5px] top-4 h-full w-px bg-line" />}
                      <span aria-hidden className="relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 border-brand-600 bg-surface" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{ACTION_LABELS[e.action] ?? e.action}</span>
                        <span className="block truncate text-micro text-muted">
                          {e.actor_email ?? "System"} · {ago(e.created_at)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </SidePanel>
          )}
        </div>
      </div>
    </>
  );
}

/* ---------- Pieces ---------- */

function Hero({
  name,
  loading,
  waiting,
  oldestDays,
  children,
}: {
  name: string;
  loading: boolean;
  waiting: number;
  oldestDays: number | null;
  children: ReactNode;
}) {
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  const status = loading
    ? "Checking what's waiting…"
    : waiting === 0
      ? "You're all caught up."
      : `${plural(waiting, "decision")} waiting for you${oldestDays ? `, the oldest for ${plural(oldestDays, "day")}` : ""}.`;

  return (
    <section className="relative mb-6 overflow-hidden rounded-md bg-brand-800 p-6 text-white shadow-sm md:p-8">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-white/6" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 right-40 size-56 rounded-full bg-accent/20" />
      <div className="relative flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="text-sm font-medium text-brand-100">{today}</p>
          <h1 className="mt-1 font-display text-display font-bold leading-tight">
            {greeting()}, {name}
          </h1>
          <p className={clsx("mt-2 flex items-center gap-2 text-caption", waiting > 0 ? "text-white" : "text-white/80")}>
            {!loading && waiting > 0 && <span className="size-2 rounded-full bg-accent" aria-hidden />}
            {status}
          </p>
        </div>
        <div className="grid w-full gap-3 sm:w-auto sm:auto-cols-[minmax(10rem,1fr)] sm:grid-flow-col">{children}</div>
      </div>
    </section>
  );
}

function Kpi({ icon: Icon, label, value, note, href }: { icon: LucideIcon; label: string; value: ReactNode; note?: string; href: string }) {
  return (
    <Link href={href} className="group rounded-sm bg-white/10 px-4 py-3 ring-1 ring-white/15 transition hover:bg-white/15">
      <span className="flex items-center gap-1.5 text-micro font-medium text-brand-100">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </span>
      <span className="mt-1 block font-display text-h1 font-bold leading-none tabular-nums">
        {value ?? <Skeleton className="h-7 w-16 bg-white/20" />}
      </span>
      {note && <span className="mt-1 block text-micro text-white/70">{note}</span>}
    </Link>
  );
}

function DecisionRow({ decision: d }: { decision: Decision }) {
  const days = d.since ? daysSince(d.since) : null;
  const tone = days === null ? "neutral" : waitTone(days);
  return (
    <li className="relative">
      <span
        aria-hidden
        className={clsx(
          "absolute inset-y-0 left-0 w-1",
          tone === "danger" ? "bg-danger" : tone === "warning" ? "bg-accent" : tone === "brand" ? "bg-brand-600" : "bg-line",
        )}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 pl-6 pr-5">
        <span className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-tint-leaf-bg text-brand-700 sm:flex">
          <d.icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-micro font-semibold uppercase tracking-wide text-muted">{d.kind}</p>
          <p className="truncate text-caption font-semibold">{d.title}</p>
          {d.detail && <p className="truncate text-sm text-muted">{d.detail}</p>}
        </div>
        {days !== null && (
          <Badge tone={tone === "neutral" ? "neutral" : tone}>{days === 0 ? "Today" : `Waiting ${plural(days, "day")}`}</Badge>
        )}
        <ButtonLink href={d.href} size="sm" variant={tone === "danger" ? "primary" : "secondary"}>
          Review
          <ArrowRight className="size-3.5" aria-hidden />
        </ButtonLink>
      </div>
    </li>
  );
}

function SidePanel({
  icon: Icon,
  title,
  link,
  children,
}: {
  icon: LucideIcon;
  title: string;
  link: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-md border border-line bg-surface shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="flex items-center gap-2 text-caption font-bold">
          <Icon className="size-4 text-brand-700" aria-hidden />
          {title}
        </h2>
        <Link href={link.href} className="text-micro font-medium text-brand-700 hover:underline">
          {link.label}
        </Link>
      </div>
      {children}
    </section>
  );
}

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-3 px-5 py-4">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

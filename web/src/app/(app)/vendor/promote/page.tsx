"use client";

import clsx from "clsx";
import { CalendarClock, ChevronRight, ImageOff, MapPin, Megaphone, Plus, Radio, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";

import { Alert, Badge, ButtonLink, EmptyState, PageTitle, Skeleton, StatCard, Tabs } from "@/components/ui";
import { ApiError, fetcher } from "@/lib/api";
import { fmtDate, inr, type Promotion, type PromotionStatus, STATUS } from "@/lib/promotions";
import { mediaUrl } from "@/lib/vendor";

type Tab = "all" | "running" | "unpaid" | "past";

const TAB_STATUSES: Record<Tab, PromotionStatus[] | null> = {
  all: null,
  running: ["live", "scheduled"],
  unpaid: ["pending_payment"],
  past: ["ended", "cancelled", "removed"],
};

function when(p: Promotion) {
  switch (p.status) {
    case "pending_payment":
      return "Not paid yet";
    case "removed":
      return `Removed ${fmtDate(p.removed_at)}`;
    case "ended":
    case "cancelled":
      return `Ended ${fmtDate(p.ends_at)}`;
    case "scheduled":
      return `Starts ${fmtDate(p.starts_at)}`;
    default:
      return `Until ${fmtDate(p.ends_at)}`;
  }
}

export default function PromotePage() {
  const { data: rows, error } = useSWR<Promotion[]>("/promotions", fetcher);
  const [tab, setTab] = useState<Tab>("all");

  if (error instanceof ApiError && (error.code === "vendor_not_approved" || error.code === "not_a_vendor")) {
    return (
      <>
        <PageTitle title="Promote" />
        <EmptyState icon={Megaphone} title="Promotions open once you're approved">
          You can put your products at the top of the farmer app as soon as Annadata approves your application.
        </EmptyState>
      </>
    );
  }

  const all = rows ?? [];
  const live = all.filter((p) => p.status === "live");
  const scheduled = all.filter((p) => p.status === "scheduled");
  const spent = all.reduce((sum, p) => sum + (p.payment?.amount_paise ?? 0), 0);
  const of = (t: Tab) => all.filter((p) => !TAB_STATUSES[t] || TAB_STATUSES[t]!.includes(p.status));
  const shown = of(tab);

  return (
    <>
      <PageTitle
        title="Promote"
        subtitle="Show your products at the top of the farmer app in the districts you choose"
        actions={
          <ButtonLink href="/vendor/promote/new">
            <Plus className="size-4" aria-hidden /> Promote a product
          </ButtonLink>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard icon={Radio} label="Live now" value={rows ? live.length : "–"} note={live.length ? "Farmers see these today" : "No ads showing"} tone="success" />
        <StatCard icon={CalendarClock} label="Starting soon" value={rows ? scheduled.length : "–"} note={scheduled[0] ? `Next starts ${fmtDate(scheduled[0].starts_at)}` : "Nothing booked"} tone="info" />
        <StatCard icon={Wallet} label="Total spent" value={rows ? inr(spent) || "₹0" : "–"} note="Including GST" tone="neutral" />
      </div>

      {error && <Alert kind="error">{error.message ?? "Couldn't load your promotions."}</Alert>}
      {!rows && !error && (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 rounded-md" />
          ))}
        </div>
      )}
      {rows && all.length === 0 && (
        <EmptyState
          icon={Megaphone}
          title="Reach more farmers near you"
          action={
            <ButtonLink href="/vendor/promote/new">
              <Plus className="size-4" aria-hidden /> Promote your first product
            </ButtonLink>
          }
        >
          Put a product in the Top Banner or the Home Feed of the Annadata 360 app. Farmers in the districts you pick see it as soon as you pay.
        </EmptyState>
      )}
      {rows && all.length > 0 && (
        <div className="mb-4">
          <Tabs
            label="Show promotions"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All", count: all.length },
              { value: "running", label: "Live and upcoming", count: of("running").length },
              { value: "unpaid", label: "Not paid", count: of("unpaid").length, alert: true },
              { value: "past", label: "Past", count: of("past").length },
            ]}
          />
        </div>
      )}
      {rows && all.length > 0 && shown.length === 0 && <p className="py-10 text-center text-sm text-muted">No promotions here.</p>}
      {shown.length > 0 && (
        <ul className="overflow-hidden rounded-md border border-line bg-surface shadow-sm">
          {shown.map((p) => (
            <li key={p.id} className="border-t border-line first:border-t-0">
              <Link href={`/vendor/promote/${p.id}`} className="group flex flex-wrap items-center gap-4 px-4 py-4 transition-colors hover:bg-canvas sm:px-5">
                <div className="size-14 shrink-0 overflow-hidden rounded-sm border border-line bg-canvas">
                  {p.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- vendor photo served by our API
                    <img src={mediaUrl(p.image_url)} alt="" className="size-full object-cover" />
                  ) : (
                    <div className="flex size-full items-center justify-center text-gray400">
                      <ImageOff className="size-5" aria-hidden />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 basis-56">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-caption font-semibold">{p.product_name}</p>
                    <Badge tone={p.status === "live" && p.showing_reason ? "warning" : STATUS[p.status].tone} dot>
                      {p.status === "live" && p.showing_reason ? "Live · not showing" : STATUS[p.status].label}
                    </Badge>
                    {p.tag !== "none" && <Badge tone="neutral">{p.tag === "offer" ? `Offer ${inr(p.offer_price_paise)}` : "New arrival"}</Badge>}
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    {p.placement_name} · {p.days} day{p.days > 1 ? "s" : ""}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-micro text-muted">
                    <MapPin className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">{p.district_names.join(", ")}</span>
                  </p>
                  {p.showing_reason && <p className="mt-1 text-micro text-warning">Not showing right now: {p.showing_reason}</p>}
                  {p.removed_reason && <p className="mt-1 text-micro text-danger">Taken down by Annadata: {p.removed_reason}</p>}
                </div>
                <div className="ml-auto flex items-center gap-3 text-right">
                  <div>
                    <p className="font-semibold tabular-nums">{inr(p.total_paise)}</p>
                    <p className={clsx("text-micro", p.status === "pending_payment" ? "font-semibold text-warning" : "text-muted")}>{when(p)}</p>
                  </div>
                  <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

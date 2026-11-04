"use client";

import { CalendarClock, ImageOff, MapPin, Megaphone, Plus, Radio, Wallet } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";

import { Alert, Badge, Card, PageTitle, Spinner } from "@/components/ui";
import { ApiError, fetcher } from "@/lib/api";
import { fmtDate, inr, type Promotion, STATUS } from "@/lib/promotions";
import { mediaUrl } from "@/lib/vendor";

export default function PromotePage() {
  const { data: rows, error } = useSWR<Promotion[]>("/promotions", fetcher);

  if (error instanceof ApiError && (error.code === "vendor_not_approved" || error.code === "not_a_vendor")) {
    return (
      <>
        <PageTitle title="Promote" />
        <Alert kind="info">You can promote your products once Annadata approves your application.</Alert>
      </>
    );
  }

  const live = rows?.filter((p) => p.status === "live") ?? [];
  const scheduled = rows?.filter((p) => p.status === "scheduled") ?? [];
  const spent = rows?.reduce((sum, p) => sum + (p.payment?.amount_paise ?? 0), 0) ?? 0;

  return (
    <>
      <PageTitle
        title="Promote"
        subtitle="Show your products at the top of the farmer app in the districts you choose"
        actions={
          <Link
            href="/vendor/promote/new"
            className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Plus className="size-4" /> Promote a product
          </Link>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat icon={Radio} label="Live now" value={String(live.length)} tone="text-success" />
        <Stat icon={CalendarClock} label="Starting soon" value={String(scheduled.length)} tone="text-brand-700" />
        <Stat icon={Wallet} label="Total spent" value={inr(spent) || "₹0"} tone="text-ink" />
      </div>

      {error && <Alert kind="error">{error.message ?? "Couldn't load your promotions."}</Alert>}
      {!rows && !error && <Spinner />}
      {rows && rows.length === 0 && (
        <Card className="flex flex-col items-center py-12 text-center">
          <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-brand-50">
            <Megaphone className="size-7 text-brand-700" />
          </span>
          <p className="font-semibold">Reach more farmers near you</p>
          <p className="mt-1 max-w-md text-sm text-muted">
            Put a product in the Top Banner or the Home Feed of the Annadata 360 app. Farmers in the districts you pick see it
            as soon as you pay.
          </p>
          <Link
            href="/vendor/promote/new"
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Plus className="size-4" /> Promote your first product
          </Link>
        </Card>
      )}
      {rows && rows.length > 0 && (
        <ul className="space-y-3">
          {rows.map((p) => (
            <li key={p.id}>
              <Link href={`/vendor/promote/${p.id}`} className="block rounded-lg transition hover:shadow-md">
                <Card className="flex flex-wrap items-center gap-4 p-4">
                  <div className="size-14 shrink-0 overflow-hidden rounded-md border border-line bg-canvas">
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- vendor photo served by our API
                      <img src={mediaUrl(p.image_url)} alt="" className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full items-center justify-center text-muted">
                        <ImageOff className="size-5" aria-hidden />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium">{p.product_name}</p>
                      <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                      {p.tag !== "none" && <Badge tone="neutral">{p.tag === "offer" ? `Offer ${inr(p.offer_price_paise)}` : "New arrival"}</Badge>}
                    </div>
                    <p className="mt-0.5 text-sm text-muted">
                      {p.placement_name} · {p.days} day{p.days > 1 ? "s" : ""}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                      <MapPin className="size-3" /> {p.district_names.join(", ")}
                    </p>
                    {p.showing_reason && <p className="mt-1 text-xs text-warning">Not showing right now: {p.showing_reason}</p>}
                    {p.removed_reason && <p className="mt-1 text-xs text-danger">Taken down by Annadata: {p.removed_reason}</p>}
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-semibold">{inr(p.total_paise)}</p>
                    <p className="text-xs text-muted">
                      {p.status === "pending_payment"
                        ? "Not paid yet"
                        : p.status === "removed"
                          ? `Removed ${fmtDate(p.removed_at)}`
                          : p.status === "ended"
                          ? `Ended ${fmtDate(p.ends_at)}`
                          : p.status === "scheduled"
                            ? `Starts ${fmtDate(p.starts_at)}`
                            : `Until ${fmtDate(p.ends_at)}`}
                    </p>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Stat({ icon: Icon, label, value, tone }: { icon: typeof Radio; label: string; value: string; tone: string }) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <span className="flex size-10 items-center justify-center rounded-full bg-canvas">
        <Icon className={`size-5 ${tone}`} />
      </span>
      <div>
        <p className="text-xs text-muted">{label}</p>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
      </div>
    </Card>
  );
}

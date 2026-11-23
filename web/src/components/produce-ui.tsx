"use client";

import { CalendarDays, ChevronRight, HandCoins, MapPin, Wheat } from "lucide-react";
import Link from "next/link";

import { SafetyBadges } from "@/components/passport-view";
import { Badge, ButtonLink, EmptyState } from "@/components/ui";
import { day, LISTING_STATUS, type MarketListing, OFFER_STATUS, photoSrc, placeText, qty, rupees } from "@/lib/passport";

/** The vendor isn't approved to buy crops (403 not_a_buyer): say why and where to ask for it. */
export function NotABuyer() {
  return (
    <EmptyState
      icon={Wheat}
      title="Buying crops isn't switched on for you"
      action={
        <ButtonLink href="/vendor/application" variant="secondary">
          Ask to buy crops
        </ButtonLink>
      }
    >
      To see crops farmers are selling and make offers, ask Annadata to approve &ldquo;Buying crops from farmers&rdquo; for your business. Open
      your business profile and choose <strong>Sell something new</strong>.
    </EmptyState>
  );
}

export function Thumbs({ urls, size = "size-14" }: { urls: string[]; size?: string }) {
  if (urls.length === 0) return null;
  return (
    <div className="flex gap-1.5">
      {urls.slice(0, 3).map((u, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- signed photo link through our server
        <img key={i} src={photoSrc(u)} alt="" loading="lazy" className={`${size} rounded-sm object-cover ring-1 ring-line`} />
      ))}
    </div>
  );
}

/** One crop for sale, as a card in the buyer's market. */
export function ListingCard({ l, href }: { l: MarketListing; href: string }) {
  const offer = l.my_offer ? (OFFER_STATUS[l.my_offer.status] ?? { label: l.my_offer.status, tone: "neutral" as const }) : null;
  const status = l.status !== "open" ? LISTING_STATUS[l.status] : null;
  return (
    <Link
      href={href}
      className="group flex h-full flex-col gap-3 rounded-md border border-line bg-surface p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-600 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-h2 font-bold leading-tight">{l.crop?.name ?? "Crop"}</p>
          <p className="mt-0.5 text-body font-medium">{qty(l.quantity, l.unit)}</p>
        </div>
        <div className="shrink-0 text-right">
          {l.asking_price != null ? (
            <>
              <p className="font-semibold tabular-nums">{rupees(l.asking_price)}</p>
              <p className="text-micro text-muted">per {l.unit}</p>
            </>
          ) : (
            <Badge tone="brand">Make an offer</Badge>
          )}
        </div>
      </div>

      <div className="space-y-1 text-caption text-muted">
        <p className="flex items-center gap-1.5">
          <CalendarDays className="size-3.5 shrink-0" aria-hidden /> Ready {day(l.ready_on)}
        </p>
        <p className="flex items-center gap-1.5">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {l.farmer_name}
            {placeText(l.place) && ` · ${placeText(l.place)}`}
          </span>
        </p>
      </div>

      <Thumbs urls={l.photo_thumbs} />
      <SafetyBadges safety={l.safety} compact />

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3 text-caption">
        <span className="flex flex-wrap items-center gap-2 text-muted">
          <HandCoins className="size-3.5" aria-hidden />
          {l.offers === 0 ? "No offers yet" : `${l.offers} offer${l.offers === 1 ? "" : "s"} waiting`}
          {status && <Badge tone={status.tone}>{status.label}</Badge>}
          {offer && <Badge tone={offer.tone}>You: {offer.label}</Badge>}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted group-hover:text-brand-700" aria-hidden />
      </div>
    </Link>
  );
}

"use client";

import { ChevronRight, ImageOff } from "lucide-react";

import { inr } from "@/lib/promotions";
import { mediaUrl } from "@/lib/vendor";

/** How the ad card looks in the farmer app (mobile/src/components/AdCarousel.tsx), for the vendor to see first. */
export function AdPreview({
  title,
  vendorName,
  imageUrl,
  price,
  mrp,
  pack,
  tag,
  headline,
}: {
  title: string;
  vendorName: string;
  imageUrl: string | null;
  price: number;
  mrp: number | null;
  pack: string;
  tag: "offer" | "new" | "none";
  headline: string | null;
}) {
  const off = mrp && mrp > price ? Math.round(((mrp - price) * 100) / mrp) : null;
  const line = [headline || (tag === "new" ? "New arrival" : off ? `${off}% off` : null), vendorName].filter(Boolean).join(" · ");
  return (
    <div className="relative flex h-[132px] items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50 px-4 py-3">
      <span className="absolute right-3 top-2 rounded-full bg-surface px-1.5 text-micro font-bold text-muted">Ad</span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="line-clamp-2 text-sm font-bold leading-snug text-ink">{title || "Your product"}</p>
        <p className="truncate text-micro text-muted">{line}</p>
        <p className="flex items-center gap-1.5 text-sm">
          <span className="font-bold text-brand-700">
            {inr(price)} / {pack}
          </span>
          {mrp && mrp > price ? <span className="text-micro text-muted line-through">{inr(mrp)}</span> : null}
          <ChevronRight className="size-3.5 text-brand-700" aria-hidden />
        </p>
      </div>
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- vendor photo served by our API
          <img src={mediaUrl(imageUrl)} alt="" className="size-full object-cover" />
        ) : (
          <ImageOff className="size-6 text-muted" aria-hidden />
        )}
      </div>
      {tag === "new" && (
        <span className="absolute -left-1 -top-2 rounded-full bg-accent px-2 py-0.5 text-micro font-bold uppercase tracking-wide text-white shadow-sm">
          New
        </span>
      )}
      {tag === "offer" && off ? (
        <span className="absolute -left-1 -top-2 rounded-full bg-danger px-2 py-0.5 text-micro font-bold uppercase tracking-wide text-white shadow-sm">
          {off}% off
        </span>
      ) : null}
    </div>
  );
}

/** A small phone outline showing where the ad goes on the farmer's Home screen. */
export function PlacementSketch({ placement }: { placement: "top_banner" | "home_feed" | "both" }) {
  const top = placement !== "home_feed";
  const feed = placement !== "top_banner";
  const slot = (on: boolean) => (on ? "bg-brand-600 animate-pulse" : "bg-gray200");
  return (
    <div className="mx-auto flex h-24 w-14 flex-col gap-1 rounded-lg border-2 border-gray300 bg-surface p-1" aria-hidden>
      <div className={`h-4 rounded-sm ${slot(top)}`} />
      <div className="mx-auto size-3 rounded-full bg-gray200" />
      <div className="h-2 rounded-sm bg-gray100" />
      <div className="grid grid-cols-2 gap-0.5">
        <div className="h-2 rounded-sm bg-gray100" />
        <div className="h-2 rounded-sm bg-gray100" />
      </div>
      <div className={`mt-auto h-2 rounded-sm ${slot(feed)}`} />
      <div className={`h-2 rounded-sm ${slot(feed)}`} />
    </div>
  );
}

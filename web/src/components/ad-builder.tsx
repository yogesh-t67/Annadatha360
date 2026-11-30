"use client";

import clsx from "clsx";
import { Check, ImageOff, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import useSWR from "swr";

import { AdPreview, PlacementSketch } from "@/components/ad-preview";
import { DistrictPicker } from "@/components/district-picker";
import { TeluguFields } from "@/components/ad-telugu";
import { Card, FieldLabel } from "@/components/ui";
import { api } from "@/lib/api";
import {
  inr,
  percentOff,
  type AdBody,
  type AdTelugu,
  type PlacementChoice,
  type PlanCode,
  type PromoteOptions,
  type Quote,
  type Tag,
} from "@/lib/promotions";
import { mediaUrl } from "@/lib/vendor";

const HEADLINES = ["Kharif special", "Limited stock", "Best price in your mandal", "Fresh stock arrived", "Free delivery"];

export type AdReady = { body: AdBody; quote: Quote } | null;

/**
 * The ad form: product, price and message, placement, length and districts, with a live preview and the price.
 * Shared by the vendor's Promote page and the admin panel; the caller renders the button under the price
 * (`action`), given the finished ad or null while something is missing.
 */
export function AdBuilder({
  options,
  quotePath,
  preselect = null,
  addListingHref,
  action,
}: {
  options: PromoteOptions;
  quotePath: string;
  preselect?: string | null;
  /** Where to add a product when the vendor has none (the vendor portal only). */
  addListingHref?: string;
  action: (ready: AdReady) => ReactNode;
}) {
  const [listingId, setListingId] = useState<string | null>(preselect);
  const [variantId, setVariantId] = useState<string>("");
  const [tag, setTag] = useState<Tag>("offer");
  // null = not touched yet: a suggested offer (10% under the price) / every district the product is offered in
  const [offerInput, setOfferRupees] = useState<string | null>(null);
  const [headline, setHeadline] = useState("");
  const [telugu, setTelugu] = useState<AdTelugu>({});
  const [teluguOpen, setTeluguOpen] = useState(false);
  const [placement, setPlacement] = useState<PlacementChoice>("top_banner");
  const [plan, setPlanCode] = useState<PlanCode>("weekly");
  const [quantity, setQuantity] = useState(1);
  const [pickedDistricts, setDistricts] = useState<string[] | null>(null);
  const [startInput, setStartDate] = useState("");

  const listing = options.listings.find((l) => l.id === listingId) ?? null;
  const variant = listing?.variants.find((v) => v.id === variantId) ?? listing?.variants[0] ?? null;
  const planInfo = options.plans.find((p) => p.code === plan);

  const districts = pickedDistricts ?? listing?.districts.map((d) => d.code) ?? [];
  // Admins may pick any district; ones the product isn't offered in yet are added to the vendor and the product.
  const allDistricts = options.all_districts;
  const offered = new Set(listing?.districts.map((d) => d.code) ?? []);
  const newDistricts = allDistricts ? districts.filter((c) => !offered.has(c)) : [];
  const districtName = (code: string) => allDistricts?.find((d) => d.code === code)?.name ?? code;
  const offerRupees = offerInput ?? (variant ? String(Math.floor((variant.price_paise * 0.9) / 100)) : "");
  const startDate = startInput || options.today;

  // Another product or pack starts fresh: its first pack, all its districts, a suggested offer.
  function chooseListing(id: string) {
    setListingId(id);
    setVariantId("");
    setDistricts(null);
    setOfferRupees(null);
  }
  function chooseVariant(id: string) {
    setVariantId(id);
    setOfferRupees(null);
  }
  function setPlan(code: PlanCode) {
    setPlanCode(code);
    const most = options.plans.find((p) => p.code === code)?.max_quantity ?? 1;
    setQuantity((q) => Math.min(q, most));
  }

  const offerPaise = Math.round(Number(offerRupees || 0) * 100);
  const ceiling = variant ? (variant.mrp_paise ?? variant.price_paise) : 0;
  const offerProblem =
    tag !== "offer" ? "" : !offerPaise ? "Enter the offer price" : offerPaise > ceiling ? `Can't be more than the MRP (${inr(ceiling)})` : "";
  const shownPrice = tag === "offer" && offerPaise ? offerPaise : (variant?.price_paise ?? 0);

  const quoteKey =
    districts.length > 0 ? [quotePath, JSON.stringify({ placement, plan, quantity, districts: districts.length })] : null;
  const { data: quote } = useSWR<Quote>(quoteKey, ([path, body]: [string, string]) => api<Quote>(path, { body: JSON.parse(body) }), {
    keepPreviousData: true,
  });

  const endDate = useMemo(() => {
    if (!startDate || !planInfo) return "";
    const d = new Date(`${startDate}T00:00:00`);
    d.setDate(d.getDate() + planInfo.days * quantity);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }, [startDate, planInfo, quantity]);

  const ready: AdReady =
    listing && variant && !offerProblem && districts.length > 0 && quote
      ? {
          quote,
          body: {
            listing_id: listing.id,
            variant_id: variant.id,
            tag,
            offer_price_paise: tag === "offer" ? offerPaise : null,
            headline: headline.trim() || null,
            placement,
            plan,
            quantity,
            district_codes: districts,
            start_date: startDate || null,
            telugu,
            ...(newDistricts.length > 0 ? { add_districts: true } : {}),
          },
        }
      : null;

  const rateFor = (code: "top_banner" | "home_feed") => options.placements.find((p) => p.code === code)!.rates;
  const fromPerDay = (choice: PlacementChoice) => {
    const daily =
      choice === "both"
        ? Math.round(((rateFor("top_banner").daily + rateFor("home_feed").daily) * (100 - options.both_discount_percent)) / 100)
        : rateFor(choice).daily;
    return `${inr(daily)} / day / district`;
  };
  const placementCards: { code: PlacementChoice; name: string; description: string; badge?: string }[] = [
    ...options.placements.map((p) => ({ code: p.code as PlacementChoice, name: p.name, description: p.description })),
    {
      code: "both",
      name: "Both",
      description: "Top Banner and Home Feed together: the most farmers see it",
      badge: `Save ${options.both_discount_percent}%`,
    },
  ];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          {/* 1. Product */}
          <Section n={1} title="Choose a product" done={!!listing}>
            {options.listings.length === 0 ? (
              <p className="text-sm text-muted">
                {addListingHref ? (
                  <>
                    You have no products yet. <Link href={addListingHref} className="text-brand-700 underline">Add a product</Link> first.
                  </>
                ) : (
                  "This vendor has no products yet. Ask them to add one first."
                )}
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {options.listings.map((l) => {
                  const v = l.variants[0];
                  const selected = l.id === listingId;
                  return (
                    <li key={l.id}>
                      <button
                        type="button"
                        disabled={!!l.hidden_reason}
                        onClick={() => chooseListing(l.id)}
                        className={clsx(
                          "flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition",
                          selected ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line hover:bg-canvas",
                          l.hidden_reason && "cursor-not-allowed opacity-50",
                        )}
                      >
                        <span className="size-12 shrink-0 overflow-hidden rounded-md border border-line bg-canvas">
                          {l.image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element -- vendor photo served by our API
                            <img src={mediaUrl(l.image_url)} alt="" className="size-full object-cover" />
                          ) : (
                            <span className="flex size-full items-center justify-center text-muted">
                              <ImageOff className="size-4" aria-hidden />
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{l.name}</span>
                          <span className="block truncate text-micro text-muted">
                            {l.hidden_reason ??
                              (v ? (
                                <>
                                  {inr(v.price_paise)} / {v.label}
                                  {v.mrp_paise && v.mrp_paise > v.price_paise ? ` · MRP ${inr(v.mrp_paise)}` : ""}
                                </>
                              ) : null)}
                          </span>
                        </span>
                        {selected && <Check className="size-4 shrink-0 text-brand-700" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          {listing && variant && (
            <>
              {/* 2. Price and message */}
              <Section n={2} title="Price and message" done={!offerProblem}>
                {listing.variants.length > 1 && (
                  <div className="mb-4 space-y-1.5">
                    <FieldLabel>Pack to show in the ad</FieldLabel>
                    <div className="flex flex-wrap gap-2">
                      {listing.variants.map((v) => (
                        <Chip key={v.id} on={v.id === variant.id} onClick={() => chooseVariant(v.id)}>
                          {v.label}
                        </Chip>
                      ))}
                    </div>
                  </div>
                )}
                <div className="mb-4 grid grid-cols-2 gap-3 rounded-lg bg-canvas p-3 text-sm sm:grid-cols-3">
                  <Fact label="Market price (MRP)" value={variant.mrp_paise ? inr(variant.mrp_paise) : "Not set"} />
                  <Fact label="Your price now" value={inr(variant.price_paise)} />
                  <Fact
                    label="Stock"
                    value={variant.stock_qty == null ? "—" : `${variant.stock_qty} ${variant.stock_qty === 1 ? "unit" : "units"}`}
                  />
                </div>

                <FieldLabel>Type of ad</FieldLabel>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      ["offer", "Special offer", "A lower price for farmers"],
                      ["new", "New arrival", "Tell farmers it's new"],
                      ["none", "Regular", "Just show the product"],
                    ] as [Tag, string, string][]
                  ).map(([code, name, note]) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setTag(code)}
                      className={clsx(
                        "rounded-lg border p-3 text-left transition",
                        tag === code ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line hover:bg-canvas",
                      )}
                    >
                      <span className="block text-sm font-medium">{name}</span>
                      <span className="block text-micro text-muted">{note}</span>
                    </button>
                  ))}
                </div>

                {tag === "offer" && (
                  <div className="mt-4 max-w-xs space-y-1.5">
                    <FieldLabel htmlFor="offer" required>
                      Offer price for {variant.label}
                    </FieldLabel>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">₹</span>
                      <input
                        id="offer"
                        inputMode="decimal"
                        value={offerRupees}
                        onChange={(e) => setOfferRupees(e.target.value.replace(/[^\d.]/g, ""))}
                        aria-invalid={offerProblem ? true : undefined}
                        className={clsx(
                          "block h-10 w-full rounded-md border bg-surface pl-7 pr-24 text-sm",
                          offerProblem ? "border-danger" : "border-line focus:border-brand-600",
                        )}
                      />
                      {!offerProblem && percentOff(variant.mrp_paise, offerPaise) ? (
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-success-bg px-2 py-0.5 text-micro font-semibold text-success">
                          {percentOff(variant.mrp_paise, offerPaise)}% off MRP
                        </span>
                      ) : null}
                    </div>
                    {offerProblem ? <p className="text-sm text-danger">{offerProblem}</p> : null}
                  </div>
                )}

                <div className="mt-4 space-y-1.5">
                  <FieldLabel htmlFor="headline" optional>
                    Short message on the ad
                  </FieldLabel>
                  <input
                    id="headline"
                    maxLength={60}
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="e.g. Kharif special"
                    className="block h-10 w-full rounded-md border border-line bg-surface px-3 text-sm focus:border-brand-600"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {HEADLINES.map((h) => (
                      <Chip key={h} small on={headline === h} onClick={() => setHeadline(headline === h ? "" : h)}>
                        {h}
                      </Chip>
                    ))}
                  </div>
                </div>

                <div className="mt-4 rounded-lg border border-line p-3">
                  <button
                    type="button"
                    onClick={() => setTeluguOpen(!teluguOpen)}
                    className="flex w-full items-center justify-between text-left text-sm font-medium"
                    aria-expanded={teluguOpen}
                  >
                    <span>
                      In Telugu <span className="font-normal text-muted">(optional)</span>
                    </span>
                    {teluguOpen ? <Minus className="size-4" /> : <Plus className="size-4" />}
                  </button>
                  <p className="mt-1 text-micro text-muted">
                    Farmers who use the app in Telugu see the whole ad in Telugu. Anything you leave empty is translated
                    automatically; you can correct it later.
                  </p>
                  {teluguOpen && (
                    <div className="mt-3">
                      <TeluguFields
                        value={telugu}
                        onChange={setTelugu}
                        english={{
                          vendor_name: options.vendor_name,
                          brand: listing.brand ?? undefined,
                          unit: variant.label,
                          headline: headline.trim() || undefined,
                        }}
                      />
                    </div>
                  )}
                </div>
              </Section>

              {/* 3. Placement */}
              <Section n={3} title="Where in the app" done>
                <div className="grid gap-3 sm:grid-cols-3">
                  {placementCards.map((p) => (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => setPlacement(p.code)}
                      className={clsx(
                        "relative flex flex-col gap-3 rounded-xl border p-4 text-left transition",
                        placement === p.code ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line hover:bg-canvas",
                      )}
                    >
                      {p.badge && (
                        <span className="absolute -top-2.5 right-3 rounded-full bg-accent px-2 py-0.5 text-micro font-bold uppercase text-white">
                          {p.badge}
                        </span>
                      )}
                      <PlacementSketch placement={p.code} />
                      <span>
                        <span className="block font-semibold">{p.name}</span>
                        <span className="mt-0.5 block text-micro text-muted">{p.description}</span>
                      </span>
                      <span className="mt-auto text-micro font-medium text-brand-700">from {fromPerDay(p.code)}</span>
                    </button>
                  ))}
                </div>
              </Section>

              {/* 4. Duration and districts */}
              <Section n={4} title="How long and where" done={districts.length > 0}>
                <FieldLabel>Plan</FieldLabel>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                  {options.plans.map((p) => {
                    const rate =
                      (placement === "both"
                        ? Math.round(((rateFor("top_banner")[p.code] + rateFor("home_feed")[p.code]) * (100 - options.both_discount_percent)) / 100)
                        : rateFor(placement)[p.code]) ?? 0;
                    return (
                      <button
                        key={p.code}
                        type="button"
                        onClick={() => setPlan(p.code)}
                        className={clsx(
                          "rounded-lg border p-3 text-left transition",
                          plan === p.code ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line hover:bg-canvas",
                        )}
                      >
                        <span className="block text-sm font-medium">{p.name}</span>
                        <span className="block text-micro text-muted">
                          {inr(rate)} per district{p.days > 1 ? ` · ${p.days} days` : ""}
                        </span>
                        {p.days > 1 && (
                          <span className="mt-1 block text-micro font-medium text-success">
                            {inr(Math.round(rate / p.days))}/day
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 flex flex-wrap items-end gap-6">
                  <div className="space-y-1.5">
                    <FieldLabel>{plan === "daily" ? "Number of days" : plan === "weekly" ? "Number of weeks" : "Number of months"}</FieldLabel>
                    <div className="flex items-center gap-2">
                      <Stepper disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)} label="Less">
                        <Minus className="size-4" />
                      </Stepper>
                      <span className="w-10 text-center text-lg font-semibold tabular-nums">{quantity}</span>
                      <Stepper
                        disabled={!planInfo || quantity >= planInfo.max_quantity}
                        onClick={() => setQuantity(quantity + 1)}
                        label="More"
                      >
                        <Plus className="size-4" />
                      </Stepper>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <FieldLabel htmlFor="start">Start date</FieldLabel>
                    <input
                      id="start"
                      type="date"
                      min={options.today}
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="block h-10 rounded-md border border-line bg-surface px-3 text-sm focus:border-brand-600"
                    />
                  </div>
                  {endDate && <p className="pb-2 text-sm text-muted">Runs until {endDate}</p>}
                </div>

                <div className="mt-5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <FieldLabel required>Districts</FieldLabel>
                    {!allDistricts && (
                    <button
                      type="button"
                      className="text-micro font-medium text-brand-700 hover:underline"
                      onClick={() =>
                        setDistricts(districts.length === listing.districts.length ? [] : listing.districts.map((d) => d.code))
                      }
                    >
                      {districts.length === listing.districts.length ? "Clear all" : "Select all"}
                    </button>
                    )}
                  </div>
                  {allDistricts ? (
                    <DistrictPicker districts={allDistricts} value={districts} onChange={setDistricts} />
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {listing.districts.map((d) => {
                        const on = districts.includes(d.code);
                        return (
                          <Chip key={d.code} on={on} onClick={() => setDistricts(on ? districts.filter((c) => c !== d.code) : [...districts, d.code])}>
                            {on && <Check className="size-3.5" />} {d.name}
                          </Chip>
                        );
                      })}
                    </div>
                  )}
                  {newDistricts.length > 0 && (
                    <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
                      {options.vendor_name} doesn&apos;t serve {newDistricts.map(districtName).join(", ")} yet. Saving the ad
                      adds {newDistricts.length > 1 ? "these districts" : "this district"} to the vendor and this product,
                      so farmers there can open it too. Check the vendor can deliver there.
                    </p>
                  )}
                  {districts.length === 0 && <p className="text-sm text-danger">Choose at least one district</p>}
                  <p className="text-micro text-muted">Only farmers who chose these districts in the app see the ad.</p>
                </div>
              </Section>
            </>
          )}
        </div>

        {/* Preview and price */}
        <div className="space-y-4 lg:sticky lg:top-6">
          <Card className="p-4">
            <p className="mb-3 text-micro font-semibold uppercase tracking-wider text-muted">Preview in the app</p>
            {listing && variant ? (
              <AdPreview
                title={listing.brand ? `${listing.name} · ${listing.brand}` : listing.name}
                vendorName={options.vendor_name}
                imageUrl={listing.image_url}
                price={shownPrice}
                mrp={variant.mrp_paise}
                pack={variant.label}
                tag={tag}
                headline={headline.trim() || null}
              />
            ) : (
              <p className="py-8 text-center text-sm text-muted">Choose a product to see the ad</p>
            )}
          </Card>

          <Card className="p-4">
            <p className="mb-3 text-micro font-semibold uppercase tracking-wider text-muted">Order summary</p>
            {quote && listing ? (
              <dl className="space-y-2 text-sm">
                <Line
                  label={`${inr(quote.rate_paise)} × ${quantity} × ${districts.length} district${districts.length > 1 ? "s" : ""}`}
                  value={inr(quote.subtotal_paise)}
                />
                {quote.discount_paise > 0 && (
                  <Line label={`Both placements (−${options.both_discount_percent}%)`} value={`−${inr(quote.discount_paise)}`} green />
                )}
                <Line label={`GST (${options.gst_percent}%)`} value={inr(quote.gst_paise)} />
                <div className="flex items-baseline justify-between border-t border-line pt-2">
                  <dt className="font-semibold">Total</dt>
                  <dd className="text-xl font-bold tabular-nums">{inr(quote.total_paise)}</dd>
                </div>
                <p className="text-micro text-muted">
                  {quote.days} day{quote.days > 1 ? "s" : ""} · {placementCards.find((p) => p.code === placement)?.name}
                </p>
              </dl>
            ) : (
              <p className="text-sm text-muted">The price appears here as you choose.</p>
            )}
            {action(ready)}
          </Card>
        </div>
    </div>
  );
}

function Section({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <h2 className="mb-4 flex items-center gap-2.5 font-semibold">
        <span
          className={clsx(
            "flex size-7 items-center justify-center rounded-full text-micro font-bold transition-colors",
            done ? "bg-brand-600 text-white" : "bg-canvas text-muted",
          )}
        >
          {done ? <Check className="size-4" strokeWidth={3} /> : n}
        </span>
        {title}
      </h2>
      {children}
    </Card>
  );
}

function Chip({ on, onClick, small, children }: { on: boolean; onClick: () => void; small?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={clsx(
        "inline-flex items-center gap-1 rounded-full border font-medium transition",
        small ? "px-2.5 py-1 text-micro" : "px-3 py-1.5 text-sm",
        on ? "border-brand-600 bg-brand-600 text-white" : "border-line text-ink hover:border-brand-600",
      )}
    >
      {children}
    </button>
  );
}

function Stepper({ disabled, onClick, label, children }: { disabled: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-9 items-center justify-center rounded-full border border-line hover:bg-canvas disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-micro text-muted">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}

function Line({ label, value, green }: { label: string; value: string; green?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={clsx("tabular-nums", green && "text-success")}>{value}</dd>
    </div>
  );
}

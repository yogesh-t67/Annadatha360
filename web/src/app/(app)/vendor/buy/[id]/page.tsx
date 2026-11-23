"use client";

import { ArrowLeft, CalendarDays, Phone } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import useSWR from "swr";

import { PassportView } from "@/components/passport-view";
import { NotABuyer, Thumbs } from "@/components/produce-ui";
import { Alert, Badge, Button, Card, Field, PageTitle, Spinner, TextAreaField } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import { day, LISTING_STATUS, type MarketDetail, OFFER_STATUS, placeText, qty, rupees } from "@/lib/passport";

/** One crop for sale: its Crop Passport, and making (or withdrawing) an offer. */
export default function BuyCropPage() {
  const { id } = useParams<{ id: string }>();
  const { data: l, error, mutate } = useSWR<MarketDetail>(`/produce/${id}`, fetcher);

  if (error instanceof ApiError && error.code === "not_a_buyer") return <NotABuyer />;
  if (error) {
    return (
      <>
        <Back />
        <Alert kind="error">{error instanceof ApiError && error.status === 404 ? "This crop isn't for sale any more." : (error.message ?? "Couldn't load this crop.")}</Alert>
      </>
    );
  }
  if (!l) return <Spinner />;

  const status = LISTING_STATUS[l.status];
  const accepted = l.my_offers.find((o) => o.status === "accepted");

  return (
    <>
      <Back />
      <PageTitle
        title={`${l.crop?.name ?? "Crop"} · ${qty(l.quantity, l.unit)}`}
        subtitle={[`${l.farmer_name}${placeText(l.place) ? `, ${placeText(l.place)}` : ""}`, `Ready ${day(l.ready_on)}`].join(" · ")}
        actions={status && l.status !== "open" ? <Badge tone={status.tone}>{status.label}</Badge> : undefined}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="order-2 space-y-4 lg:order-1">
          {l.notes && (
            <Card className="p-4">
              <p className="text-micro font-semibold uppercase tracking-wide text-muted">Farmer&apos;s note</p>
              <p className="mt-1 text-body">{l.notes}</p>
            </Card>
          )}
          {l.passport ? (
            <PassportView passport={l.passport} />
          ) : (
            <Card>
              <p className="font-medium">No Crop Passport</p>
              <p className="mt-1 text-caption text-muted">The farmer listed this crop without the season&apos;s records, so there is nothing to check.</p>
              <div className="mt-3">
                <Thumbs urls={l.photo_thumbs} size="size-20" />
              </div>
            </Card>
          )}
        </div>

        <aside className="order-1 space-y-4 lg:sticky lg:top-6 lg:order-2">
          {accepted && l.farmer_phone && (
            <div className="rounded-md border border-success/30 bg-success-bg p-5 text-success">
              <p className="text-caption font-semibold">The farmer accepted your offer</p>
              <a href={`tel:${l.farmer_phone}`} className="mt-2 flex items-center gap-2 font-display text-display font-bold tabular-nums hover:underline">
                <Phone className="size-6" aria-hidden /> {l.farmer_phone}
              </a>
              <p className="mt-2 text-caption">
                Call {l.farmer_name} to arrange pickup. {qty(accepted.quantity, l.unit)} at {rupees(accepted.price_per_unit)} per {l.unit}.
              </p>
            </div>
          )}

          <Card className="p-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-caption text-muted">Asking price</p>
              <p className="font-display text-h2 font-bold tabular-nums">
                {l.asking_price != null ? `${rupees(l.asking_price)} / ${l.unit}` : <span className="text-body font-medium text-muted">Open to offers</span>}
              </p>
            </div>
            <p className="mt-1 text-micro text-muted">
              {l.offers === 0 ? "No offers waiting" : `${l.offers} offer${l.offers === 1 ? "" : "s"} waiting`} · listed {day(l.created_at)}
            </p>
          </Card>

          {l.my_offers.length > 0 && <MyOffers listing={l} onChange={(d) => mutate(d, { revalidate: false })} />}

          {l.status === "open" && !l.my_offers.some((o) => o.status === "pending") && !accepted && (
            <OfferForm listing={l} onDone={(d) => mutate(d, { revalidate: false })} />
          )}
        </aside>
      </div>
    </>
  );
}

function Back() {
  return (
    <Link href="/vendor/buy" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
      <ArrowLeft className="size-4" aria-hidden /> Buy crops
    </Link>
  );
}

function MyOffers({ listing: l, onChange }: { listing: MarketDetail; onChange: (d: MarketDetail) => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function withdraw(publicId: string) {
    setBusy(publicId);
    setError("");
    try {
      onChange(await api<MarketDetail>(`/produce/offers/${publicId}/withdraw`, { method: "POST" }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't withdraw the offer.");
    } finally {
      setBusy("");
    }
  }

  return (
    <Card className="p-5">
      <h2 className="mb-3 font-semibold">Your offers</h2>
      {error && <Alert kind="error">{error}</Alert>}
      <ul className="divide-y divide-line">
        {l.my_offers.map((o) => {
          const s = OFFER_STATUS[o.status] ?? { label: o.status, tone: "neutral" as const };
          return (
            <li key={o.public_id} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-2">
                <div className="text-body">
                  <p className="font-medium tabular-nums">
                    {rupees(o.price_per_unit)} / {l.unit} · {qty(o.quantity, l.unit)}
                  </p>
                  <p className="text-micro text-muted">
                    {day(o.created_at)}
                    {o.pickup_on && (
                      <>
                        {" "}
                        · <CalendarDays className="inline size-3" aria-hidden /> pickup {day(o.pickup_on)}
                      </>
                    )}
                  </p>
                  {o.message && <p className="mt-1 text-caption text-muted">&ldquo;{o.message}&rdquo;</p>}
                </div>
                <Badge tone={s.tone}>{s.label}</Badge>
              </div>
              {o.status === "pending" && (
                <Button variant="secondary" className="mt-2 h-9 text-caption" loading={busy === o.public_id} onClick={() => withdraw(o.public_id)}>
                  Withdraw
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function OfferForm({ listing: l, onDone }: { listing: MarketDetail; onDone: (d: MarketDetail) => void }) {
  const [price, setPrice] = useState(l.asking_price != null ? String(l.asking_price) : "");
  const [quantity, setQuantity] = useState(String(l.quantity));
  const [pickup, setPickup] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const q = Number(quantity);
  const p = Number(price);
  const qtyError = quantity && (q <= 0 || q > l.quantity) ? `Up to ${qty(l.quantity, l.unit)}` : undefined;
  const today = new Date().toISOString().slice(0, 10);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const d = await api<MarketDetail>(`/produce/${l.public_id}/offers`, {
        body: { price_per_unit: p, quantity: q, pickup_on: pickup || null, message: message.trim() || null },
      });
      onDone(d);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't send the offer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <h2 className="mb-3 font-semibold">Make an offer</h2>
      <form onSubmit={submit} className="space-y-3">
        <Field
          label={`Price per ${l.unit} (₹)`}
          required
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))}
        />
        <Field
          label={`Quantity (${l.unit}${l.unit === "kg" ? "" : "s"})`}
          required
          inputMode="decimal"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value.replace(/[^\d.]/g, ""))}
          error={qtyError}
        />
        <Field label="Pickup date" optional type="date" min={today} value={pickup} onChange={(e) => setPickup(e.target.value)} />
        <TextAreaField label="Message to the farmer" optional rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
        {p > 0 && q > 0 && !qtyError && (
          <p className="rounded-sm bg-canvas px-3 py-2 text-caption">
            Total about <strong className="tabular-nums">{rupees(Math.round(p * q))}</strong>
          </p>
        )}
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" className="w-full" loading={busy} disabled={!(p > 0) || !(q > 0) || !!qtyError}>
          Send offer
        </Button>
        <p className="text-micro text-muted">The farmer sees your business name and district. Phone numbers are shared only if they accept.</p>
      </form>
    </Card>
  );
}

"use client";

import clsx from "clsx";
import { ArrowLeft, CalendarClock, CheckCircle2, Clock, Printer, Radio } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";

import { AdPreview } from "@/components/ad-preview";
import { TeluguFields } from "@/components/ad-telugu";
import { Checkout } from "@/components/checkout";
import { Alert, Badge, Button, Card, Logo, Spinner } from "@/components/ui";
import { api, ApiError, fetcher, type Schemas } from "@/lib/api";
import { type AdTelugu, fmtDate, fmtDateTime, inr, type Promotion, STATUS } from "@/lib/promotions";

export default function PromotionPage() {
  const { id } = useParams<{ id: string }>();
  const { data: p, error, mutate } = useSWR<Promotion>(`/promotions/${id}`, fetcher);
  const { data: vendor } = useSWR<Schemas["VendorOut"]>("/vendor", fetcher);
  const [paying, setPaying] = useState(false);
  const [problem, setProblem] = useState("");
  const router = useRouter();
  const [now] = useState(() => Date.now()); // when the page opened: enough for "days left" and the progress bar

  if (error) return <Alert kind="error">{error.message ?? "Couldn't load this promotion."}</Alert>;
  if (!p) return <Spinner />;

  async function cancel() {
    try {
      await api(`/promotions/${p!.id}/cancel`, { method: "POST" });
      router.push("/vendor/promote");
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't cancel.");
    }
  }

  const status = STATUS[p.status];
  const progress =
    p.status === "live" && p.starts_at && p.ends_at
      ? Math.max(2, Math.min(100, ((now - +new Date(p.starts_at)) * 100) / (+new Date(p.ends_at) - +new Date(p.starts_at))))
      : p.status === "ended"
        ? 100
        : 0;
  const daysLeft = p.ends_at ? Math.max(0, Math.ceil((+new Date(p.ends_at) - now) / 86_400_000)) : 0;

  return (
    <>
      <Link href="/vendor/promote" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink print:hidden">
        <ArrowLeft className="size-4" /> Promotions
      </Link>

      {/* Status */}
      <Card
        className={clsx(
          "mb-5 overflow-hidden p-0 print:hidden",
          p.status === "live" && "border-success/30",
          p.status === "pending_payment" && "border-warning/30",
        )}
      >
        <div className="flex flex-wrap items-center gap-4 p-5">
          <span
            className={clsx(
              "relative flex size-12 items-center justify-center rounded-full",
              p.status === "live" ? "bg-success-bg text-success" : p.status === "pending_payment" ? "bg-warning-bg text-warning" : "bg-canvas text-muted",
            )}
          >
            {p.status === "live" && <span className="pay-ping absolute inset-0 rounded-full bg-success-bg" />}
            {p.status === "live" ? (
              <Radio className="relative size-6" />
            ) : p.status === "scheduled" ? (
              <CalendarClock className="size-6" />
            ) : p.status === "pending_payment" ? (
              <Clock className="size-6" />
            ) : (
              <CheckCircle2 className="size-6" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold">{p.product_name}</h1>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted">
              {p.status === "live" && `Showing to farmers in ${p.district_names.join(", ")} · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left`}
              {p.status === "scheduled" && `Starts ${fmtDateTime(p.starts_at)}`}
              {p.status === "ended" && `Ran ${fmtDate(p.starts_at)} – ${fmtDate(p.ends_at)}`}
              {p.status === "pending_payment" && "Pay to put this ad in the farmer app"}
              {p.status === "cancelled" && "Cancelled before payment"}
              {p.status === "removed" && `Taken down by Annadata on ${fmtDate(p.removed_at)}`}
            </p>
          </div>
          {p.status === "pending_payment" && (
            <div className="flex gap-2">
              <Button variant="ghost" onClick={cancel}>
                Cancel
              </Button>
              <Button onClick={() => setPaying(true)}>Pay {inr(p.total_paise)}</Button>
            </div>
          )}
        </div>
        {(p.status === "live" || p.status === "ended") && (
          <div className="h-1.5 bg-canvas">
            <div className="h-full bg-success transition-[width] duration-700" style={{ width: `${progress}%` }} />
          </div>
        )}
      </Card>

      {p.status === "removed" && (
        <div className="mb-5 print:hidden">
          <Alert kind="error">
            Annadata took this ad down: {p.removed_reason}. Contact Annadata support if you have questions about it or your payment.
          </Alert>
        </div>
      )}
      {p.showing_reason && (
        <div className="mb-5 print:hidden">
          <Alert kind="warning">
            Farmers can&apos;t see this ad right now: {p.showing_reason}. It shows again by itself once that&apos;s fixed. The paid time
            keeps running.
          </Alert>
        </div>
      )}
      {problem && (
        <div className="mb-5">
          <Alert kind="error">{problem}</Alert>
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-5 print:hidden">
          <Card className="p-5">
            <p className="mb-3 text-micro font-semibold uppercase tracking-wider text-muted">The ad farmers see</p>
            <div className="max-w-md">
              <AdPreview
                title={p.brand ? `${p.product_name} · ${p.brand}` : p.product_name}
                vendorName={vendor?.trade_name ?? ""}
                imageUrl={p.image_url}
                price={p.offer_price_paise ?? p.price_paise}
                mrp={p.mrp_paise}
                pack={p.pack_label}
                tag={p.tag}
                headline={p.headline}
              />
            </div>
          </Card>
          <Card className="p-5">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <Detail label="Placement" value={p.placement_name} />
              <Detail label="Plan" value={`${p.plan_name} × ${p.quantity} (${p.days} days)`} />
              <Detail label="Districts" value={p.district_names.join(", ")} />
              <Detail label="Ad type" value={p.tag_name} />
              <Detail label="Pack" value={p.pack_label} />
              <Detail
                label="Price on the ad"
                value={
                  <>
                    {inr(p.offer_price_paise ?? p.price_paise)}
                    {p.mrp_paise && p.mrp_paise > (p.offer_price_paise ?? p.price_paise) ? (
                      <span className="ml-1.5 text-muted line-through">{inr(p.mrp_paise)}</span>
                    ) : null}
                    {p.discount_percent ? <span className="ml-1.5 text-success">{p.discount_percent}% off</span> : null}
                  </>
                }
              />
              {p.starts_at && <Detail label="Starts" value={fmtDateTime(p.starts_at)} />}
              {p.ends_at && <Detail label="Ends" value={fmtDateTime(p.ends_at)} />}
            </dl>
          </Card>
          {p.status !== "cancelled" && p.status !== "removed" && (
            <TeluguCard p={p} shopName={vendor?.trade_name} onSaved={(next) => mutate(next, { revalidate: false })} />
          )}
        </div>

        {/* Receipt */}
        <Card className="p-0 print:border-0 print:shadow-none">
          <div className="flex items-center justify-between border-b border-dashed border-line p-5">
            <Logo />
            <div className="text-right">
              <p className="text-micro uppercase tracking-wider text-muted">{p.payment ? "Payment receipt" : "Order summary"}</p>
              {p.payment && <p className="font-mono text-micro">{p.payment.receipt_no}</p>}
            </div>
          </div>
          <dl className="space-y-2 p-5 text-sm">
            <Line label="Promotion" value={p.product_name} />
            <Line label="Placement" value={p.placement_name} />
            <Line label="Duration" value={`${p.days} days × ${p.district_codes.length} district${p.district_codes.length > 1 ? "s" : ""}`} />
            <div className="my-2 border-t border-line" />
            <Line label="Subtotal" value={inr(p.subtotal_paise)} />
            {p.discount_paise > 0 && <Line label="Both placements discount" value={`−${inr(p.discount_paise)}`} />}
            <Line label="GST (18%)" value={inr(p.gst_paise)} />
            <div className="flex items-baseline justify-between border-t border-line pt-2">
              <dt className="font-semibold">{p.payment ? "Total paid" : "Total"}</dt>
              <dd className="text-lg font-bold tabular-nums">{inr(p.total_paise)}</dd>
            </div>
            {p.payment && (
              <>
                <div className="my-2 border-t border-dashed border-line" />
                <Line label="Paid with" value={`${p.payment.method_name} · ${p.payment.method_detail}`} />
                <Line label="Payment ID" value={<span className="font-mono text-micro">{p.payment.gateway_payment_id}</span>} />
                <Line label="Order ID" value={<span className="font-mono text-micro">{p.payment.gateway_order_id}</span>} />
                <Line label="Paid on" value={fmtDateTime(p.payment.paid_at)} />
                {p.payment.paid_by_name && <Line label="Paid by" value={p.payment.paid_by_name} />}
                <p className="flex items-center gap-1.5 pt-2 text-micro font-medium text-success">
                  <CheckCircle2 className="size-4" /> Payment successful
                </p>
              </>
            )}
          </dl>
          {p.payment && (
            <div className="border-t border-line p-3 print:hidden">
              <Button variant="secondary" className="w-full" onClick={() => window.print()}>
                <Printer className="size-4" /> Print receipt
              </Button>
            </div>
          )}
        </Card>
      </div>

      <Checkout
        promotion={p}
        open={paying}
        onClose={() => setPaying(false)}
        onPaid={(paid) => {
          setPaying(false);
          mutate(paid, { revalidate: false });
        }}
      />
    </>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-micro text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  );
}

function Line({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}

/** The ad's words in Telugu: what Telugu-reading farmers see, and the vendor's corrections. */
function TeluguCard({ p, shopName, onSaved }: { p: Promotion; shopName?: string; onSaved: (p: Promotion) => void }) {
  const typed = (key: keyof AdTelugu) => (p.telugu_typed.includes(key) ? p.telugu[key] : undefined);
  const [value, setValue] = useState<AdTelugu>(() => ({
    vendor_name: typed("vendor_name"),
    brand: typed("brand"),
    unit: typed("unit"),
    headline: typed("headline"),
  }));
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  // The automatic translations, shown as placeholders under the vendor's own words.
  const auto: AdTelugu = Object.fromEntries(
    (Object.entries(p.telugu) as [keyof AdTelugu, string][]).filter(([k]) => !p.telugu_typed.includes(k)),
  );

  async function save() {
    setSaving(true);
    setNote(null);
    try {
      const next = await api<Promotion>(`/promotions/${p.id}/telugu`, { method: "PUT", body: value });
      onSaved(next);
      setNote({ kind: "success", text: "Saved. Telugu farmers see it on their next refresh." });
    } catch (err) {
      setNote({ kind: "error", text: err instanceof ApiError ? err.message : "Couldn't reach the server." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-5">
      <p className="text-micro font-semibold uppercase tracking-wider text-muted">In Telugu</p>
      <p className="mb-3 mt-1 text-sm text-muted">
        Farmers who use the app in Telugu see these words. Empty boxes use the automatic translation shown in grey.
      </p>
      {p.telugu.title ? (
        <p className="mb-3 text-sm">
          <span className="text-muted">Product name: </span>
          <span lang="te">{p.telugu.title}</span>
        </p>
      ) : null}
      <TeluguFields
        value={value}
        onChange={setValue}
        auto={auto}
        english={{
          vendor_name: shopName,
          brand: p.brand ?? undefined,
          unit: p.pack_label,
          headline: p.headline ?? undefined,
        }}
      />
      {note && (
        <div className="mt-3">
          <Alert kind={note.kind}>{note.text}</Alert>
        </div>
      )}
      <div className="mt-3">
        <Button type="button" variant="secondary" loading={saving} onClick={save}>
          Save Telugu
        </Button>
      </div>
    </Card>
  );
}

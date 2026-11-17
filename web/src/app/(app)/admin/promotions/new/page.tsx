"use client";

import { ArrowLeft, Gift, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";

import { AdBuilder, type AdReady } from "@/components/ad-builder";
import { Alert, Button, Card, Field, PageTitle, SelectField, Spinner } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import { type AdminPromotion, type AdVendor, inr, type PromoteOptions, type PromotionSummary } from "@/lib/promotions";

/** AgriMart's team makes an ad for a vendor. It goes live after a second admin approves it and the payment is in. */
export default function NewAdPage() {
  const router = useRouter();
  const { data: vendors, error } = useSWR<AdVendor[]>("/admin/promotions/vendors", fetcher);
  const { data: summary } = useSWR<PromotionSummary>("/admin/promotions/summary", fetcher);
  const [vendorId, setVendorId] = useState("");
  const { data: options, error: optionsError } = useSWR<PromoteOptions>(
    vendorId ? `/admin/promotions/options?vendor_id=${encodeURIComponent(vendorId)}` : null,
    fetcher,
  );
  const [free, setFree] = useState(false);
  const [freeReason, setFreeReason] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);

  async function create(ready: NonNullable<AdReady>) {
    setProblem("");
    setSaving(true);
    try {
      await api<AdminPromotion>("/admin/promotions", {
        body: { ...ready.body, vendor_id: vendorId, complimentary_reason: free ? freeReason.trim() : null },
      });
      router.push("/admin/promotions?state=in_review");
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't reach the server.");
      setSaving(false);
    }
  }

  const approval = summary?.two_person_approval === false ? "An admin approves it" : "Another admin approves it";
  const submit = (ready: AdReady) => {
    const blocked = !ready || (free && freeReason.trim().length < 3);
    return (
      <>
        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-lg border border-line p-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={free} onChange={(e) => setFree(e.target.checked)} />
          <span>
            <span className="flex items-center gap-1.5 font-medium">
              <Gift className="size-4 text-brand-700" aria-hidden /> Free ad
            </span>
            <span className="text-micro text-muted">No payment: it starts as soon as it&apos;s approved.</span>
          </span>
        </label>
        {free && (
          <div className="mt-3">
            <Field
              label="Why is it free?"
              required
              maxLength={300}
              value={freeReason}
              onChange={(e) => setFreeReason(e.target.value)}
              placeholder="e.g. Launch partner, first month"
            />
          </div>
        )}
        {problem && (
          <div className="mt-3">
            <Alert kind="error">{problem}</Alert>
          </div>
        )}
        <Button className="mt-4 h-12 w-full text-base" disabled={blocked} loading={saving} onClick={() => ready && create(ready)}>
          {ready && !free ? `Send for approval · ${inr(ready.quote.total_paise)}` : "Send for approval"}
        </Button>
        <p className="mt-2 flex items-start justify-center gap-1 text-center text-micro text-muted">
          <ShieldCheck className="mt-px size-3.5 shrink-0" />
          {free ? `${approval}, then it goes live.` : `${approval}. Record the payment and it goes live.`}
        </p>
      </>
    );
  };

  return (
    <>
      <Link href="/admin/promotions" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Promotions
      </Link>
      <PageTitle title="New ad" subtitle="Make an ad for a vendor. The price comes from the rate card." />

      {error && <Alert kind="error">{error.message ?? "Couldn't load the vendors."}</Alert>}
      {!vendors && !error && <Spinner />}
      {vendors && (
        <Card className="mb-5 p-5">
          {vendors.length === 0 ? (
            <p className="text-sm text-muted">No approved vendors yet.</p>
          ) : (
            <SelectField
              label="Vendor"
              required
              className="max-w-md"
              value={vendorId}
              onChange={(e) => {
                setVendorId(e.target.value);
                setProblem("");
              }}
              placeholder="Choose the vendor"
              options={vendors.map((v) => ({
                value: v.id,
                label: [v.name, v.district, v.phone].filter(Boolean).join(" · "),
              }))}
            />
          )}
        </Card>
      )}

      {optionsError && <Alert kind="error">{optionsError.message ?? "Couldn't load this vendor's products."}</Alert>}
      {vendorId && !options && !optionsError && <Spinner />}
      {/* A new vendor starts a fresh form */}
      {options && <AdBuilder key={vendorId} options={options} quotePath="/admin/promotions/quote" action={submit} />}
    </>
  );
}

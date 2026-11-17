"use client";

import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSWR from "swr";

import { AdBuilder, type AdReady } from "@/components/ad-builder";
import { Checkout } from "@/components/checkout";
import { Alert, Button, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import { inr, type AdBody, type Promotion, type PromoteOptions } from "@/lib/promotions";

export default function NewPromotionPage() {
  return (
    <Suspense>
      <Builder />
    </Suspense>
  );
}

function Builder() {
  const router = useRouter();
  const preselect = useSearchParams().get("listing");
  const { data: options, error } = useSWR<PromoteOptions>("/promotions/options", fetcher);
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const [unpaid, setUnpaid] = useState<{ sig: string; promotion: Promotion } | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  if (error instanceof ApiError && (error.code === "vendor_not_approved" || error.code === "not_a_vendor")) {
    return (
      <>
        <PageTitle title="Promote a product" />
        <Alert kind="info">You can promote your products once AgriMart approves your application.</Alert>
      </>
    );
  }
  if (error) return <Alert kind="error">{error.message ?? "Couldn't load."}</Alert>;
  if (!options) return <Spinner />;

  async function pay(body: AdBody) {
    setProblem("");
    const sig = JSON.stringify(body);
    // Closed the payment window and paying again with nothing changed: same unpaid promotion.
    if (unpaid?.sig === sig) {
      setCheckoutOpen(true);
      return;
    }
    setSaving(true);
    try {
      const created = await api<Promotion>("/promotions", { body });
      // Something changed: the older unpaid one is no longer wanted.
      if (unpaid) api(`/promotions/${unpaid.promotion.id}/cancel`, { method: "POST" }).catch(() => undefined);
      setUnpaid({ sig, promotion: created });
      setCheckoutOpen(true);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setSaving(false);
    }
  }

  const payButton = (ready: AdReady) => (
    <>
      {problem && (
        <div className="mt-3">
          <Alert kind="error">{problem}</Alert>
        </div>
      )}
      <Button className="mt-4 h-12 w-full text-base" disabled={!ready} loading={saving} onClick={() => ready && pay(ready.body)}>
        {ready ? `Pay ${inr(ready.quote.total_paise)}` : "Pay"}
      </Button>
      <p className="mt-2 flex items-center justify-center gap-1 text-micro text-muted">
        <ShieldCheck className="size-3.5" /> Goes live right after payment, no approval wait
      </p>
    </>
  );

  return (
    <>
      <Link href="/vendor/promote" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Promotions
      </Link>
      <PageTitle title="Promote a product" subtitle="Your ad goes live in the farmer app as soon as the payment is done" />
      <AdBuilder
        options={options}
        quotePath="/promotions/quote"
        preselect={preselect}
        addListingHref="/vendor/listings/new"
        action={payButton}
      />
      <Checkout
        promotion={unpaid?.promotion ?? null}
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        onPaid={(paid) => router.push(`/vendor/promote/${paid.id}`)}
      />
    </>
  );
}

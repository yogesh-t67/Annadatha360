"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import useSWR from "swr";

import { PassportView } from "@/components/passport-view";
import { Thumbs } from "@/components/produce-ui";
import { Alert, Badge, Card, PageTitle, Spinner } from "@/components/ui";
import { fetcher } from "@/lib/api";
import { type AdminListing, day, LISTING_STATUS, type MarketDetail, placeText, qty, rupees } from "@/lib/passport";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 text-body">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/** One crop for sale, as Annadata staff see it: the listing, its offers and the Crop Passport buyers see. */
export default function AdminCropListingPage() {
  const { id } = useParams<{ id: string }>();
  const { data: l, error } = useSWR<MarketDetail>(`/admin/produce/${id}`, fetcher);
  // The detail doesn't carry the farmer's id or the agreed buyer; the market list does.
  const { data: rows } = useSWR<AdminListing[]>("/admin/produce?status=all", fetcher);
  const row = rows?.find((r) => r.public_id === id);

  if (error) return <Alert kind="error">{error.message ?? "Couldn't load this listing."}</Alert>;
  if (!l) return <Spinner />;
  const s = LISTING_STATUS[l.status] ?? { label: l.status, tone: "neutral" as const };

  return (
    <>
      <Link href="/admin/produce" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Crop market
      </Link>
      <PageTitle
        title={`${l.crop?.name ?? "Crop"} · ${qty(l.quantity, l.unit)}`}
        subtitle={`Listed ${day(l.created_at)}`}
        actions={<Badge tone={s.tone}>{s.label}</Badge>}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="order-2 lg:order-1">
          {l.passport ? (
            <PassportView passport={l.passport} />
          ) : (
            <Card>
              <p className="font-medium">No Crop Passport</p>
              <p className="mt-1 text-caption text-muted">Listed without a season, so buyers see no records.</p>
              <div className="mt-3">
                <Thumbs urls={l.photo_thumbs} size="size-20" />
              </div>
            </Card>
          )}
        </div>
        <aside className="order-1 lg:order-2">
          <Card className="p-5">
            <dl className="divide-y divide-line">
              <Row label="Farmer">
                {row ? (
                  <Link href={`/admin/farmers/${row.farmer_id}`} className="text-brand-700 hover:underline">
                    {l.farmer_name}
                  </Link>
                ) : (
                  l.farmer_name
                )}
              </Row>
              <Row label="Place">{placeText(l.place) || "—"}</Row>
              <Row label="Ready">{day(l.ready_on)}</Row>
              <Row label="Asking price">{l.asking_price != null ? `${rupees(l.asking_price)} / ${l.unit}` : "Open to offers"}</Row>
              <Row label="Offers waiting">{l.offers}</Row>
              {row && <Row label="Offers in all">{row.offers_total}</Row>}
              {row?.accepted_buyer && <Row label="Sold to">{row.accepted_buyer}</Row>}
            </dl>
            {l.notes && <p className="mt-3 rounded-sm bg-canvas px-3 py-2 text-caption">{l.notes}</p>}
          </Card>
        </aside>
      </div>
    </>
  );
}

"use client";

import { ChevronRight, Wheat } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";

import { SafetyBadges } from "@/components/passport-view";
import { Alert, Badge, Card, EmptyState, PageTitle, Spinner, Tabs } from "@/components/ui";
import { fetcher } from "@/lib/api";
import { type AdminListing, day, LISTING_STATUS, placeText, qty, rupees } from "@/lib/passport";

type Status = "open" | "agreed" | "closed" | "all";

/** Crops farmers put up for sale, the offers buyers made, and who agreed with whom. */
export default function CropMarketPage() {
  const [status, setStatus] = useState<Status>("open");
  const { data: rows, error } = useSWR<AdminListing[]>(`/admin/produce?status=${status}`, fetcher, { keepPreviousData: true });

  return (
    <>
      <PageTitle title="Crop market" subtitle="Crops farmers are selling to buyers, with each crop's passport" />

      <div className="mb-4">
        <Tabs<Status>
          label="Status"
          value={status}
          onChange={setStatus}
          tabs={[
            { value: "open", label: "For sale" },
            { value: "agreed", label: "Agreed" },
            { value: "closed", label: "Closed" },
            { value: "all", label: "All" },
          ]}
        />
      </div>

      {error && <Alert kind="error">{error.message ?? "Couldn't load the market."}</Alert>}
      {!rows && !error && <Spinner />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Wheat} title="Nothing here">
          Crops appear here when farmers put them up for sale in the app.
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-left text-body">
              <thead className="border-b border-line bg-canvas text-micro uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Crop</th>
                  <th className="px-4 py-2.5 font-semibold">Farmer</th>
                  <th className="px-4 py-2.5 font-semibold">Safety</th>
                  <th className="px-4 py-2.5 font-semibold">Offers</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((l) => {
                  const s = LISTING_STATUS[l.status] ?? { label: l.status, tone: "neutral" as const };
                  return (
                    <tr key={l.public_id} className="align-top hover:bg-canvas">
                      <td className="px-4 py-3">
                        <Link href={`/admin/produce/${l.public_id}`} className="font-medium hover:text-brand-700 hover:underline">
                          {l.crop?.name ?? "Crop"}
                        </Link>
                        <p className="text-caption text-muted">
                          {qty(l.quantity, l.unit)}
                          {l.asking_price != null && ` · ${rupees(l.asking_price)}/${l.unit}`}
                        </p>
                        <p className="text-micro text-muted">Ready {day(l.ready_on)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Link href={`/admin/farmers/${l.farmer_id}`} className="text-brand-700 hover:underline">
                          {l.farmer_name}
                        </Link>
                        <p className="text-caption text-muted">{placeText(l.place) || "—"}</p>
                      </td>
                      <td className="max-w-[18rem] px-4 py-3">
                        <SafetyBadges safety={l.safety} compact />
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {l.offers_total}
                        {l.offers > 0 && <p className="text-micro text-muted">{l.offers} waiting</p>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={s.tone}>{s.label}</Badge>
                        {l.accepted_buyer && <p className="mt-1 text-caption">{l.accepted_buyer}</p>}
                      </td>
                      <td className="px-2 py-3">
                        <Link href={`/admin/produce/${l.public_id}`} aria-label="Open">
                          <ChevronRight className="size-4 text-muted" aria-hidden />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

"use client";

import { HandCoins, Wheat } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR from "swr";

import { ListingCard, NotABuyer } from "@/components/produce-ui";
import { Alert, EmptyState, PageTitle, SelectField, Spinner, Tabs } from "@/components/ui";
import { ApiError, fetcher } from "@/lib/api";
import type { MarketListing } from "@/lib/passport";

type Tab = "market" | "offers";

/** Crops farmers are selling now, with their Crop Passport's safety checks; and the crops you made offers on. */
export default function BuyCropsPage() {
  const [tab, setTab] = useState<Tab>("market");
  const [crop, setCrop] = useState("");
  const [district, setDistrict] = useState("");
  const [safeOnly, setSafeOnly] = useState(false);

  const params = new URLSearchParams();
  if (crop) params.set("crop", crop);
  if (district) params.set("district", district);
  if (safeOnly) params.set("safe_only", "true");
  const qs = params.toString();

  // Every open listing, unfiltered, gives the crop and district choices.
  const { data: all, error: allError } = useSWR<MarketListing[]>("/produce", fetcher);
  const { data: list, error } = useSWR<MarketListing[]>(qs ? `/produce?${qs}` : "/produce", fetcher, { keepPreviousData: true });
  const { data: mine, error: mineError } = useSWR<MarketListing[]>(tab === "offers" ? "/produce/offers" : null, fetcher);

  const choices = useMemo(() => {
    const crops = new Map<string, string>();
    const districts = new Set<string>();
    for (const l of all ?? []) {
      if (l.crop) crops.set(l.crop.code, l.crop.name);
      if (l.place.district) districts.add(l.place.district);
    }
    return {
      crops: [...crops].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
      districts: [...districts].sort().map((d) => ({ value: d, label: d })),
    };
  }, [all]);

  const firstError = allError ?? error ?? mineError;
  if (firstError instanceof ApiError && firstError.code === "not_a_buyer") {
    return (
      <>
        <PageTitle title="Buy crops" />
        <NotABuyer />
      </>
    );
  }

  return (
    <>
      <PageTitle title="Buy crops" subtitle="Crops farmers are selling, with how each crop was grown" />

      <div className="mb-4">
        <Tabs<Tab>
          label="Buy crops"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "market", label: "For sale", count: all?.length },
            { value: "offers", label: "My offers", count: mine?.length },
          ]}
        />
      </div>

      {tab === "market" ? (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <SelectField
              label="Crop"
              className="w-full sm:w-48 [&_label]:sr-only"
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              placeholder="All crops"
              options={choices.crops}
            />
            <SelectField
              label="District"
              className="w-full sm:w-48 [&_label]:sr-only"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder="All districts"
              options={choices.districts}
            />
            <label className="flex h-11 cursor-pointer items-center gap-2 rounded-sm border border-line bg-surface px-3 text-body">
              <input type="checkbox" className="size-4 accent-brand-600" checked={safeOnly} onChange={(e) => setSafeOnly(e.target.checked)} />
              Safe crops only
            </label>
          </div>

          {error && <Alert kind="error">{error.message ?? "Couldn't load crops for sale."}</Alert>}
          {!list && !error && <Spinner />}
          {list && list.length === 0 && (
            <EmptyState icon={Wheat} title="No crops here right now">
              {crop || district || safeOnly ? "Try other filters." : "Crops appear here when farmers put them up for sale in the app."}
            </EmptyState>
          )}
          {list && list.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((l) => (
                <ListingCard key={l.public_id} l={l} href={`/vendor/buy/${l.public_id}`} />
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {mineError && <Alert kind="error">{mineError.message ?? "Couldn't load your offers."}</Alert>}
          {!mine && !mineError && <Spinner />}
          {mine && mine.length === 0 && (
            <EmptyState icon={HandCoins} title="No offers yet">
              Open a crop that&apos;s for sale and make the farmer an offer.
            </EmptyState>
          )}
          {mine && mine.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {mine.map((l) => (
                <ListingCard key={l.public_id} l={l} href={`/vendor/buy/${l.public_id}`} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

"use client";

import { Suspense } from "react";
import useSWR from "swr";

import { Alert, Badge, PageTitle, Spinner } from "@/components/ui";
import { fetcher } from "@/lib/api";
import { STATUS_LABELS, type Vendor, type VendorOptions } from "@/lib/vendor";

import { ApplicationSummary } from "./summary";
import { Wizard } from "./wizard";

export default function ApplicationPage() {
  return (
    <Suspense>
      <Application />
    </Suspense>
  );
}

function Application() {
  const { data: vendor, error, mutate } = useSWR<Vendor>("/vendor", fetcher);
  const { data: options } = useSWR<VendorOptions>("/vendor-options", fetcher, { revalidateOnFocus: false });

  if (error) return <Alert kind="error">{error.message ?? "Couldn't load your application."}</Alert>;
  if (!vendor || !options) return <Spinner />;

  const status = STATUS_LABELS[vendor.status] ?? { label: vendor.status, tone: "neutral" as const };
  const onSaved = (v: Vendor) => mutate(v, { revalidate: false });

  return (
    <>
      <PageTitle
        title={vendor.editable ? "Your application" : "Business profile"}
        subtitle={vendor.trade_name}
        actions={<Badge tone={status.tone}>{status.label}</Badge>}
      />
      {vendor.editable ? (
        <Wizard vendor={vendor} options={options} onSaved={onSaved} />
      ) : (
        <ApplicationSummary vendor={vendor} options={options} onSaved={onSaved} />
      )}
    </>
  );
}

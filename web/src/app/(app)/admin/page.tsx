"use client";

import { CircleSlash, ClipboardCheck, FileClock, FilePen, PackagePlus, RefreshCw, Store, TimerOff } from "lucide-react";
import useSWR from "swr";

import { can, useMe } from "@/components/app-shell";
import { PageTitle, StatCard } from "@/components/ui";
import { fetcher } from "@/lib/api";

export default function AdminHome() {
  const me = useMe();
  const { data: counts } = useSWR<Record<string, number>>(can(me, "vendors.view") ? "/admin/vendors/counts" : null, fetcher);
  const waiting = counts ? counts.submitted + counts.under_review : undefined;
  const { data: licences } = useSWR<{ renewals_to_check: number; offerings_to_check: number; expiring_30_days: number; expired: number }>(
    can(me, "vendors.view") ? "/admin/licences/summary" : null,
    fetcher,
  );

  return (
    <>
      <PageTitle title={`Welcome, ${me.full_name.split(" ")[0]}`} subtitle="Annadata 360 admin panel" />
      {can(me, "vendors.view") && (
        <section aria-labelledby="vendors-heading">
          <h2 id="vendors-heading" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
            Vendors
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={ClipboardCheck} label="Waiting for review" value={waiting ?? "–"} tone={waiting ? "warning" : "brand"} note={waiting ? "Applications to check" : "All caught up"} href="/admin/vendors" />
            <StatCard icon={Store} label="Approved" value={counts?.approved ?? "–"} note="Live on Annadata 360" href="/admin/vendors" />
            <StatCard icon={FilePen} tone="neutral" label="Drafts" value={counts?.draft ?? "–"} note="Not submitted yet" href="/admin/vendors" />
            <StatCard icon={CircleSlash} tone={counts?.suspended ? "danger" : "neutral"} label="Suspended" value={counts?.suspended ?? "–"} note="Hidden from farmers" href="/admin/vendors" />
          </div>
        </section>
      )}
      {can(me, "vendors.view") && (
        <section aria-labelledby="licences-heading" className="mt-8">
          <h2 id="licences-heading" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
            Licences
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={PackagePlus}
              tone={licences?.offerings_to_check ? "warning" : "brand"}
              label="New offerings to check"
              value={licences?.offerings_to_check ?? "–"}
              note="Vendors asking to sell more"
              href="/admin/vendors#requests"
            />
            <StatCard icon={RefreshCw} tone={licences?.renewals_to_check ? "warning" : "brand"} label="Renewals to check" value={licences?.renewals_to_check ?? "–"} href="/admin/licences" />
            <StatCard icon={FileClock} tone="info" label="Expiring in 30 days" value={licences?.expiring_30_days ?? "–"} href="/admin/licences" />
            <StatCard icon={TimerOff} tone={licences?.expired ? "danger" : "neutral"} label="Expired" value={licences?.expired ?? "–"} note="Their listings are hidden" href="/admin/licences" />
          </div>
        </section>
      )}
    </>
  );
}

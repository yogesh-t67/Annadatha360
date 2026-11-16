"use client";

import { useState } from "react";
import useSWRInfinite from "swr/infinite";

import { Alert, Button, Card, PageTitle, SelectField, Spinner } from "@/components/ui";
import { fetcher, type Schemas } from "@/lib/api";
import { ACTION_LABELS } from "@/lib/audit";

type Entry = Schemas["AuditEntry"];

const PAGE = 100;
const AREAS = [
  { value: "erp.", label: "Everything in the ERP" },
  { value: "erp.login", label: "Logins" },
  { value: "erp.user", label: "Staff users" },
  { value: "erp.vendor", label: "Vendors (applications, decisions, team)" },
  { value: "erp.licence", label: "Licence renewals" },
  { value: "erp.catalog", label: "Products" },
  { value: "erp.document", label: "Documents (uploads and views)" },
  { value: "erp.password", label: "Passwords" },
  { value: "", label: "Everything (including the farmer app admin)" },
];

export default function AuditPage() {
  const [area, setArea] = useState("erp.");
  const { data, error, size, setSize, isValidating } = useSWRInfinite<Entry[]>(
    (index, previous: Entry[] | null) => {
      if (previous && previous.length < PAGE) return null; // reached the oldest entry
      const params = new URLSearchParams({ limit: String(PAGE) });
      if (area) params.set("action", area);
      if (previous?.length) params.set("before_id", String(previous[previous.length - 1].id));
      return `/audit?${params}`;
    },
    fetcher,
    { revalidateFirstPage: false },
  );
  const entries = data?.flat() ?? [];
  const more = data && data[data.length - 1]?.length === PAGE;

  return (
    <>
      <PageTitle title="Audit log" subtitle="Who did what, and when. Entries can't be changed or deleted." />
      <div className="mb-4 max-w-sm">
        <SelectField label="Show" className="[&_label]:sr-only" value={area} onChange={(e) => setArea(e.target.value)} options={AREAS} />
      </div>
      {error && <Alert kind="error">{error.message ?? "Couldn't load the audit log."}</Alert>}
      {!data && !error && <Spinner />}
      {data && entries.length === 0 && (
        <Card>
          <p className="text-sm text-muted">No entries.</p>
        </Card>
      )}
      {entries.length > 0 && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-canvas text-micro uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">When</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Who</th>
                <th scope="col" className="px-4 py-2.5 font-medium">What</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Details</th>
                <th scope="col" className="px-4 py-2.5 font-medium">From</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {entries.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted">
                    {new Date(e.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", second: "2-digit" })}
                  </td>
                  <td className="px-4 py-2.5">{e.actor_email ?? (e.staff_farmer_id ? `App staff #${e.staff_farmer_id}` : <span className="text-muted">System</span>)}</td>
                  <td className="px-4 py-2.5">
                    {ACTION_LABELS[e.action] ?? e.action}
                    <span className="block text-micro text-muted">
                      {e.target_type.replaceAll("_", " ")}
                      {e.target_id != null && ` #${e.target_id}`}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-micro text-muted">
                    {Object.entries(e.detail)
                      .map(([k, v]) => `${k.replaceAll("_", " ")}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
                      .join(" · ")}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-micro text-muted">{e.ip ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {more && (
        <div className="mt-4">
          <Button variant="secondary" loading={isValidating} onClick={() => setSize(size + 1)}>
            Load older entries
          </Button>
        </div>
      )}
    </>
  );
}

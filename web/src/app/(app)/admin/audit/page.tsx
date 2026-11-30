"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import useSWRInfinite from "swr/infinite";

import { Alert, Button, Card, Field, PageTitle, SelectField, Spinner } from "@/components/ui";
import { fetcher, type Schemas } from "@/lib/api";
import { ACTION_LABELS } from "@/lib/audit";

type Entry = Schemas["AuditEntry"] & { farmer_id?: number | null };

const PAGE = 100;
// "*" = every action: each change and each look at sensitive data (one entry per request), plus the named events.
const AREAS = [
  { value: "*", label: "Every action (all changes and sensitive views)" },
  { value: "erp.", label: "Named ERP events only" },
  { value: "erp.login", label: "Logins" },
  { value: "erp.user", label: "Staff users and roles" },
  { value: "erp.vendor", label: "Vendors (applications, decisions, team)" },
  { value: "erp.licence", label: "Licence renewals" },
  { value: "erp.catalog", label: "Products" },
  { value: "erp.promotion", label: "Ads" },
  { value: "erp.document", label: "Documents (uploads and views)" },
  { value: "erp.password", label: "Passwords" },
  { value: "erp.farmer", label: "Farmers (admin)" },
];

function filterParams(area: string, actor: string, since: string, until: string): URLSearchParams {
  const params = new URLSearchParams();
  if (area === "*") params.set("requests", "true");
  else {
    params.set("action", area);
    params.set("requests", "false");
  }
  if (actor.trim()) params.set("actor", actor.trim());
  if (since) params.set("since", since);
  if (until) params.set("until", until);
  return params;
}

function who(e: Entry) {
  if (e.actor_email) return e.actor_email;
  if (e.farmer_id) return `Farmer #${e.farmer_id}`;
  if (e.staff_farmer_id) return `App staff #${e.staff_farmer_id}`;
  return <span className="text-muted">System / not logged in</span>;
}

function details(e: Entry): string {
  return Object.entries(e.detail)
    .filter(([k]) => k !== "route" && k !== "farmer_id")
    .map(([k, v]) => `${k.replaceAll("_", " ")}: ${typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

export default function AuditPage() {
  const [area, setArea] = useState("*");
  const [actor, setActor] = useState("");
  const [since, setSince] = useState("");
  const [until, setUntil] = useState("");
  const filters = filterParams(area, actor, since, until);

  const { data, error, size, setSize, isValidating } = useSWRInfinite<Entry[]>(
    (index, previous: Entry[] | null) => {
      if (previous && previous.length < PAGE) return null; // reached the oldest entry
      const params = new URLSearchParams(filters);
      params.set("limit", String(PAGE));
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
      <PageTitle
        title="Audit log"
        subtitle="Every change and every look at sensitive data: who, what, when and from where. Entries can't be changed or deleted."
        actions={
          <a
            href={`/api/erp/audit/export?${filters}`}
            download
            className="inline-flex h-10 items-center gap-2 rounded-md border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-canvas"
          >
            <Download className="size-4" /> Export to Excel
          </a>
        }
      />
      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SelectField label="Show" value={area} onChange={(e) => setArea(e.target.value)} options={AREAS} />
          <Field label="Who (email contains)" value={actor} onChange={(e) => setActor(e.target.value)} placeholder="e.g. vendor@" />
          <Field label="From" type="date" value={since} onChange={(e) => setSince(e.target.value)} />
          <Field label="To" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </div>
      </Card>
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
                  <td className="px-4 py-2.5">{who(e)}</td>
                  <td className="px-4 py-2.5">
                    {e.target_type === "request" ? (
                      <span className="font-mono text-micro">{e.action}</span>
                    ) : (
                      <>
                        {ACTION_LABELS[e.action] ?? e.action}
                        <span className="block text-micro text-muted">
                          {e.target_type.replaceAll("_", " ")}
                          {e.target_id != null && ` #${e.target_id}`}
                        </span>
                      </>
                    )}
                  </td>
                  <td className="max-w-xl break-words px-4 py-2.5 text-micro text-muted">{details(e)}</td>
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

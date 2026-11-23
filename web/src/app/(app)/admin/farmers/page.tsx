"use client";

import { Ban, ChevronRight, Search, Sprout, UserPlus, Users, Activity } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";

import { Alert, Badge, Button, Card, EmptyState, PageTitle, SelectField, Spinner, StatCard, Tabs } from "@/components/ui";
import { fetcher } from "@/lib/api";
import { ago, type Count, type FarmerPage, type FarmerStats, LANGUAGE_NAMES } from "@/lib/farmers";

const PAGE = 50;
type Status = "all" | "active" | "blocked" | "guest";

/** Every farmer using the app: the numbers at a glance, then a searchable list. */
export default function FarmersPage() {
  const [status, setStatus] = useState<Status>("all");
  const [q, setQ] = useState("");
  const [district, setDistrict] = useState("");
  const [crop, setCrop] = useState("");
  const [shown, setShown] = useState(PAGE);

  const params = new URLSearchParams({ status, limit: String(shown) });
  if (q.trim()) params.set("q", q.trim());
  if (district) params.set("district", district);
  if (crop) params.set("crop", crop);

  const { data: stats } = useSWR<FarmerStats>("/admin/farmers/stats", fetcher);
  const { data: page, error } = useSWR<FarmerPage>(`/admin/farmers?${params}`, fetcher, { keepPreviousData: true });

  return (
    <>
      <PageTitle title="Farmers" subtitle="Everyone using the farmer app: who they are, where, what they grow" />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Users} label="Farmers" value={stats?.total ?? "–"} note={stats?.guests ? `+ ${stats.guests} guest accounts` : undefined} />
        <StatCard icon={UserPlus} label="New this week" value={stats?.new_7d ?? "–"} tone="info" />
        <StatCard icon={Activity} label="Active (30 days)" value={stats?.active_30d ?? "–"} tone="success" />
        <StatCard icon={Ban} label="Blocked" value={stats?.blocked ?? "–"} tone={stats?.blocked ? "danger" : "neutral"} />
      </div>

      {stats && (stats.by_district.length > 0 || stats.by_crop.length > 0) && (
        <div className="mb-6 grid gap-3 lg:grid-cols-3">
          <Bars title="By district" rows={stats.by_district} onPick={(k) => setDistrict(k === district ? "" : k)} active={district} />
          <Bars title="By crop" rows={stats.by_crop} onPick={(k) => setCrop(k === crop ? "" : k)} active={crop} />
          <Bars title="App language" rows={stats.by_language} />
        </div>
      )}

      <div className="mb-4">
        <Tabs<Status>
          label="Status"
          value={status}
          onChange={(s) => {
            setStatus(s);
            setShown(PAGE);
          }}
          tabs={[
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "blocked", label: "Blocked", count: stats?.blocked, alert: true },
            { value: "guest", label: "Guests", count: stats?.guests },
          ]}
        />
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_12rem_12rem]">
        <label className="relative block">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            className="h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm focus:border-brand-600"
            placeholder="Search name, phone, village or mandal"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
          />
        </label>
        <SelectField
          label="District"
          className="[&_label]:sr-only"
          value={district}
          onChange={(e) => setDistrict(e.target.value)}
          placeholder="All districts"
          options={(stats?.by_district ?? []).map((d) => ({ value: d.key, label: d.label }))}
        />
        <SelectField
          label="Crop"
          className="[&_label]:sr-only"
          value={crop}
          onChange={(e) => setCrop(e.target.value)}
          placeholder="All crops"
          options={(stats?.by_crop ?? []).map((c) => ({ value: c.key, label: c.label }))}
        />
      </div>

      {error && <Alert kind="error">{error.message ?? "Couldn't load farmers."}</Alert>}
      {!page && !error && <Spinner />}
      {page && page.items.length === 0 && (
        <EmptyState icon={Sprout} title="No farmers here">
          {q || district || crop ? "Try a different search or filter." : "Farmers appear here when they sign up in the app."}
        </EmptyState>
      )}
      {page && page.items.length > 0 && (
        <>
          <p className="mb-2 text-caption text-muted">
            {page.total} farmer{page.total === 1 ? "" : "s"}
          </p>
          <Card className="overflow-hidden p-0">
            <ul className="divide-y divide-line">
              {page.items.map((f) => (
                <li key={f.id}>
                  <Link href={`/admin/farmers/${f.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-canvas">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 font-semibold text-brand-800">
                      {(f.name ?? "?").trim().charAt(0).toUpperCase() || "?"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-medium">{f.name || <span className="text-muted">No name yet</span>}</p>
                        {f.blocked && <Badge tone="danger">Blocked</Badge>}
                        {f.guest && <Badge>Guest</Badge>}
                      </div>
                      <p className="mt-0.5 truncate text-sm text-muted">
                        {[f.phone, [f.village, f.mandal, f.district].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                      </p>
                      <p className="mt-0.5 truncate text-micro text-muted">
                        {[f.crops.join(", ") || "No farm added", LANGUAGE_NAMES[f.language] ?? f.language].join(" · ")}
                      </p>
                    </div>
                    <div className="hidden shrink-0 text-right text-micro text-muted sm:block">
                      <p>Joined {ago(f.joined)}</p>
                      <p>Last seen {ago(f.last_seen)}</p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          {page.items.length < page.total && (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
                Show more
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

/** A small ranked list with bars; tapping a row filters the list below (when onPick is given). */
function Bars({ title, rows, onPick, active }: { title: string; rows: Count[]; onPick?: (key: string) => void; active?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card>
      <h2 className="mb-3 text-caption font-semibold text-muted">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No data yet</p>
      ) : (
        <ul className="space-y-2">
          {rows.slice(0, 6).map((r) => {
            const content = (
              <>
                <div className="flex justify-between gap-2 text-sm">
                  <span className="truncate">{r.label}</span>
                  <span className="tabular-nums text-muted">{r.count}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-gray100">
                  <div className="h-full rounded-full bg-brand-600" style={{ width: `${(r.count / max) * 100}%` }} />
                </div>
              </>
            );
            return (
              <li key={r.key}>
                {onPick ? (
                  <button
                    type="button"
                    onClick={() => onPick(r.key)}
                    aria-pressed={active === r.key}
                    className={`block w-full rounded-sm px-1 py-0.5 text-left hover:bg-canvas ${active === r.key ? "bg-brand-50" : ""}`}
                  >
                    {content}
                  </button>
                ) : (
                  <div className="px-1 py-0.5">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

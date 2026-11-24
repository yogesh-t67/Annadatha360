"use client";

import clsx from "clsx";
import { Ban, Check, ChevronLeft, ChevronRight, FileSpreadsheet, MapPin, Phone, Search, Smartphone, Sprout, UserRoundX, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSWR from "swr";

import { can, useMe } from "@/components/app-shell";
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, PageTitle, SelectField, Skeleton, Spinner, StatCard, Tabs } from "@/components/ui";
import { fetcher } from "@/lib/api";
import { type FarmerPage, type FarmerStats, type FarmerStatus, type Places, noLogin, phoneText, telHref } from "@/lib/farmers";

const PAGE = 50;

/** Every farmer, browsed by district → mandal → village, with a dense table of who is where. */
function FarmersPage() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const district = sp.get("district") ?? "";
  const mandal = district ? (sp.get("mandal") ?? "") : "";
  const village = mandal ? (sp.get("village") ?? "") : "";

  const [status, setStatus] = useState<FarmerStatus>("all");
  const [q, setQ] = useState("");
  const [crop, setCrop] = useState("");

  // The page number belongs to one set of filters: any change starts again at the first page.
  const filterKey = [district, mandal, village, status, q.trim(), crop].join("|");
  const [paging, setPaging] = useState({ key: filterKey, offset: 0 });
  const offset = paging.key === filterKey ? paging.offset : 0;

  const goPlace = (d: string, m = "", v = "") => {
    const p = new URLSearchParams();
    if (d) p.set("district", d);
    if (m) p.set("mandal", m);
    if (v) p.set("village", v);
    const s = p.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const params = new URLSearchParams({ status, limit: String(PAGE), offset: String(offset) });
  if (q.trim()) params.set("q", q.trim());
  if (district) params.set("district", district);
  if (mandal) params.set("mandal", mandal);
  if (village) params.set("village", village);
  if (crop) params.set("crop", crop);

  const placeParams = new URLSearchParams();
  if (district) placeParams.set("district", district);
  if (mandal) placeParams.set("mandal", mandal);

  const { data: stats } = useSWR<FarmerStats>("/admin/farmers/stats", fetcher);
  // Everyone who has logged in at least once (the stats count only imported farmers who haven't).
  const { data: onApp } = useSWR<FarmerPage>("/admin/farmers?status=on_app&limit=1", fetcher);
  const { data: places, error: placesError } = useSWR<Places>(`/admin/farmers/places?${placeParams}`, fetcher, { keepPreviousData: true });
  const { data: page, error } = useSWR<FarmerPage>(`/admin/farmers?${params}`, fetcher, { keepPreviousData: true });

  const filtered = !!(q.trim() || crop || district || status !== "all");

  return (
    <>
      <PageTitle
        title="Farmers"
        subtitle="Everyone on the farmer app or on an imported Kisan Sabha list"
        actions={
          can(me, "farmers.edit") ? (
            <ButtonLink href="/admin/farmers/import" variant="secondary">
              <FileSpreadsheet className="size-4" aria-hidden /> Import Excel
            </ButtonLink>
          ) : undefined
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Users} label="Farmers" value={stats?.total ?? "–"} note={stats?.guests ? `+ ${stats.guests} guest accounts` : undefined} />
        <StatCard icon={Smartphone} label="On the app" value={onApp?.total ?? "–"} tone="success" />
        <StatCard
          icon={UserRoundX}
          label="Imported – not joined yet"
          value={stats?.not_joined ?? "–"}
          tone="warning"
          note={stats?.imported ? `of ${stats.imported} imported` : undefined}
        />
        <StatCard icon={Ban} label="Blocked" value={stats?.blocked ?? "–"} tone={stats?.blocked ? "danger" : "neutral"} />
      </div>

      <PlaceBrowser places={places} error={placesError} district={district} mandal={mandal} village={village} onPick={goPlace} />

      <div className="mb-4 mt-6">
        <Tabs<FarmerStatus>
          label="Status"
          value={status}
          onChange={setStatus}
          tabs={[
            { value: "all", label: "All" },
            { value: "on_app", label: "On app" },
            { value: "not_joined", label: "Not joined" },
            { value: "imported", label: "Imported", count: stats?.imported },
            { value: "no_login", label: "No login" },
            { value: "blocked", label: "Blocked", count: stats?.blocked, alert: true },
            { value: "guest", label: "Guests", count: stats?.guests },
          ]}
        />
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_14rem]">
        <label className="relative block">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            className="h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm focus:border-brand-600"
            placeholder="Search name, phone, card no. or village"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <SelectField
          label="Crop"
          className="[&_label]:sr-only [&_select]:h-10"
          value={crop}
          onChange={(e) => setCrop(e.target.value)}
          placeholder="All crops"
          options={(stats?.by_crop ?? []).map((c) => ({ value: c.key, label: `${c.label} (${c.count})` }))}
        />
      </div>

      {error && <Alert kind="error">{error.message ?? "Couldn't load farmers."}</Alert>}
      {!page && !error && <Spinner />}
      {page && page.items.length === 0 && (
        <EmptyState icon={Sprout} title="No farmers here">
          {filtered ? "Try a different search, place or filter." : "Farmers appear here when they sign up in the app or are imported."}
        </EmptyState>
      )}
      {page && page.items.length > 0 && (
        <>
          <p className="mb-2 text-caption text-muted">
            {page.total.toLocaleString("en-IN")} farmer{page.total === 1 ? "" : "s"}
            {village ? ` in ${village}` : mandal ? ` in ${mandal} mandal` : district ? ` in ${district}` : ""}
          </p>
          <FarmerTable rows={page.items} onOpen={(id) => router.push(`/admin/farmers/${id}`)} />
          {page.total > PAGE && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-caption tabular-nums text-muted">
                {offset + 1}–{Math.min(offset + PAGE, page.total)} of {page.total.toLocaleString("en-IN")}
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={offset === 0} onClick={() => setPaging({ key: filterKey, offset: Math.max(0, offset - PAGE) })}>
                  <ChevronLeft className="size-4" aria-hidden /> Previous
                </Button>
                <Button variant="secondary" disabled={offset + PAGE >= page.total} onClick={() => setPaging({ key: filterKey, offset: offset + PAGE })}>
                  Next <ChevronRight className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

/** District → mandal → village, each place with its farmer count; picking one filters the table. */
function PlaceBrowser({
  places,
  error,
  district,
  mandal,
  village,
  onPick,
}: {
  places: Places | undefined;
  error: Error | undefined;
  district: string;
  mandal: string;
  village: string;
  onPick: (district: string, mandal?: string, village?: string) => void;
}) {
  const crumbs: { label: string; go: () => void }[] = [{ label: "All districts", go: () => onPick("") }];
  if (district) crumbs.push({ label: district, go: () => onPick(district) });
  if (mandal) crumbs.push({ label: mandal, go: () => onPick(district, mandal) });
  if (village) crumbs.push({ label: village, go: () => onPick(district, mandal, village) });

  const items = places?.items ?? [];
  const max = Math.max(1, ...items.map((i) => i.farmers));
  const current = places && places.district === (district || null) && places.mandal === (mandal || null);

  return (
    <Card className="p-4 sm:p-5">
      <nav aria-label="Place" className="mb-3 flex flex-wrap items-center gap-1 text-sm">
        <MapPin className="mr-1 size-4 text-muted" aria-hidden />
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <span key={c.label + i} className="inline-flex items-center gap-1">
              {last ? (
                <span className="font-semibold" aria-current="page">
                  {c.label}
                </span>
              ) : (
                <button type="button" onClick={c.go} className="text-brand-700 hover:underline">
                  {c.label}
                </button>
              )}
              {!last && <ChevronRight className="size-3.5 text-muted" aria-hidden />}
            </span>
          );
        })}
      </nav>

      {error && <Alert kind="error">{error.message ?? "Couldn't load places."}</Alert>}
      {!places && !error && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      )}
      {places && items.length === 0 && <p className="text-sm text-muted">No {places.level}s recorded for these farmers yet.</p>}
      {places && items.length > 0 && (
        <ul className={clsx("grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4", !current && "opacity-60")}>
          {items.map((p) => {
            const active = places.level === "village" && p.name === village;
            const pick = () =>
              places.level === "district"
                ? onPick(p.name)
                : places.level === "mandal"
                  ? onPick(district, p.name)
                  : onPick(district, mandal, active ? "" : p.name);
            return (
              <li key={p.name}>
                <div
                  className={clsx(
                    "h-full rounded-md border px-3 py-2.5 transition-colors",
                    active ? "border-brand-600 bg-brand-50" : "border-line hover:border-brand-600 hover:bg-canvas",
                  )}
                >
                  <button
                    type="button"
                    onClick={pick}
                    aria-pressed={places.level === "village" ? active : undefined}
                    className="block w-full text-left"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium">{p.name}</span>
                      <span className="shrink-0 text-sm tabular-nums">{p.farmers.toLocaleString("en-IN")}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-gray100" aria-hidden>
                      <div className="h-full rounded-full bg-brand-100" style={{ width: `${(p.farmers / max) * 100}%` }}>
                        <div className="h-full rounded-full bg-brand-600" style={{ width: `${p.farmers ? (p.on_app / p.farmers) * 100 : 0}%` }} />
                      </div>
                    </div>
                    <p className="mt-1 text-micro tabular-nums text-muted">{p.on_app.toLocaleString("en-IN")} on the app</p>
                  </button>
                  {places.level === "village" && p.coordinator_name && (
                    <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-micro text-muted">
                      <span>Coordinator: {p.coordinator_name}</span>
                      {p.coordinator_phone && (
                        <a href={telHref(p.coordinator_phone)} className="inline-flex items-center gap-0.5 text-brand-700 hover:underline">
                          <Phone className="size-3" aria-hidden />
                          {phoneText(p.coordinator_phone)}
                        </a>
                      )}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {places && places.unknown > 0 && (
        <p className="mt-2 text-micro text-muted">
          + {places.unknown.toLocaleString("en-IN")} farmer{places.unknown === 1 ? "" : "s"} without a {places.level}
        </p>
      )}
    </Card>
  );
}

/** Dense table; the whole row opens the profile, the phone number dials. */
function FarmerTable({ rows, onOpen }: { rows: FarmerPage["items"]; onOpen: (id: number) => void }) {
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full min-w-[60rem] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-micro font-semibold uppercase tracking-wide text-muted">
            <th className="px-4 py-2.5">Card no.</th>
            <th className="px-3 py-2.5">Name</th>
            <th className="px-3 py-2.5">Phone</th>
            <th className="px-3 py-2.5">Aadhaar</th>
            <th className="px-3 py-2.5">Crop</th>
            <th className="px-3 py-2.5 text-right">Family</th>
            <th className="px-3 py-2.5">Village</th>
            <th className="px-4 py-2.5">On app</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((f) => (
            <tr key={f.id} onClick={() => onOpen(f.id)} className="cursor-pointer align-top hover:bg-canvas">
              <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted">{f.card_number ?? "–"}</td>
              <td className="px-3 py-2.5">
                <Link href={`/admin/farmers/${f.id}`} onClick={(e) => e.stopPropagation()} className="font-medium hover:underline">
                  {f.name || <span className="text-muted">No name yet</span>}
                </Link>
                {(f.blocked || f.guest) && (
                  <span className="ml-1.5 inline-flex gap-1 align-middle">
                    {f.blocked && <Badge tone="danger">Blocked</Badge>}
                    {f.guest && <Badge>Guest</Badge>}
                  </span>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                {f.guest ? (
                  <span className="text-muted">–</span>
                ) : noLogin(f.phone) ? (
                  <span className="whitespace-normal text-micro text-warning" title={f.phone}>
                    No login yet
                  </span>
                ) : (
                  <a href={telHref(f.phone)} onClick={(e) => e.stopPropagation()} className="text-brand-700 hover:underline">
                    {phoneText(f.phone)}
                  </a>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                {f.aadhaar ? (
                  <span className="inline-flex items-center gap-1.5">
                    {f.aadhaar}
                    {f.aadhaar_valid === false && (
                      <span title="Fails the Aadhaar check digit: probably mistyped">
                        <Badge tone="warning">check</Badge>
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="text-muted">–</span>
                )}
              </td>
              <td className="px-3 py-2.5">{f.crops.join(", ") || <span className="text-muted">–</span>}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{f.family_members ?? <span className="text-muted">–</span>}</td>
              <td className="px-3 py-2.5">
                {f.village || <span className="text-muted">–</span>}
                {f.mandal && <span className="block text-micro text-muted">{f.mandal}</span>}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5">
                {f.on_app ? (
                  <span className="inline-flex items-center gap-1 text-success">
                    <Check className="size-4" aria-hidden /> Joined
                  </span>
                ) : (
                  <span className="text-muted">not yet</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** useSearchParams needs a Suspense boundary; the place is kept in the URL so a village view can be shared. */
export default function Page() {
  return (
    <Suspense>
      <FarmersPage />
    </Suspense>
  );
}

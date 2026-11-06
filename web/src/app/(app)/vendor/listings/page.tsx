"use client";

import clsx from "clsx";
import { Eye, EyeOff, ImageOff, Megaphone, MoreHorizontal, Package, Pencil, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useRef, useState } from "react";
import useSWR from "swr";

import { can, useMe } from "@/components/app-shell";
import { Dialog } from "@/components/dialog";
import { Alert, Badge, Button, ButtonLink, EmptyState, Field, PageTitle, SelectField, Skeleton, Tabs } from "@/components/ui";
import { api, ApiError, fetcher } from "@/lib/api";
import {
  type CatalogOptions,
  KIND_LABELS,
  LISTING_STATE,
  type Listing,
  listingState,
  LOW_STOCK,
  priceRange,
  UNIT_LABELS,
} from "@/lib/catalog";
import { mediaUrl, type Vendor } from "@/lib/vendor";

type Tab = "all" | "live" | "fix" | "review" | "paused" | "stock";

const lowOrOut = (l: Listing) => l.kind === "product" && l.variants.some((v) => v.stock_qty !== null && v.stock_qty <= LOW_STOCK);

const TAB_FILTER: Record<Tab, (l: Listing) => boolean> = {
  all: () => true,
  live: (l) => listingState(l) === "live",
  fix: (l) => listingState(l) === "fix",
  review: (l) => listingState(l) === "review",
  paused: (l) => listingState(l) === "paused",
  stock: lowOrOut,
};

/** Says what to do next, so a vendor whose form is complete knows to press Submit. */
function NotApprovedYet() {
  const { data: vendor } = useSWR<Vendor>("/vendor", fetcher);
  const ready = vendor?.editable && vendor.missing.length === 0;
  return (
    <EmptyState
      icon={Package}
      title="Listings open once you're approved"
      action={
        ready ? (
          <ButtonLink href="/vendor/application?step=submit">Submit your application</ButtonLink>
        ) : vendor?.editable ? (
          <ButtonLink href="/vendor/application">Continue application</ButtonLink>
        ) : (
          <ButtonLink href="/vendor" variant="secondary">
            See your application status
          </ButtonLink>
        )
      }
    >
      {ready
        ? "Your application is complete but not submitted yet. Submit it to start listing your products and services."
        : vendor?.editable
          ? `Finish and submit your application to start listing. ${vendor.missing.length} item${vendor.missing.length === 1 ? "" : "s"} still to fill in.`
          : "You can add products and services as soon as Annadata approves your application."}
    </EmptyState>
  );
}

function Thumb({ l, size = "size-12" }: { l: Listing; size?: string }) {
  return (
    <div className={clsx("shrink-0 overflow-hidden rounded-sm border border-line bg-canvas", size)}>
      {l.images[0] ? (
        // eslint-disable-next-line @next/next/no-img-element -- vendor photos served by our API, already sized
        <img src={mediaUrl(l.images[0].url)} alt="" className="size-full object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center text-gray400" title="No photo yet">
          <ImageOff className="size-4" aria-hidden />
        </div>
      )}
    </div>
  );
}

/** One chip per pack size: amber when running low, red when out. Clicking opens the quick stock editor. */
function StockChips({ l, onEdit }: { l: Listing; onEdit: () => void }) {
  if (l.kind !== "product") {
    return <span className="text-sm text-muted">{l.variants[0]?.daily_capacity ? `${l.variants[0].daily_capacity} a day` : "Service"}</span>;
  }
  return (
    <button type="button" onClick={onEdit} className="group flex flex-wrap gap-1 text-left" title="Update stock">
      {l.variants.map((v) => (
        <span
          key={v.id}
          className={clsx(
            "whitespace-nowrap rounded-[6px] border px-1.5 py-px text-micro font-medium tabular-nums transition-colors group-hover:border-brand-600",
            v.stock_qty === 0
              ? "border-danger/25 bg-danger-bg text-danger"
              : v.stock_qty !== null && v.stock_qty <= LOW_STOCK
                ? "border-tint-sun-border bg-warning-bg text-warning"
                : "border-line text-ink",
          )}
        >
          {v.label} · {v.stock_qty ?? "–"}
        </span>
      ))}
      <span className="sr-only">Update stock</span>
    </button>
  );
}

function RowMenu({ l, onToggle, onDelete }: { l: Listing; onToggle: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const item = "flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-canvas";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`More for ${l.name.en}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex size-9 items-center justify-center rounded-sm border border-line bg-surface text-muted transition-colors hover:border-brand-600 hover:text-ink md:size-8"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-sm border border-line bg-surface py-1 shadow-lg">
          {!l.removed && (
            <button role="menuitem" type="button" className={item} onClick={() => (setOpen(false), onToggle())}>
              {l.active ? <EyeOff className="size-4 text-muted" /> : <Eye className="size-4 text-muted" />}
              {l.active ? "Pause (hide)" : "Show to farmers"}
            </button>
          )}
          <button role="menuitem" type="button" className={clsx(item, "text-danger")} onClick={() => (setOpen(false), onDelete())}>
            <Trash2 className="size-4" /> Delete
          </button>
        </div>
      )}
    </div>
  );
}

function StockDialog({ listing, onClose, onSaved }: { listing: Listing | null; onClose: () => void; onSaved: (l: Listing) => void }) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries((listing?.variants ?? []).map((v) => [v.id, v.stock_qty?.toString() ?? ""])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!listing) return;
    setBusy(true);
    setError("");
    try {
      const stock = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== "").map(([id, v]) => [id, Number(v)]));
      onSaved(await api<Listing>(`/catalog/listings/${listing.id}/stock`, { body: { stock } }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={listing !== null} onClose={onClose} title="Update stock">
      {listing && (
        <form onSubmit={save} className="space-y-4">
          <div className="flex items-center gap-3">
            <Thumb l={listing} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{listing.name.en}</p>
              <p className="text-sm text-muted">Stock changes go live at once. They don&apos;t need Annadata&apos;s approval.</p>
            </div>
          </div>
          {error && <Alert kind="error">{error}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            {listing.variants.map((v, i) => (
              <Field
                key={v.id}
                label={`${v.label} in stock`}
                inputMode="numeric"
                autoFocus={i === 0}
                value={values[v.id] ?? ""}
                onChange={(e) => setValues({ ...values, [v.id]: e.target.value.replace(/\D/g, "") })}
                hint={v.stock_qty === 0 ? "Out of stock now" : undefined}
              />
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save stock
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function LoadingRows() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading listings">
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-[4.5rem] rounded-sm" />
      ))}
    </div>
  );
}

function Listings() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const tab = (search.get("tab") as Tab | null) ?? "all";
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const { data: options, error: optionsError } = useSWR<CatalogOptions>("/catalog/options", fetcher);
  const { data: rows, error, mutate } = useSWR<Listing[]>(options ? "/catalog/listings" : null, fetcher);
  const [deleting, setDeleting] = useState<Listing | null>(null);
  // ?edit=<id> (from the Overview's "Update") opens the stock editor straight away.
  const [stockId, setStockId] = useState<string | null>(() => search.get("edit"));
  const stockFor = rows?.find((r) => r.id === stockId) ?? null;
  const setStockFor = (l: Listing | null) => setStockId(l?.id ?? null);
  const [problem, setProblem] = useState("");
  const canPromote = can(me, "vendor.promote");


  if (optionsError instanceof ApiError && (optionsError.code === "vendor_not_approved" || optionsError.code === "not_a_vendor")) {
    return (
      <>
        <PageTitle title="Listings" />
        <NotApprovedYet />
      </>
    );
  }

  function setTab(next: Tab) {
    const p = new URLSearchParams(search);
    p.delete("edit");
    if (next === "all") p.delete("tab");
    else p.set("tab", next);
    router.replace(`${pathname}${p.size ? `?${p}` : ""}`, { scroll: false });
  }

  const replace = (updated: Listing) => mutate(rows?.map((r) => (r.id === updated.id ? updated : r)), { revalidate: false });

  async function toggle(listing: Listing) {
    setProblem("");
    try {
      replace(await api<Listing>(`/catalog/listings/${listing.id}/${listing.active ? "hide" : "show"}`, { method: "POST" }));
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api(`/catalog/listings/${deleting.id}`, { method: "DELETE" });
      mutate(rows?.filter((r) => r.id !== deleting.id), { revalidate: false });
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't delete.");
    }
    setDeleting(null);
  }

  const all = rows ?? [];
  const needle = q.trim().toLowerCase();
  const shown = all
    .filter(TAB_FILTER[tab] ?? TAB_FILTER.all)
    .filter((l) => !category || l.category === category)
    .filter((l) => !needle || [l.name.en, l.name.te, l.brand].some((s) => s?.toLowerCase().includes(needle)));
  const count = (t: Tab) => all.filter(TAB_FILTER[t]).length;
  const canAdd = !!options && options.categories.length > 0;

  const actions = (l: Listing) => (
    <>
      <ButtonLink href={`/vendor/listings/${l.id}`} variant={listingState(l) === "fix" ? "primary" : "secondary"} size="sm">
        <Pencil className="size-3.5" aria-hidden /> {listingState(l) === "fix" ? "Fix" : "Edit"}
      </ButtonLink>
      {canPromote && listingState(l) === "live" && (
        <ButtonLink href={`/vendor/promote/new?listing=${l.id}`} variant="secondary" size="sm">
          <Megaphone className="size-3.5" aria-hidden /> Promote
        </ButtonLink>
      )}
      <RowMenu l={l} onToggle={() => toggle(l)} onDelete={() => setDeleting(l)} />
    </>
  );

  const status = (l: Listing) => {
    const s = LISTING_STATE[listingState(l)];
    return (
      <Badge tone={s.tone} dot>
        {s.label}
      </Badge>
    );
  };

  return (
    <>
      <PageTitle
        title="Listings"
        subtitle="Products and services farmers in your districts can see"
        actions={
          canAdd && (
            <ButtonLink href="/vendor/listings/new">
              <Plus className="size-4" aria-hidden /> Add listing
            </ButtonLink>
          )
        }
      />
      {options?.requires_approval && (
        <div className="mb-4">
          <Alert kind="info">New and edited listings are checked by Annadata before farmers see them. Stock updates go live at once.</Alert>
        </div>
      )}

      {rows && all.length > 0 && (
        <div className="mb-4 space-y-4">
          <Tabs
            label="Show listings"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All", count: all.length },
              { value: "live", label: "Live", count: count("live") },
              { value: "fix", label: "Needs fixing", count: count("fix"), alert: true },
              { value: "review", label: "Awaiting check", count: count("review") },
              { value: "paused", label: "Paused", count: count("paused") },
              { value: "stock", label: "Low or out of stock", count: count("stock"), alert: true },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-[1fr_15rem]">
            <label className="relative block">
              <span className="sr-only">Search</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input
                className="h-10 w-full rounded-sm border border-line bg-surface pl-9 pr-3 text-sm shadow-sm focus:border-brand-600"
                placeholder="Search name or brand"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <SelectField
              label="Category"
              className="[&_label]:sr-only"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="All categories"
              options={(options?.categories ?? []).map((c) => ({ value: c.code, label: c.name }))}
            />
          </div>
        </div>
      )}

      {problem && (
        <div className="mb-4">
          <Alert kind="error">{problem}</Alert>
        </div>
      )}
      {(error || optionsError) && <Alert kind="error">{(error ?? optionsError).message ?? "Couldn't load listings."}</Alert>}
      {!rows && !error && !optionsError && <LoadingRows />}

      {rows && all.length === 0 && (
        <EmptyState
          icon={Package}
          title="Add your first product or service"
          action={
            canAdd && (
              <ButtonLink href="/vendor/listings/new">
                <Plus className="size-4" aria-hidden /> Add listing
              </ButtonLink>
            )
          }
        >
          Farmers in your districts see your listings in the Annadata 360 app, with your prices, pack sizes and photos.
        </EmptyState>
      )}

      {rows && all.length > 0 && shown.length === 0 && (
        <p className="rounded-md border border-dashed border-line bg-surface px-5 py-10 text-center text-sm text-muted">
          Nothing here{needle || category ? " for this search" : ""}.{" "}
          {tab !== "all" && (
            <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => setTab("all")}>
              Show all listings
            </button>
          )}
        </p>
      )}

      {shown.length > 0 && (
        <>
          {/* Desktop: a table that scans well with many products */}
          <div className="hidden overflow-hidden rounded-md border border-line bg-surface shadow-sm md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-canvas text-left text-micro font-semibold uppercase tracking-wide text-muted">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((l) => (
                  <tr key={l.id} className="align-middle transition-colors hover:bg-canvas/60">
                    <td className="max-w-md px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Thumb l={l} />
                        <div className="min-w-0">
                          <Link href={`/vendor/listings/${l.id}`} className="block truncate font-semibold hover:text-brand-700">
                            {l.name.en}
                          </Link>
                          <p className="truncate text-micro text-muted">
                            {l.item_type_name ?? l.category_name}
                            {l.brand && ` · ${l.brand}`}
                          </p>
                          {l.hidden_reason && listingState(l) !== "paused" && (
                            <p className={clsx("mt-0.5 text-micro", listingState(l) === "fix" ? "text-danger" : "text-info")}>{l.hidden_reason}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {l.enquiry_only ? "On enquiry" : priceRange(l)}
                      <span className="block text-micro text-muted">{UNIT_LABELS[l.variants[0]?.unit] ?? ""}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StockChips l={l} onEdit={() => setStockFor(l)} />
                    </td>
                    <td className="px-4 py-3">{status(l)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">{actions(l)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone: one card per listing, with big buttons */}
          <ul className="space-y-3 md:hidden">
            {shown.map((l) => (
              <li key={l.id} className="rounded-md border border-line bg-surface p-4 shadow-sm">
                <div className="flex gap-3">
                  <Thumb l={l} size="size-16" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/vendor/listings/${l.id}`} className="font-semibold leading-snug">
                        {l.name.en}
                      </Link>
                      {status(l)}
                    </div>
                    <p className="text-micro text-muted">
                      {KIND_LABELS[l.kind]} · {l.enquiry_only ? "On enquiry" : priceRange(l)} {UNIT_LABELS[l.variants[0]?.unit] ?? ""}
                    </p>
                    <div className="mt-2">
                      <StockChips l={l} onEdit={() => setStockFor(l)} />
                    </div>
                  </div>
                </div>
                {l.hidden_reason && listingState(l) !== "paused" && (
                  <p className={clsx("mt-3 rounded-sm px-3 py-2 text-micro", listingState(l) === "fix" ? "bg-danger-bg text-danger" : "bg-info-bg text-info")}>
                    {l.hidden_reason}
                  </p>
                )}
                <div className="mt-3 flex gap-2 [&>a]:h-10 [&>a]:flex-1">{actions(l)}</div>
              </li>
            ))}
          </ul>
        </>
      )}

      <StockDialog
        key={stockFor?.id ?? "none"}
        listing={stockFor}
        onClose={() => setStockFor(null)}
        onSaved={(l) => {
          replace(l);
          setStockFor(null);
        }}
      />
      <Dialog open={deleting !== null} onClose={() => setDeleting(null)} title="Delete listing?">
        <p className="text-sm text-muted">
          “{deleting?.name.en}” and its photos will be removed. This can&apos;t be undone. To take it off for a while, use Pause instead.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={remove}>
            Delete
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export default function ListingsPage() {
  return (
    <Suspense>
      <Listings />
    </Suspense>
  );
}

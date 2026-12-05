"use client";

import { ExternalLink, Package, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import useSWR from "swr";

import { can, useMe } from "@/components/app-shell";
import { MartDashboard } from "@/components/mart-dashboard";
import { MerchandisingPanel } from "@/components/mart-merchandising";
import { OrdersPanel } from "@/components/mart-orders";
import { Alert, Badge, EmptyState, PageTitle, Skeleton, Tabs } from "@/components/ui";
import { fetcher } from "@/lib/api";
import { type AdminListing, LISTING_STATE, listingState, LOW_STOCK, priceRange } from "@/lib/catalog";
import type { MartDashboard as Dashboard } from "@/lib/mart";

type Tab = "dashboard" | "orders" | "products" | "merchandising";

const TABS: { value: Tab; label: string }[] = [
  { value: "dashboard", label: "Dashboard" },
  { value: "orders", label: "Orders" },
  { value: "products", label: "Products" },
  { value: "merchandising", label: "Merchandising" },
];

function tabOf(v: string | null): Tab {
  return v === "orders" || v === "products" || v === "merchandising" ? v : "dashboard";
}

/** AgriMart for Admin and Super Admin: how it is selling, every order, and every vendor's products and stock. */
function AdminMart() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const tab = tabOf(search.get("tab"));

  if (!can(me, "catalog.review")) {
    return <Alert kind="warning">Your role cannot see AgriMart.</Alert>;
  }
  return (
    <>
      <PageTitle title="AgriMart" subtitle="Orders, sales and stock for every vendor's products sold to farmers, and which products come first." />
      <div className="mb-6">
        <Tabs
          label="AgriMart sections"
          tabs={TABS}
          value={tab}
          onChange={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })}
        />
      </div>
      {tab === "dashboard" && <MartDashboard scope="admin" />}
      {tab === "orders" && <OrdersPanel scope="admin" />}
      {tab === "products" && <ProductsTab />}
      {tab === "merchandising" && <MerchandisingPanel />}
    </>
  );
}

/** Every vendor's products, with what is left and what sold, and a way to open each in full. */
function ProductsTab() {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "low" | "pending">("all");
  const { data: listings, error } = useSWR<AdminListing[]>("/admin/catalog/listings?limit=200", fetcher, { keepPreviousData: true });
  const { data: dash } = useSWR<Dashboard>("/admin/mart/dashboard?days=30", fetcher, { revalidateOnFocus: false });

  const sold = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of dash?.stock_table ?? []) m.set(r.listing_id, (m.get(r.listing_id) ?? 0) + r.sold);
    return m;
  }, [dash]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (listings ?? []).filter((l) => {
      if (l.kind !== "product") return false;
      if (only === "pending" && l.approval_status !== "pending") return false;
      if (only === "low" && !l.variants.some((v) => v.stock_qty !== null && v.stock_qty <= LOW_STOCK)) return false;
      if (!needle) return true;
      return [l.name.en ?? "", l.brand ?? "", l.vendor_name, l.category_name, l.product_licence_number ?? ""].some((s) => s.toLowerCase().includes(needle));
    });
  }, [listings, q, only]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative block min-w-56 flex-1 sm:max-w-sm">
          <span className="sr-only">Search products</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            className="h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm focus:border-brand-600"
            placeholder="Search product, brand, vendor or licence no."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <select
          aria-label="Show"
          className="h-10 rounded-md border border-line bg-surface px-3 text-sm"
          value={only}
          onChange={(e) => setOnly(e.target.value as typeof only)}
        >
          <option value="all">All products</option>
          <option value="low">Low or out of stock</option>
          <option value="pending">Waiting for approval</option>
        </select>
        <Link href="/admin/listings" className="ml-auto inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
          Review and moderate products <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </div>
      {error && <Alert kind="error">Couldn&apos;t load the products. Try again.</Alert>}
      {!listings ? (
        <Skeleton className="h-64 rounded-md" />
      ) : rows.length === 0 ? (
        <EmptyState icon={Package} title="No products match">
          Products appear here as vendors list them.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-md border border-line bg-surface shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="border-b border-line bg-canvas text-left text-micro uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2 font-semibold">Product</th>
                  <th className="px-3 py-2 font-semibold">Vendor</th>
                  <th className="px-3 py-2 font-semibold">Price</th>
                  <th className="px-3 py-2 text-right font-semibold">Left</th>
                  <th className="px-3 py-2 text-right font-semibold">Sold (30d)</th>
                  <th className="px-3 py-2 font-semibold">Checks</th>
                  <th className="px-4 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((l) => {
                  const left = l.variants.reduce((n, v) => n + (v.stock_qty ?? 0), 0);
                  const state = LISTING_STATE[listingState(l)];
                  return (
                    <tr key={l.id} className="align-top">
                      <td className="px-4 py-3">
                        <Link href={`/admin/listings?vendor=${l.vendor_id}`} className="font-medium text-brand-700 hover:underline">
                          {l.name.en ?? Object.values(l.name)[0]}
                        </Link>
                        <span className="block text-micro text-muted">
                          {l.category_name}
                          {l.brand ? ` · ${l.brand}` : ""}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-muted">{l.vendor_name}</td>
                      <td className="px-3 py-3 tabular-nums">{priceRange(l)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <span className={left === 0 ? "font-semibold text-danger" : l.variants.some((v) => (v.stock_qty ?? 99) <= LOW_STOCK) ? "font-semibold text-warning" : ""}>
                          {left.toLocaleString("en-IN")}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{(sold.get(l.id) ?? 0).toLocaleString("en-IN")}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {l.label_image ? <Badge tone="success">Label</Badge> : <Badge tone="neutral">No label</Badge>}
                          {l.product_licence_number && <Badge tone="success">Licence</Badge>}
                          {l.marketing_approval_document && <Badge tone="success">Approval</Badge>}
                          {l.quality_report_document && <Badge tone="success">Quality</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={state.tone} dot>
                          {state.label}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-md" />}>
      <AdminMart />
    </Suspense>
  );
}

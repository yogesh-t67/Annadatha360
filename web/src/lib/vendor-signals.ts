"use client";

import useSWR from "swr";

import { fetcher, type Schemas } from "./api";
import { listingState, outOfStock, type Listing } from "./catalog";
import type { Promotion } from "./promotions";
import type { Licence, Vendor } from "./vendor";

type Me = Schemas["MeOut"];

/** Something stopping farmers from seeing or buying from the vendor, with the one place to fix it. */
export type AttentionItem = {
  key: string;
  severity: "danger" | "warning" | "info";
  kind: "licence" | "listing" | "stock" | "ad";
  title: string;
  detail?: string;
  href: string;
  action: string;
};

const SEVERITY_ORDER = { danger: 0, warning: 1, info: 2 };

/** The current licence of each type: the newest one that isn't a renewal waiting for (or refused by) AgriMart. */
export function currentLicences(licences: Licence[]): Licence[] {
  const byType = new Map<string, Licence>();
  for (const l of licences) {
    if (l.status !== "valid") continue;
    const seen = byType.get(l.licence_type);
    if (!seen || l.valid_until > seen.valid_until) byType.set(l.licence_type, l);
  }
  return [...byType.values()].sort((a, b) => a.days_left - b.days_left);
}

/** The latest renewal AgriMart refused per licence, while nothing newer has been sent or approved since. */
function refusedRenewals(licences: Licence[]): Licence[] {
  return licences.filter(
    (l) =>
      l.status === "rejected" &&
      !licences.some(
        (o) =>
          o !== l &&
          o.licence_type === l.licence_type &&
          (o.status === "pending_review" ||
            (o.status === "valid" && o.valid_until >= l.valid_until) ||
            (o.status === "rejected" && o.valid_until > l.valid_until)),
      ),
  );
}

export function attentionItems(vendor: Vendor, listings: Listing[], promotions: Promotion[]): AttentionItem[] {
  const items: AttentionItem[] = [];
  const renewing = new Set(vendor.licences.filter((l) => l.status === "pending_review").map((l) => l.licence_type));

  for (const l of currentLicences(vendor.licences)) {
    const name = l.licence_name.split(" (")[0];
    if (renewing.has(l.licence_type)) continue;
    if (l.expired || l.days_left <= 0) {
      items.push({
        key: `lic-${l.id}`,
        severity: "danger",
        kind: "licence",
        title: `${name} has expired`,
        detail: "Products that need it are hidden from farmers until AgriMart approves a renewal.",
        href: "/vendor/licences",
        action: "Upload renewal",
      });
    } else if (l.days_left <= 30) {
      items.push({
        key: `lic-${l.id}`,
        severity: l.days_left <= 7 ? "danger" : "warning",
        kind: "licence",
        title: `${name} expires in ${l.days_left} day${l.days_left === 1 ? "" : "s"}`,
        detail: "Upload the renewal now so your products stay visible.",
        href: "/vendor/licences",
        action: "Upload renewal",
      });
    }
  }
  for (const l of refusedRenewals(vendor.licences)) {
    items.push({
      key: `ren-${l.id}`,
      severity: "danger",
      kind: "licence",
      title: `Renewal of ${l.licence_name.split(" (")[0]} wasn't accepted`,
      detail: l.review_reason ?? undefined,
      href: "/vendor/licences",
      action: "Send again",
    });
  }

  for (const l of listings) {
    if (listingState(l) !== "fix") continue;
    items.push({
      key: `fix-${l.id}`,
      severity: "danger",
      kind: "listing",
      title: `${l.name.en} is hidden from farmers`,
      detail: l.hidden_reason ?? undefined,
      href: `/vendor/listings/${l.id}`,
      action: "Fix product",
    });
  }

  const empty = listings.filter((l) => listingState(l) === "live" && outOfStock(l).length > 0);
  if (empty.length === 1) {
    const [l] = empty;
    items.push({
      key: `oos-${l.id}`,
      severity: "warning",
      kind: "stock",
      title: `${l.name.en} is out of stock`,
      detail: `${outOfStock(l).map((v) => v.label).join(", ")}: farmers see "Out of stock".`,
      href: "/vendor/listings?tab=stock",
      action: "Update stock",
    });
  } else if (empty.length > 1) {
    items.push({
      key: "oos",
      severity: "warning",
      kind: "stock",
      title: `${empty.length} products are out of stock`,
      detail: empty.slice(0, 3).map((l) => l.name.en).join(", ") + (empty.length > 3 ? "…" : ""),
      href: "/vendor/listings?tab=stock",
      action: "Update stock",
    });
  }

  for (const p of promotions) {
    if (p.status === "live" && p.showing_reason) {
      items.push({
        key: `ad-${p.id}`,
        severity: "warning",
        kind: "ad",
        title: `Your ad for ${p.product_name} isn't showing`,
        detail: p.showing_reason,
        href: `/vendor/promote/${p.id}`,
        action: "View ad",
      });
    } else if (p.status === "pending_payment") {
      items.push({
        key: `pay-${p.id}`,
        severity: "info",
        kind: "ad",
        title: `Your ad for ${p.product_name} isn't paid yet`,
        detail: `${p.placement_name} · ${p.days} day${p.days === 1 ? "" : "s"}. It starts once you pay.`,
        href: `/vendor/promote/${p.id}`,
        action: "Pay now",
      });
    }
  }

  return items.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

/**
 * Everything the vendor portal shows at a glance: the business, its listings and ads, and what needs attention.
 * The sidebar and the Overview page share these requests, so they load once.
 */
export function useVendorSignals(me: Me | null) {
  const isVendor = me?.user_type === "vendor";
  const { data: vendor, error } = useSWR<Vendor>(isVendor ? "/vendor" : null, fetcher);
  const approved = vendor?.status === "approved";
  const canList = !!me?.permissions.includes("vendor.catalog.edit");
  const canPromote = !!me?.permissions.includes("vendor.promote");
  const { data: listings } = useSWR<Listing[]>(approved && canList ? "/catalog/listings" : null, fetcher);
  const { data: promotions } = useSWR<Promotion[]>(approved && canPromote ? "/promotions" : null, fetcher);

  const ready = !!vendor && (!approved || ((!canList || !!listings) && (!canPromote || !!promotions)));
  const items = vendor && ready ? attentionItems(vendor, listings ?? [], promotions ?? []) : [];
  const count = (kind: AttentionItem["kind"][]) => items.filter((i) => kind.includes(i.kind)).length;

  return {
    vendor,
    error,
    approved,
    listings,
    promotions,
    ready,
    items,
    counts: { listings: count(["listing", "stock"]), licences: count(["licence"]), promote: count(["ad"]) },
  };
}

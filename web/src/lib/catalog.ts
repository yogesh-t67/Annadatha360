"use client";

import type { Schemas } from "./api";

type Doc = { id: string; filename: string };
/** The label photo, licence number and two documents are newer than the generated API types. */
type Compliance = {
  label_image?: { key: string; url: string } | null;
  product_licence_number?: string | null;
  marketing_approval_document?: Doc | null;
  quality_report_document?: Doc | null;
};
export type Listing = Schemas["ListingOut"] & Compliance;
export type AdminListing = Schemas["AdminListingOut"] & Compliance;

/** One vendor on the admin Products page (GET /erp/admin/catalog/vendors). */
export type AdminVendorProducts = {
  vendor_id: string;
  vendor_name: string;
  vendor_status: string;
  district_code: string | null;
  total: number;
  pending: number;
  removed: number;
};

/** What this vendor may list (GET /erp/catalog/options). */
export type CatalogOptions = {
  categories: {
    code: string;
    name: string;
    kind: "product" | "rental" | "service" | "labour";
    units: string[];
    item_types: Record<string, string>;
    attributes: { key: string; label: string; required: boolean }[];
    needs_compliance?: boolean;
  }[];
  /** Named after the vendor's state, e.g. "Telangana marketing approval". */
  marketing_approval_name?: string;
  district_codes: string[];
  enquiry_above_paise: number;
  requires_approval: boolean;
};

export const UNIT_LABELS: Record<string, string> = {
  pack: "per pack",
  hour: "per hour",
  day: "per day",
  acre: "per acre",
  sample: "per sample",
  trip: "per trip",
  worker_day: "per worker per day",
};

export const KIND_LABELS: Record<string, string> = {
  product: "Product",
  rental: "Rental",
  service: "Service",
  labour: "Labour",
};

/** Stock at or below this counts as "running low". */
export const LOW_STOCK = 10;

/**
 * Where a listing stands for the vendor, which decides their next step:
 * live (farmers see it), fix (taken down, or a licence or approval problem), review (Annadata is checking it),
 * paused (hidden by the vendor). Mirrors hidden_reason() in the backend's catalog service.
 */
export type ListingState = "live" | "fix" | "review" | "paused";

export function listingState(l: Listing): ListingState {
  if (l.visible_to_farmers) return "live";
  if (l.removed) return "fix";
  if (l.approval_status !== "live") return "review";
  if (!l.active) return "paused";
  return "fix";
}

export const LISTING_STATE: Record<ListingState, { label: string; tone: "success" | "danger" | "info" | "neutral" }> = {
  live: { label: "Live", tone: "success" },
  fix: { label: "Needs fixing", tone: "danger" },
  review: { label: "Awaiting check", tone: "info" },
  paused: { label: "Paused", tone: "neutral" },
};

/** Pack sizes of a product with no stock left (services have no stock). */
export const outOfStock = (l: Listing) => (l.kind === "product" ? l.variants.filter((v) => v.stock_qty === 0) : []);

/** "₹990 – ₹2,400" for a listing's pack sizes or rates. */
export function priceRange(listing: Listing): string {
  const prices = listing.variants.map((v) => v.price_paise);
  if (!prices.length) return "";
  const fmt = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  const [lo, hi] = [Math.min(...prices), Math.max(...prices)];
  return lo === hi ? fmt(lo) : `${fmt(lo)} – ${fmt(hi)}`;
}

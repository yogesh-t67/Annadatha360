"use client";

import type { Tone } from "@/components/ui";

/**
 * AgriMart responses from the ERP API (backend/app/modules/mart/schemas.py). Written by hand: the generated
 * api-schema.d.ts predates AgriMart. Money here is in rupees (not paise).
 */

export type Kpis = {
  orders: number;
  units: number;
  revenue: number;
  average_order: number;
  delivered_orders: number;
  pending_payment: number;
  cancelled: number;
  awaiting_dispatch: number;
};

export type StatusCount = { status: string; count: number };
export type TrendPoint = { date: string; orders: number; units: number; revenue: number };
export type ProductRow = { listing_id: string; name: string; vendor_name: string; units: number; revenue: number };
export type DistrictRow = { district_code: string; district_name: string; orders: number; units: number; revenue: number };
export type GroupRow = { key: string; name: string; orders: number; units: number; revenue: number };

export type StockRow = {
  listing_id: string;
  name: string;
  variant_id: string;
  pack: string;
  vendor_name: string;
  category: string;
  stock: number;
  sold: number;
  revenue: number;
};

export type StockSummary = {
  units_in_stock: number;
  products: number;
  pack_sizes: number;
  low: number;
  out: number;
  low_items: StockRow[];
  out_items: StockRow[];
};

export type ListingSummary = {
  live: number;
  waiting_approval: number;
  hidden_by_vendor: number;
  hidden_other: number;
  taken_down: number;
};

export type MartDashboard = {
  days: number;
  since: string;
  kpis: Kpis;
  by_status: StatusCount[];
  trend: TrendPoint[];
  top_products: ProductRow[];
  by_district: DistrictRow[];
  by_category: GroupRow[];
  by_vendor: GroupRow[];
  stock: StockSummary;
  stock_table: StockRow[];
  listings: ListingSummary;
};

export type Fulfilment = "pending" | "packed" | "shipped" | "delivered" | "cancelled";
export type FulfilStep = "packed" | "shipped" | "delivered" | "cancelled";

export type MartOrderItem = {
  id: number;
  listing_id: string | null;
  variant_id: string | null;
  name: string;
  pack: string;
  category: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  vendor_id: string | null;
  vendor_name: string | null;
  fulfilment: Fulfilment;
  shipped_at: string | null;
  delivered_at: string | null;
  note: string | null;
};

export type MartOrder = {
  id: number;
  status: string;
  payment_method: "online" | "cod";
  paid_at: string | null;
  created_at: string;
  total: number;
  /** Flat delivery charge inside `total`. */
  delivery_fee?: number;
  vendor_total: number | null;
  farmer_name: string | null;
  farmer_phone: string;
  district_code: string | null;
  district_name: string | null;
  address: Record<string, string | undefined>;
  items: MartOrderItem[];
};

export type MartOrderPage = { total: number; orders: MartOrder[] };

/** Rupees, no decimals unless the amount has them worth showing (average order). */
export const rs = (n: number | null | undefined, decimals = 0) =>
  n == null ? "" : "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: decimals, minimumFractionDigits: 0 });

/** Compact rupees for chart axes: ₹1.2L, ₹45K. */
export function rsShort(n: number): string {
  if (n >= 1e7) return `₹${+(n / 1e7).toFixed(1)}Cr`;
  if (n >= 1e5) return `₹${+(n / 1e5).toFixed(1)}L`;
  if (n >= 1e3) return `₹${+(n / 1e3).toFixed(1)}K`;
  return `₹${Math.round(n)}`;
}

export const ORDER_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending_payment: { label: "Waiting for payment", tone: "warning" },
  confirmed: { label: "Confirmed (pay on delivery)", tone: "brand" },
  paid: { label: "Paid", tone: "brand" },
  shipped: { label: "Shipped", tone: "info" },
  delivered: { label: "Delivered", tone: "success" },
  cancelled: { label: "Cancelled", tone: "danger" },
  refund_pending: { label: "Refund due", tone: "danger" },
  refunded: { label: "Refunded", tone: "neutral" },
};

export const FULFILMENT: Record<Fulfilment, { label: string; tone: Tone }> = {
  pending: { label: "To pack", tone: "warning" },
  packed: { label: "Packed", tone: "info" },
  shipped: { label: "Shipped", tone: "info" },
  delivered: { label: "Delivered", tone: "success" },
  cancelled: { label: "Cancelled", tone: "danger" },
};

export const FULFIL_STEPS: { value: FulfilStep; label: string }[] = [
  { value: "packed", label: "Packed" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancel item" },
];

const FLOW: Fulfilment[] = ["pending", "packed", "shipped", "delivered"];

/** The steps an item can still go to: forward only, or cancelled. Nothing once delivered or cancelled. */
export function nextSteps(current: Fulfilment): { value: FulfilStep; label: string }[] {
  if (current === "delivered" || current === "cancelled") return [];
  return FULFIL_STEPS.filter((s) => s.value === "cancelled" || FLOW.indexOf(s.value as Fulfilment) > FLOW.indexOf(current));
}

/** Orders whose goods can be sent: paid online, or confirmed for cash on delivery, or already on the way. */
export const SENDABLE = new Set(["paid", "confirmed", "shipped"]);

export const CATEGORY_LABELS: Record<string, string> = {
  seeds: "Seeds",
  fertilizers: "Fertilizers",
  pesticides: "Pesticides",
  tools: "Tools",
  irrigation: "Irrigation",
  equipment_sale: "Equipment",
  animal_feed: "Animal feed",
  veterinary: "Veterinary",
  dairy: "Dairy",
};

// ---------- Merchandising (backend/app/modules/mart/rank.py) ----------

export type RankRule = { key: string; label: string; max: number; help: string };
export type RankPart = { key: string; label: string; value: number; max: number };
export type MerchRow = {
  listing_id: string;
  name: string;
  vendor_id: string;
  /** The vendor is Annadata's own store: its products rank higher (the "house" part of the score). */
  vendor_annadata: boolean;
  vendor_name: string;
  category: string;
  visible: boolean;
  hidden_reason: string | null;
  featured: boolean;
  priority: number;
  highlight: string | null;
  score: number;
  parts: RankPart[];
  units_30d: number;
  stock: number;
  discount_percent: number;
  badges: string[];
};
export type MerchOut = { rules: RankRule[]; rows: MerchRow[] };
export type Highlight = "annadata_choice" | "festival_offer";

/** The badges the farmer app shows. Manual ones are set in Merchandising; automatic ones follow the rule in `how`. */
export const BADGES: { code: string; label: string; manual: boolean; how: string; tone: Tone }[] = [
  { code: "annadata_choice", label: "Annadata's choice", manual: true, how: "Set with the Highlight control.", tone: "brand" },
  { code: "festival_offer", label: "Festival offer", manual: true, how: "Set with the Highlight control.", tone: "warning" },
  { code: "best_seller", label: "Best seller", manual: false, how: "Top 3 of its category with 5 or more sales in 30 days.", tone: "success" },
  { code: "new", label: "New", manual: false, how: "Listed in the last 14 days.", tone: "info" },
  { code: "offer", label: "Offer", manual: false, how: "15% or more off MRP.", tone: "danger" },
  { code: "organic", label: "Organic", manual: false, how: "An organic or bio product (no licence, approved product by product).", tone: "neutral" },
];
export const BADGE_BY_CODE = Object.fromEntries(BADGES.map((b) => [b.code, b]));

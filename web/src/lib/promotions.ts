"use client";

/** Paid promotions of a vendor's listings in the farmer app (backend: app/modules/promotions). */

export type PlacementCode = "top_banner" | "home_feed";
export type PlacementChoice = PlacementCode | "both";
export type PlanCode = "daily" | "weekly" | "monthly";
export type Tag = "offer" | "new" | "none";
export type PromotionStatus =
  | "in_review"
  | "rejected"
  | "pending_payment"
  | "scheduled"
  | "live"
  | "paused"
  | "ended"
  | "cancelled"
  | "removed";

export type PromoteOptions = {
  vendor_name: string;
  placements: { code: PlacementCode; name: string; description: string; rates: Record<PlanCode, number> }[];
  plans: { code: PlanCode; name: string; days: number; max_quantity: number }[];
  both_discount_percent: number;
  gst_percent: number;
  max_days: number;
  max_start_ahead_days: number;
  today: string;
  listings: PromotableListing[];
  /** Admin only: every district, so an ad can run anywhere (new ones are added to the vendor and the product). */
  all_districts?: { code: string; name: string; state: "AP" | "TG" }[];
};

export type PromotableListing = {
  id: string;
  name: string;
  brand: string | null;
  kind: string;
  image_url: string | null;
  hidden_reason: string | null;
  variants: { id: string; label: string; mrp_paise: number | null; price_paise: number; stock_qty: number | null }[];
  districts: { code: string; name: string }[];
};

export type Quote = {
  days: number;
  rate_paise: number;
  subtotal_paise: number;
  discount_paise: number;
  gst_paise: number;
  total_paise: number;
};

export type Payment = {
  id: string;
  receipt_no: string;
  amount_paise: number;
  /** Online: upi, card, netbanking. Collected by the team: cash, upi, bank, cheque. A free ad: free. */
  method: string;
  method_name: string;
  method_detail: string;
  gateway: string;
  gateway_order_id: string;
  gateway_payment_id: string;
  status: string;
  paid_by_name: string | null;
  paid_by_email: string | null;
  paid_at: string;
};

/** The vendor's own words on the ad, in Telugu. */
export type AdTelugu = { vendor_name?: string; brand?: string; unit?: string; headline?: string };

export type Promotion = {
  id: string;
  listing_id: string;
  product_name: string;
  brand: string | null;
  kind: string;
  image_url: string | null;
  pack_label: string;
  tag: Tag;
  tag_name: string;
  headline: string | null;
  /** The ad in Telugu, per field; a missing field is shown to Telugu farmers in English. */
  telugu: AdTelugu & { title?: string };
  /** The fields the vendor wrote in Telugu themselves (the rest were translated automatically). */
  telugu_typed: (keyof AdTelugu)[];
  mrp_paise: number | null;
  price_paise: number;
  offer_price_paise: number | null;
  discount_percent: number | null;
  placement: PlacementChoice;
  placement_name: string;
  plan: PlanCode;
  plan_name: string;
  quantity: number;
  days: number;
  district_codes: string[];
  district_names: string[];
  start_date: string;
  rate_paise: number;
  subtotal_paise: number;
  discount_paise: number;
  gst_paise: number;
  total_paise: number;
  status: PromotionStatus;
  starts_at: string | null;
  ends_at: string | null;
  paid_at: string | null;
  showing_reason: string | null;
  removed_at: string | null;
  removed_reason: string | null;
  /** Set: a free ad, and why. */
  complimentary_reason: string | null;
  paused_at: string | null;
  payment: Payment | null;
  created_at: string;
};

export type AdminPromotion = Promotion & {
  vendor_id: string;
  vendor_name: string;
  vendor_phone: string | null;
  created_by_name: string | null;
  created_by_user_id: string | null;
  removed_by_name: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  /** Why it was rejected. */
  review_note: string | null;
  /** Where the product is offered: the districts the ad can be moved to. */
  listing_districts: { code: string; name: string }[];
};

/** An approved vendor, for choosing whose ad to make. */
export type AdVendor = { id: string; name: string; phone: string | null; district: string | null };

/** The body that creates an ad (vendor checkout and admin panel). */
export type AdBody = {
  listing_id: string;
  variant_id: string;
  tag: Tag;
  offer_price_paise: number | null;
  headline: string | null;
  placement: PlacementChoice;
  plan: PlanCode;
  quantity: number;
  district_codes: string[];
  start_date: string | null;
  telugu: AdTelugu;
  /** Admin only: also add districts the vendor doesn't serve yet (to the vendor and the product). */
  add_districts?: boolean;
};

export const OFFLINE_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
] as const;

export type PromotionSummary = {
  revenue_paise: number;
  gst_paise: number;
  revenue_this_month_paise: number;
  paid_count: number;
  live_count: number;
  scheduled_count: number;
  pending_count: number;
  removed_count: number;
  vendors_count: number;
  review_count: number;
  two_person_approval: boolean;
};

export type Rate = {
  placement: PlacementCode;
  name: string;
  description: string;
  daily_paise: number;
  weekly_paise: number;
  monthly_paise: number;
};

export const STATUS: Record<PromotionStatus, { label: string; tone: "neutral" | "success" | "warning" | "danger" | "brand" }> = {
  in_review: { label: "Waiting for approval", tone: "warning" },
  rejected: { label: "Rejected", tone: "danger" },
  live: { label: "Live", tone: "success" },
  paused: { label: "Paused", tone: "neutral" },
  scheduled: { label: "Scheduled", tone: "brand" },
  pending_payment: { label: "Payment pending", tone: "warning" },
  ended: { label: "Ended", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  removed: { label: "Removed by Annadata", tone: "danger" },
};

/** "₹1,299" (no paise unless there are some). */
export const inr = (paise: number | null | undefined) =>
  paise == null ? "" : `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

export const fmtDateTime = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
    : "";

export const percentOff = (mrp: number | null | undefined, price: number | null | undefined) =>
  mrp && price && mrp > price ? Math.round(((mrp - price) * 100) / mrp) : null;

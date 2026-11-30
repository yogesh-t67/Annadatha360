/** Crop Passport, crops for sale and the rule book (backend: app/modules/produce, app/modules/croprules;
 * docs/api/crop-passport.md). Shared by the buyer pages, the admin pages and the public passport page. */

import type { Tone } from "@/components/ui";

export type CropRef = { code: string; name: string };
export type AdviceLevel = "danger" | "warning" | "info" | "ok";
export type Advice = { level: AdviceLevel; code: string; text: string; safe_from: string | null; reviewed: boolean };
export type SafetyBadge = "ok" | "warn" | "fail" | "unknown" | "pending";

export type Safety = {
  safe_from: string | null;
  harvested_on: string | null;
  no_banned: SafetyBadge;
  approved_only: SafetyBadge;
  waiting_respected: SafetyBadge;
  entries: number;
  verified_entries: number;
  edited_entries: number;
  advice: Advice[];
};

export type Place = { state: string | null; district: string | null; mandal: string | null; village: string | null };

export type EntryKind = "sowing" | "fertilizer" | "pesticide" | "disease" | "irrigation" | "harvest" | "photo";

export type PassportEntry = {
  id: number;
  kind: EntryKind | string;
  happened_on: string;
  day: number | null;
  name: string;
  quantity: number | null;
  unit: string | null;
  treatment: string | null;
  notes: string | null;
  source: string;
  verified: boolean;
  edited: boolean;
  product: string | null;
  product_status: "approved" | "restricted" | "banned" | null;
  check: string;
  advice: Advice[];
  photos: { url: string; thumb_url: string }[];
};

export type CropCheck = {
  taken_on: string;
  health_status: string | null;
  issue: string | null;
  photo: { url: string; thumb_url: string };
};

export type Passport = {
  /** Crop Diagnosis photos of this crop this season (healthy checks too). */
  crop_checks?: CropCheck[];
  plan_id: number;
  crop: CropRef | null;
  season: string;
  year: number;
  status: "active" | "harvested";
  sowing_date: string | null;
  acres: number | null;
  farmer_name: string;
  place: Place;
  safety: Safety;
  entries: PassportEntry[];
  share_url: string | null;
  disclaimer: string;
};

export type MyOffer = {
  public_id: string;
  price_per_unit: number;
  quantity: number;
  pickup_on: string | null;
  message: string | null;
  status: "pending" | "accepted" | "declined" | "lost" | "withdrawn" | string;
  created_at: string;
};

export type MarketListing = {
  public_id: string;
  crop: CropRef | null;
  quantity: number;
  unit: string;
  ready_on: string;
  asking_price: number | null;
  notes: string | null;
  status: "open" | "agreed" | "closed" | string;
  farmer_name: string;
  place: Place;
  safety: Safety | null;
  photo_thumbs: string[];
  offers: number;
  my_offer: MyOffer | null;
  created_at: string;
};

export type MarketDetail = MarketListing & {
  passport: Passport | null;
  my_offers: MyOffer[];
  farmer_phone: string | null;
};

export type AdminListing = MarketListing & { farmer_id: number; offers_total: number; accepted_buyer: string | null };

// ---------- rule book ----------

export type CropUse = { crop_code: string; target: string; dose: string | null; waiting_days: number | null };

export type RuleProduct = {
  id: number;
  name: string;
  kind: ProductKind;
  active_ingredient: string | null;
  brands: string | null;
  status: ProductStatus;
  status_note: string | null;
  source: string | null;
  uses: CropUse[];
  reviewed_at: string | null;
  reviewed_by: string | null;
  updated_at: string | null;
};

export type RuleTip = {
  id: number;
  crop_code: string;
  from_day: number;
  to_day: number;
  topic: TipTopic;
  title_en: string;
  title_te: string;
  body_en: string;
  body_te: string;
  source: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
};

export type RuleSummary = { products: number; products_unreviewed: number; banned: number; tips: number; tips_unreviewed: number };

export const PRODUCT_KINDS = ["insecticide", "fungicide", "herbicide", "fertilizer", "bio", "other"] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];
export const KIND_LABELS: Record<ProductKind, string> = {
  insecticide: "Insecticide",
  fungicide: "Fungicide",
  herbicide: "Herbicide",
  fertilizer: "Fertiliser",
  bio: "Bio / organic",
  other: "Other",
};

export const PRODUCT_STATUSES = ["approved", "restricted", "banned"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const PRODUCT_STATUS: Record<string, { label: string; tone: Tone }> = {
  approved: { label: "Approved", tone: "success" },
  restricted: { label: "Restricted", tone: "warning" },
  banned: { label: "Banned", tone: "danger" },
};

export const TIP_TOPICS = ["fertilizer", "pest", "irrigation", "harvest", "general"] as const;
export type TipTopic = (typeof TIP_TOPICS)[number];
export const TOPIC_LABELS: Record<TipTopic, string> = {
  fertilizer: "Fertiliser",
  pest: "Pests & disease",
  irrigation: "Water",
  harvest: "Harvest",
  general: "General",
};

/** Used when /api/crops can't be reached: the backend's crop codes. */
export const FALLBACK_CROPS = [
  "paddy", "maize", "jowar", "red_gram", "bengal_gram", "black_gram", "green_gram", "groundnut", "sunflower", "castor",
  "oil_palm", "cotton", "sugarcane", "chilli", "turmeric", "tomato", "onion", "mango", "banana",
].map((code) => ({ code, name: code.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) }));

/** The crop list for pickers (public on the backend, through /api/crops). */
export async function loadCrops(): Promise<CropRef[]> {
  try {
    const res = await fetch("/api/crops");
    if (!res.ok) return FALLBACK_CROPS;
    const rows = (await res.json()) as CropRef[];
    return rows.length ? rows.map((c) => ({ code: c.code, name: c.name })).sort((a, b) => a.name.localeCompare(b.name)) : FALLBACK_CROPS;
  } catch {
    return FALLBACK_CROPS;
  }
}

// ---------- display helpers ----------

/** The three things a buyer wants to know, with plain words for each state. */
export const SAFETY_CHECKS = [
  { key: "no_banned", label: "No banned chemicals" },
  { key: "approved_only", label: "Approved for this crop" },
  { key: "waiting_respected", label: "Waiting period respected" },
] as const;

const BADGE: Record<SafetyBadge, { tone: Tone; word: string }> = {
  ok: { tone: "success", word: "Yes" },
  warn: { tone: "warning", word: "Check" },
  fail: { tone: "danger", word: "No" },
  unknown: { tone: "neutral", word: "Not known" },
  pending: { tone: "info", word: "Still waiting" },
};

export function safetyBadge(b: SafetyBadge | undefined) {
  return BADGE[b ?? "unknown"] ?? BADGE.unknown;
}

/** "No banned chemicals" when ok, "Banned chemicals: No" style otherwise. */
export function safetyText(label: string, b: SafetyBadge) {
  return b === "ok" ? label : `${label}: ${safetyBadge(b).word.toLowerCase()}`;
}

export function isSafe(s: Safety | null) {
  return !!s && s.no_banned === "ok" && s.approved_only === "ok" && (s.waiting_respected === "ok" || s.waiting_respected === "pending");
}

export const ADVICE_LOOK: Record<AdviceLevel, string> = {
  danger: "border-danger/30 bg-danger-bg text-danger",
  warning: "border-warning/30 bg-warning-bg text-warning",
  info: "border-info/20 bg-info-bg text-info",
  ok: "border-success/30 bg-success-bg text-success",
};

export const ENTRY_LABELS: Record<string, string> = {
  sowing: "Sowing",
  fertilizer: "Fertiliser",
  pesticide: "Spray",
  disease: "Pest / disease",
  irrigation: "Water",
  harvest: "Harvest",
  photo: "Field photo",
};

export const UNIT_LABELS: Record<string, string> = { quintal: "quintal", kg: "kg", tonne: "tonne" };

export const SEASON_LABELS: Record<string, string> = { kharif: "Kharif", rabi: "Rabi", zaid: "Zaid", summer: "Summer" };

export const OFFER_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Waiting for farmer", tone: "info" },
  accepted: { label: "Accepted", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  lost: { label: "Farmer chose another buyer", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const LISTING_STATUS: Record<string, { label: string; tone: Tone }> = {
  open: { label: "For sale", tone: "success" },
  agreed: { label: "Agreed", tone: "brand" },
  closed: { label: "Closed", tone: "neutral" },
};

export const day = (iso: string | null | undefined) =>
  iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const qty = (n: number, unit: string) => `${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ${UNIT_LABELS[unit] ?? unit}${n === 1 || unit === "kg" ? "" : "s"}`;

export const placeText = (p: Place, withVillage = true) =>
  [withVillage ? p.village : null, p.mandal, p.district].filter(Boolean).join(", ");

export function cropName(c: CropRef | null) {
  return c?.name ?? "Crop";
}

/** Photo links in a passport point at the API (/api/v1/crop-history/photos/12?size=…&sig=…), which the browser
 * can't reach; /api/crop-photo/12?… forwards them. */
export function photoSrc(url: string): string {
  const m = url.match(/\/crop-history\/photos\/(\d+)(\?.*)?$/);
  return m ? `/api/crop-photo/${m[1]}${m[2] ?? ""}` : url;
}

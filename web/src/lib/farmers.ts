/** Admin view of farmers (backend: app/modules/farmers_admin/router.py). */

export type Count = { key: string; label: string; count: number };

export type FarmerStats = {
  total: number;
  new_7d: number;
  active_30d: number;
  blocked: number;
  guests: number;
  imported: number;
  not_joined: number; // imported, never logged in to the app
  by_district: Count[];
  by_crop: Count[];
  by_language: Count[];
};

export type FarmerRow = {
  id: number;
  name: string | null;
  phone: string; // full number ("Guest (no phone)" for guests)
  aadhaar: string | null; // "1234 5678 9012"
  aadhaar_valid: boolean | null; // false: fails the check digit, probably mistyped
  card_number: string | null;
  family_members: number | null;
  on_app: boolean; // logged in to the app at least once
  source: "app" | "import";
  state: string | null;
  district: string | null;
  mandal: string | null;
  village: string | null;
  crops: string[];
  language: string;
  joined: string;
  last_seen: string | null;
  blocked: boolean;
  guest: boolean;
};

export type FarmerPage = { total: number; items: FarmerRow[] };

export type FarmerStatus = "all" | "on_app" | "not_joined" | "imported" | "no_login" | "blocked" | "guest" | "active";

export type PlaceItem = {
  name: string;
  farmers: number;
  on_app: number;
  coordinator_name?: string | null;
  coordinator_phone?: string | null;
};

export type Places = {
  level: "district" | "mandal" | "village";
  district: string | null;
  mandal: string | null;
  items: PlaceItem[];
  unknown: number; // farmers without a place at this level
};

export type ImportRow = {
  row: number;
  block: string | null;
  card_number: string | null;
  name: string | null;
  phone: string | null;
  aadhaar: string | null;
  aadhaar_valid: boolean | null;
  crop: string | null;
  crop_code: string | null;
  family_members: number | null;
  village_input: string | null;
  village: string | null;
  mandal: string | null;
  problems: string | null;
  pesticide_company: string | null;
  status: "new" | "update" | "no_login" | "error" | "skip";
  phone_note: string | null;
  messages: string[];
  farmer_id: number | null;
};

export type ImportPreview = {
  district: string;
  rows: ImportRow[];
  villages: {
    title: string | null;
    village: string | null;
    mandal: string | null;
    coordinator_name: string | null;
    coordinator_phone: string | null;
    rows: number;
  }[];
  summary: { new: number; update: number; no_login: number; error: number; skip: number; warnings: number };
  import_id: number | null;
};

export type FarmerImport = {
  id: number;
  filename: string;
  district: string;
  uploaded_by: string | null;
  created_at: string;
  rows: number;
  created: number;
  updated: number;
  skipped: number;
};

export type CropPhoto = { id: number; width: number; height: number };

export type CropRecord = {
  id: number;
  kind: "fertilizer" | "disease" | "photo";
  happened_on: string;
  crop: { code: string; name: string } | null;
  name: string;
  quantity: string | null;
  unit: string | null;
  treatment: string | null;
  notes: string | null;
  source: string;
  verified: boolean;
  photos: CropPhoto[];
};

export type FarmerDetail = {
  id: number;
  name: string | null;
  phone: string; // full number
  aadhaar: string | null;
  aadhaar_valid: boolean | null;
  card_number: string | null;
  family_members: number | null;
  problems: string | null;
  pesticide_company: string | null;
  source: "app" | "import";
  imported_from: string | null; // "file.xlsx, 24 Nov 2026"
  on_app: boolean;
  coordinator_name: string | null;
  coordinator_phone: string | null;
  primary_crop_code: string | null;
  guest: boolean;
  language: string;
  state: string | null;
  district: string | null;
  mandal: string | null;
  village: string | null;
  primary_crop: string | null;
  joined: string;
  last_seen: string | null;
  signed_in_phones: number;
  blocked: boolean;
  blocked_at: string | null;
  blocked_reason: string | null;
  farms: { id: number; name: string; crop: string | null; acres: string; stage: string | null }[];
  counts: Record<"farms" | "crop_history" | "diagnoses" | "orders" | "chats", number>;
  crop_history: CropRecord[];
  diagnoses: { id: number; problem: string; health: string; crop: string | null; at: string }[];
  orders: { id: number; status: string; total_rupees: number; items: number; at: string }[];
};

export const LANGUAGE_NAMES: Record<string, string> = { te: "Telugu", en: "English" };
export const STATE_NAMES: Record<string, string> = { AP: "Andhra Pradesh", TG: "Telangana" };

/** tel: link for a stored number (+91… or 10 digits). */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** +919876543210 → "98765 43210"; anything else unchanged. */
/** Imported without a usable phone: the API sends "No login: <why>" instead of a number. */
export const noLogin = (phone: string) => phone.startsWith("No login");

export function phoneText(phone: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return m ? `${m[1]} ${m[2]}` : phone;
}

export const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** "today", "3 days ago", "2 months ago". */
export function ago(iso: string | null): string {
  if (!iso) return "never";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months < 12 ? `${months} month${months === 1 ? "" : "s"} ago` : `${Math.floor(months / 12)} yr ago`;
}

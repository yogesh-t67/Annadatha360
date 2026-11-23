/** Admin view of farmers (backend: app/modules/farmers_admin/router.py). */

export type Count = { key: string; label: string; count: number };

export type FarmerStats = {
  total: number;
  new_7d: number;
  active_30d: number;
  blocked: number;
  guests: number;
  by_district: Count[];
  by_crop: Count[];
  by_language: Count[];
};

export type FarmerRow = {
  id: number;
  name: string | null;
  phone: string; // masked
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
  phone: string;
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

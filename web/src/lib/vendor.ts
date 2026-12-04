"use client";

import { api, type Schemas } from "./api";

export type DocumentRef = Schemas["DocumentRef"];
/** An "other" licence is named by the vendor and comes with a testing report instead of a required copy. */
export type Licence = Schemas["LicenceOut"] & { other_name?: string | null; test_report?: DocumentRef | null };
/** The address in the base type is the corporate one; manufacturers also give a factory address. */
export type Vendor = Omit<Schemas["VendorOut"], "licences"> & {
  licences: Licence[];
  is_manufacturer?: boolean;
  factory_address_line?: string | null;
  factory_state?: string | null;
  factory_district_code?: string | null;
  factory_pincode?: string | null;
};

/** What the registration and application forms can choose from (GET /erp/vendor-options). */
export type VendorOptions = {
  capabilities: { code: string; name: string; group: string; licences: string[] }[];
  licence_types: Record<string, string>;
  business_types: string[];
  districts: { code: string; name: string; state: "AP" | "TG" }[];
};

export const STATE_NAMES = { AP: "Andhra Pradesh", TG: "Telangana" } as const;

export const BUSINESS_TYPE_LABELS: Record<string, string> = {
  proprietorship: "Proprietorship",
  partnership: "Partnership",
  llp: "LLP",
  private_limited: "Private limited company",
  public_limited: "Public limited company",
  cooperative: "Cooperative society",
  other: "Other",
};

export const GROUP_LABELS: Record<string, string> = {
  products: "Products to sell",
  services: "Services",
};

export const STATUS_LABELS: Record<string, { label: string; tone: "neutral" | "success" | "warning" | "danger" | "brand" }> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Submitted", tone: "brand" },
  under_review: { label: "Under review", tone: "brand" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Needs changes", tone: "warning" },
  suspended: { label: "Suspended", tone: "danger" },
};

/** Opens a private document in a new tab through a short-lived link. */
export async function viewDocument(documentId: string) {
  const tab = window.open("", "_blank"); // opened right away, so pop-up blockers allow it
  try {
    const { url } = await api<{ url: string }>(`/documents/${documentId}/view-link`, { method: "POST" });
    const path = url.replace(/^\/api\/v1\/erp\//, "/api/erp/");
    if (tab) tab.location.href = path;
    else window.location.assign(path);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

export async function uploadDocument(kind: string, file: File): Promise<DocumentRef> {
  const form = new FormData();
  form.append("kind", kind);
  form.append("file", file);
  const doc = await api<Schemas["DocumentOut"]>("/documents", { form });
  return { id: doc.id, kind: doc.kind, filename: doc.filename };
}

/** Which application step each checklist item belongs to. */
export function stepOf(code: string): string {
  if (code === "capabilities") return "offerings";
  if (code === "service_areas") return "areas";
  if (code === "bank_account") return "bank";
  if (code.startsWith("licence") || code.startsWith("test_report")) return "licences";
  return "business";
}

/** Backend media URLs (/api/v1/media/...) are served through the web app at /api/media/... */
export const mediaUrl = (url: string) => url.replace(/^\/api\/v1\/media\//, "/api/media/");

export const rupees = (paise: number | null | undefined) =>
  paise == null ? "" : `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

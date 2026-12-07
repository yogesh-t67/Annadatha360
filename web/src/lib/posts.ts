import type { Tone } from "@/components/ui";

export type PostKind = "news" | "story";
export type PostStatus = "in_review" | "published" | "rejected" | "archived";

export type PostText = { en: string; te: string | null };

export type AdminPost = {
  id: string;
  kind: PostKind;
  status: PostStatus;
  live: boolean;
  title: PostText;
  summary: PostText;
  body: PostText;
  image_key: string | null;
  image_url: string | null;
  source_name: string | null;
  source_url: string | null;
  districts: { code: string; name: string; state: "AP" | "TG" }[];
  crop_code: string | null;
  stages: string[];
  farmer_name: string | null;
  farmer_place: string | null;
  consent_note: string | null;
  sample: boolean;
  expires_on: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
};

export type PostOptions = {
  districts: { code: string; name: string; state: "AP" | "TG" }[];
  crops: { code: string; name: string }[];
};

/** What the editor sends (POST and PUT /admin/posts). */
export type PostInput = {
  kind: PostKind;
  title_en: string;
  title_te: string;
  summary_en: string;
  summary_te: string;
  body_en: string;
  body_te: string;
  image_key: string | null;
  source_name: string;
  source_url: string;
  district_codes: string[];
  crop_code: string;
  stages: string[];
  farmer_name: string;
  farmer_place: string;
  consent_note: string;
  expires_on: string;
};

export const KIND_LABEL: Record<PostKind, string> = { news: "News", story: "Success story" };

/** The status as the team reads it; a published post past its last day shows as "Expired". */
export function postStatus(p: AdminPost): { label: string; tone: Tone } {
  if (p.status === "published") return p.live ? { label: "In the app", tone: "success" } : { label: "Expired", tone: "neutral" };
  if (p.status === "in_review") return { label: "Waiting for approval", tone: "warning" };
  if (p.status === "rejected") return { label: "Sent back", tone: "danger" };
  return { label: "Taken down", tone: "neutral" };
}

export function emptyInput(kind: PostKind): PostInput {
  return {
    kind,
    title_en: "",
    title_te: "",
    summary_en: "",
    summary_te: "",
    body_en: "",
    body_te: "",
    image_key: null,
    source_name: "",
    source_url: "",
    district_codes: [],
    crop_code: "",
    stages: [],
    farmer_name: "",
    farmer_place: "",
    consent_note: "",
    expires_on: "",
  };
}

export function inputOf(p: AdminPost): PostInput {
  return {
    kind: p.kind,
    title_en: p.title.en,
    title_te: p.title.te ?? "",
    summary_en: p.summary.en,
    summary_te: p.summary.te ?? "",
    body_en: p.body.en,
    body_te: p.body.te ?? "",
    image_key: p.image_key,
    source_name: p.source_name ?? "",
    source_url: p.source_url ?? "",
    district_codes: p.districts.map((d) => d.code),
    crop_code: p.crop_code ?? "",
    stages: p.stages ?? [],
    farmer_name: p.farmer_name ?? "",
    farmer_place: p.farmer_place ?? "",
    consent_note: p.consent_note ?? "",
    expires_on: p.expires_on ?? "",
  };
}

/** Empty boxes go to the API as null (the backend treats blank the same way). */
export function payload(input: PostInput) {
  const blank = (v: string) => v.trim() || null;
  return {
    ...input,
    title_te: blank(input.title_te),
    summary_te: blank(input.summary_te),
    body_te: blank(input.body_te),
    source_name: blank(input.source_name),
    source_url: blank(input.source_url),
    crop_code: blank(input.crop_code),
    stages: input.crop_code.trim() ? input.stages : [],
    farmer_name: blank(input.farmer_name),
    farmer_place: blank(input.farmer_place),
    consent_note: blank(input.consent_note),
    expires_on: blank(input.expires_on),
  };
}

/** Crop stages a post can be for (the farm's growth stage codes), in season order. */
export const STAGES: { code: string; label: string }[] = [
  { code: "land_preparation", label: "Land preparation" },
  { code: "sowing", label: "Sowing" },
  { code: "germination", label: "Germination" },
  { code: "vegetative", label: "Growing" },
  { code: "flowering", label: "Flowering" },
  { code: "fruiting", label: "Fruiting" },
  { code: "maturity", label: "Ready to harvest" },
  { code: "harvested", label: "Harvested" },
];

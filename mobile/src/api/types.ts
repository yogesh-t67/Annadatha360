/** Response shapes from docs/api/*.md. Only the endpoints the app calls so far. */

export type Language = 'en' | 'te' | 'hi' | 'ta' | 'kn' | 'mr' | 'gu';

export interface CropRef {
  code: string;
  name: string;
}

export interface Farmer {
  id: number;
  phone: string;
  name: string | null;
  preferred_language: Language;
  location: {
    state: 'AP' | 'TG' | null;
    district: string | null;
    mandal: string | null;
    village: string | null;
    latitude: number | null;
    longitude: number | null;
  };
  primary_crop: CropRef | null;
  profile_complete: boolean;
  /** True for a profile an admin imported (farmer list) that the farmer hasn't confirmed yet ("Is this you?"). */
  needs_confirmation?: boolean;
  /** Local Government Directory codes (same as /places), null when typed or unknown. */
  mandal_code?: number | null;
  village_code?: number | null;
  created_at: string;
}

export interface FarmerUpdate {
  name?: string;
  preferred_language?: Language;
  primary_crop_code?: string | null;
  location?: Partial<Farmer['location']>;
}

export interface OtpRequestOut {
  phone: string;
  expires_in: number;
  resend_after: number;
}

export interface LoginOut {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
  expires_in: number;
  is_new_user: boolean;
  farmer: Farmer;
}

export type GrowthStage =
  | 'land_preparation'
  | 'sowing'
  | 'germination'
  | 'vegetative'
  | 'flowering'
  | 'fruiting'
  | 'maturity'
  | 'harvested';

export interface FieldIn {
  name: string;
  crop_code?: string | null;
  acreage: number;
  growth_stage?: GrowthStage | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface FieldOut extends Omit<FieldIn, 'crop_code'> {
  id: number;
  crop: CropRef | null;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface ChatThread {
  id: number;
  title: string;
  field_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface AskOut {
  thread: ChatThread;
  message: ChatMessage;
  reply: ChatMessage;
}

// ---- Weather (docs/api/weather.md) ----

export type WeatherCondition =
  | 'clear'
  | 'partly_cloudy'
  | 'overcast'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy_rain'
  | 'snow'
  | 'thunderstorm'
  | 'unknown';

export interface WeatherAlert {
  type: 'heavy_rain' | 'heat' | 'strong_wind' | 'thunderstorm';
  severity: 'advisory' | 'watch' | 'warning';
  date: string;
  value: number | null;
  unit: string | null;
}

export interface DayForecast {
  date: string;
  condition: WeatherCondition;
  weather_code: number;
  temp_max_c: number | null;
  temp_min_c: number | null;
  precipitation_mm: number | null;
  precipitation_probability: number | null;
  wind_max_kmh: number | null;
  humidity_mean: number | null;
  good_for_spraying: boolean;
}

// ---- Crop diagnosis (docs/api/diagnosis.md) ----

export type IssueCategory =
  | 'disease'
  | 'pest'
  | 'nutrient_deficiency'
  | 'water_stress'
  | 'weather_damage'
  | 'weed'
  | 'other'
  | 'none';

export type ActionType = 'cultural' | 'organic' | 'chemical' | 'monitor';

/** Free-text fields are in the farmer's language; enums are codes the app translates. */
export interface DiagnosisResult {
  is_plant_image: boolean;
  image_quality: 'good' | 'poor';
  crop_identified: string;
  matches_expected_crop: boolean;
  health_status: 'healthy' | 'problem_found' | 'uncertain';
  issue: { name: string; category: IssueCategory; confidence: 'low' | 'medium' | 'high' };
  symptoms: string[];
  actions: { step: string; type: ActionType }[];
  prevention: string[];
  consult_expert: boolean;
  summary: string;
  /** English words for finding products that help (problem name, advised chemicals). */
  product_search?: string[];
}

export interface DiagnosisOut {
  id: number;
  field_id: number | null;
  crop: CropRef | null;
  language: string;
  notes: string | null;
  result: DiagnosisResult;
  created_at: string;
  /** Set when the problem found was added to the farmer's crop history (with the photo). */
  history_record_id?: number | null;
}

// ---- Crop history (docs/api/crop-history.md) ----

/** What the farmer can log (docs/api/crop-passport.md). Name is required for fertilizer / pesticide / disease. */
export type RecordKind = 'sowing' | 'fertilizer' | 'pesticide' | 'disease' | 'irrigation' | 'harvest';
/** photo: a field photo the AI couldn't name (the farmer can relabel it). */
export type CropRecordKind = RecordKind | 'photo';
export const NAME_REQUIRED: readonly CropRecordKind[] = ['fertilizer', 'pesticide', 'disease'];
export type CropRecordUnit = 'kg' | 'g' | 'bag' | 'litre' | 'ml' | 'packet' | 'quintal' | 'tonne';

/** What the rule book says about an entry; `text` is already in the farmer's language. */
export type AdviceLevel = 'danger' | 'warning' | 'info' | 'ok';
export interface AdviceOut {
  level: AdviceLevel;
  /** banned, restricted, not_for_crop, waiting, approved, unknown, harvest_too_early, harvest_ok, wait_countdown, no_spray_today */
  code: string;
  text: string;
  safe_from: string | null;
  /** false: the rule behind it hasn't been checked by our agronomist yet. */
  reviewed: boolean;
}
export type Season = 'kharif' | 'rabi' | 'summer';

export interface CropPhotoOut {
  id: number;
  /** Server paths (/api/v1/...); load with the bearer token, see components/AuthImage. */
  url: string;
  thumb_url: string;
  width: number;
  height: number;
}

export interface CropRecordOut {
  id: number;
  kind: CropRecordKind;
  happened_on: string; // YYYY-MM-DD
  season: Season;
  season_year: number;
  field_id: number | null;
  crop: CropRef | null;
  name: string;
  quantity: string | null; // decimal as text, e.g. "2.00"
  unit: CropRecordUnit | null;
  treatment: string | null;
  notes: string | null;
  source: 'snap' | 'farmer' | 'diagnosis' | 'shop';
  /** Bought through the app's shop. */
  verified: boolean;
  diagnosis_id: number | null;
  /** The season it belongs to (entries on a farm). */
  plan_id: number | null;
  /** Rule-book product picked or matched. */
  product_id: number | null;
  product: string | null;
  advice: AdviceOut[];
  /** Pesticide: harvest only from this day (YYYY-MM-DD). */
  safe_from: string | null;
  /** The season is finished: the entry can't be changed. */
  locked: boolean;
  photos: CropPhotoOut[];
  created_at: string;
}

export interface CropRecordFields {
  kind?: CropRecordKind;
  product_id?: number | null;
  happened_on?: string;
  field_id?: number | null;
  name?: string;
  quantity?: string | null;
  unit?: CropRecordUnit | null;
  treatment?: string | null;
  notes?: string | null;
}

export interface ShopPurchaseOut {
  order_item_id: number;
  order_id: number;
  name: string;
  pack_size: string;
  quantity: number;
  ordered_on: string;
}

export interface ForecastOut {
  latitude: number;
  longitude: number;
  days: DayForecast[];
  alerts: WeatherAlert[];
}

// ---- Market prices (docs/api/market-prices.md) ----

export interface MarketPrice {
  crop: CropRef;
  commodity: string;
  variety: string;
  grade: string;
  market: string;
  district: string;
  state: 'AP' | 'TG';
  arrival_date: string;
  unit: string;
  currency: string;
  min_price: number | null;
  max_price: number | null;
  modal_price: number;
  previous: { arrival_date: string; modal_price: number } | null;
  change: number | null;
  change_pct: number | null;
  trend: 'up' | 'down' | 'flat' | null;
}

export interface MarketPricesOut {
  as_of: string | null;
  prices: MarketPrice[];
}

// ---- Government schemes (docs/api/schemes.md) ----

export interface SchemeSummary {
  id: number;
  slug: string;
  authority: 'central' | 'state';
  state: 'AP' | 'TG' | null;
  category: 'income_support' | 'insurance' | 'credit' | 'subsidy' | 'soil' | 'irrigation' | 'other';
  name: string;
  summary: string;
  possibly_eligible: boolean | null;
  last_verified_on: string;
}

export interface SchemeDetail extends SchemeSummary {
  benefits: string | null;
  eligibility: string[];
  documents: string[];
  steps: string[];
  application_url: string | null;
  source_url: string;
}

// ---- Home (docs/api/advisory.md) ----

export interface AdvisorySummary {
  slug: string;
  crop: CropRef | null;
  growth_stage: GrowthStage | null;
  category: 'nutrition' | 'pest_disease' | 'irrigation' | 'weed' | 'harvest' | 'weather' | 'general';
  title: string;
  last_verified_on: string;
  relevance: 'your_field' | 'your_crop' | 'general';
}

export interface HomeOut {
  farmer: Farmer;
  weather: { today: DayForecast; alerts: WeatherAlert[] } | null;
  latest_advisory: AdvisorySummary | null;
  primary_crop_price: MarketPrice | null;
  fields_count: number;
}

/** A vendor's listing shown as a banner ad on Home (GET /ads), already in the farmer's language. */
/** A vendor's paid promotion (GET /ads). */
export interface AdOut {
  /** The promotion. */
  id: string;
  listing_id: string;
  kind: 'product' | 'rental' | 'service' | 'labour';
  title: string;
  brand: string | null;
  vendor_name: string;
  /** Path on the API host, e.g. /api/v1/media/catalog/…; null when the vendor added no photo. */
  image_url: string | null;
  /** The offer price when there is one. */
  price_paise: number;
  mrp_paise: number | null;
  discount_percent: number | null;
  /** The pack or rate: "10 kg bag", "Per acre". */
  unit: string;
  enquiry_only: boolean;
  tag: 'offer' | 'new' | 'none';
  /** The vendor's short line, e.g. "Kharif special". */
  headline: string | null;
  /** Where it was paid to show. */
  placements: ('top_banner' | 'home_feed')[];
}

/** A tapped ad's page (GET /ads/{id}): the product in full and who sells it. */
export interface AdPageOut extends AdOut {
  /** Every photo, paths on the API host. */
  images: string[];
  /** Category details; labels are English ("Variety / hybrid name"). */
  details: { label: string; value: string }[];
  /** Crops it is meant for; empty = any crop. */
  crop_codes: string[];
  /** Every pack or rate on the listing; `advertised` is the one the ad is for (at the offer price). */
  packs: { label: string; price_paise: number; mrp_paise: number | null; in_stock: boolean; advertised: boolean }[];
  seller: {
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    /** English district name. */
    district: string | null;
    state: 'AP' | 'TG' | null;
    pincode: string | null;
  };
}

/** A mandal or village (GET /places/…), with its Local Government Directory code. */
export interface PlaceOut {
  code: number;
  name: string;
  /** Not every place has a Telugu name in the directory; show `name` then. */
  name_te: string | null;
}

// ---- Crop Passport, rule book, selling (docs/api/crop-passport.md) ----

/** GET /rules/products: a product to pick when logging a spray or fertiliser. */
export interface RuleProductOut {
  id: number;
  name: string;
  kind: string;
  brands: string | null;
  status: 'approved' | 'restricted' | 'banned';
  status_note: string | null;
  /** Approved on the crop asked for. */
  for_crop: boolean;
  target: string | null;
  dose: string | null;
  waiting_days: number | null;
  reviewed: boolean;
}

/** A crop-stage tip by days since sowing. */
export interface TipOut {
  id: number;
  plan_id: number;
  crop_code: string;
  day: number;
  from_day: number;
  to_day: number;
  topic: string;
  title: string;
  body: string;
  /** Starts within the next week. */
  upcoming: boolean;
  reviewed: boolean;
}

/** GET /farm/advice */
export interface FarmAdviceOut {
  alerts: AdviceOut[];
  tips: TipOut[];
}

export type SafetyBadge = 'ok' | 'warn' | 'fail' | 'unknown' | 'pending';

export interface SeasonSafety {
  /** The last spray's waiting period ends then (null: nothing to wait for now). */
  safe_from: string | null;
  harvested_on: string | null;
  no_banned: SafetyBadge;
  approved_only: SafetyBadge;
  waiting_respected: SafetyBadge;
  entries: number;
  verified_entries: number;
  edited_entries: number;
  advice: AdviceOut[];
}

/** GET /seasons */
export interface SeasonOut {
  plan_id: number;
  field_id: number;
  field_name: string | null;
  crop: CropRef | null;
  season: Season;
  year: number;
  status: 'active' | 'harvested';
  sowing_date: string | null;
  /** Days since sowing. */
  day: number | null;
  safety: SeasonSafety;
  share_url: string | null;
  listing: { public_id: string; status: ListingStatus; pending_offers: number } | null;
}

export interface PassportEntry {
  id: number;
  kind: CropRecordKind;
  happened_on: string;
  /** Days after sowing. */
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
  product_status: string | null;
  check: 'ok' | 'banned' | 'not_for_crop' | 'unknown' | 'n/a';
  advice: AdviceOut[];
  /** Signed links on the API (no login needed), see components/AuthImage. */
  photos: { url: string; thumb_url: string }[];
}

/** GET /seasons/{plan_id}: the season's Crop Passport (owner view). */
export interface PassportOut {
  plan_id: number;
  crop: CropRef | null;
  season: Season;
  year: number;
  status: 'active' | 'harvested';
  sowing_date: string | null;
  acres: number | null;
  farmer_name: string;
  place: { state: string | null; district: string | null; mandal: string | null; village: string | null };
  safety: SeasonSafety;
  entries: PassportEntry[];
  share_url: string | null;
  disclaimer: string;
}

export type SaleUnit = 'quintal' | 'kg' | 'tonne';
export type ListingStatus = 'open' | 'agreed' | 'closed';

export interface ListingIn {
  plan_id?: number;
  crop_code?: string;
  quantity: number;
  unit: SaleUnit;
  ready_on: string;
  /** Rupees per unit; none: "make an offer". */
  asking_price?: number;
  notes?: string;
}

export interface OfferOut {
  public_id: string;
  /** The buyer's business name. */
  buyer: string;
  buyer_district: string | null;
  price_per_unit: number;
  quantity: number;
  pickup_on: string | null;
  message: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'lost';
  created_at: string;
  /** Only once the farmer accepted this offer. */
  contact_phone: string | null;
}

export interface ListingOut {
  public_id: string;
  plan_id: number | null;
  crop: CropRef | null;
  quantity: number;
  unit: SaleUnit;
  ready_on: string;
  asking_price: number | null;
  notes: string | null;
  status: ListingStatus;
  created_at: string;
  offers: OfferOut[];
}


// ---- AgriMart (backend/app/modules/mart): vendors' products, cart and orders ----

export interface MartVariantOut {
  /** The pack size's public id: what the cart refers to. */
  id: string;
  label: string;
  unit: string;
  price: number;
  mrp: number;
  discount_percent: number;
  stock: number;
  in_stock: boolean;
}

export interface MartProductOut {
  id: string;
  name: string;
  brand: string | null;
  /** seeds | fertilizers | pesticides | tools | irrigation | equipment_sale | animal_feed | veterinary | dairy */
  category: string;
  category_name: string;
  organic: boolean;
  crop_codes: string[];
  description: string | null;
  /** Photos first, then the pack label. Relative to the server origin. */
  images: string[];
  label_image: string | null;
  details: { label: string; value: string }[];
  variants: MartVariantOut[];
  from_price: number;
  licence_number: string | null;
  marketing_approval_state: 'AP' | 'TG' | null;
  has_quality_report: boolean;
  seller: string;
  enquiry_only: boolean;
  /** Set by Annadata's ranking: pinned, festival, best seller, new, offer, organic. */
  badges: MartBadge[];
}

export type MartBadge = 'annadata_choice' | 'festival_offer' | 'best_seller' | 'new' | 'offer' | 'organic';
export type MartSort = 'relevance' | 'price_low' | 'price_high' | 'new' | 'best_selling';

/** AgriMart's front page, already ranked by the server (GET /mart/home). */
/** AgriMart products for what a photo diagnosis found. `matched`: they name the problem; else the category's best. */
export interface DiagnosisProductsOut {
  category: string | null;
  matched: boolean;
  products: MartProductOut[];
}

export interface MartHomeOut {
  featured: MartProductOut[];
  best_sellers: MartProductOut[];
  new: MartProductOut[];
  offers: MartProductOut[];
  for_crop: MartProductOut[];
  crop: string | null;
}

export interface MartCartLineOut {
  variant_id: string;
  listing_id: string;
  name: string;
  brand: string | null;
  pack: string;
  category: string;
  image: string | null;
  unit_price: number;
  mrp: number;
  quantity: number;
  line_total: number;
  available: boolean;
  stock: number;
}

export interface MartCartOut {
  items: MartCartLineOut[];
  item_count: number;
  total: number;
  mrp_total: number;
  savings: number;
  /** Flat delivery charge per order (0 for an empty cart). */
  delivery_fee: number;
  /** Items plus delivery: what the farmer pays. */
  payable: number;
}

export interface MartAddress {
  name: string;
  phone: string;
  line1: string;
  village?: string | null;
  mandal?: string | null;
  district: string;
  state: 'AP' | 'TG';
  pincode: string;
}

export type MartFulfilment = 'pending' | 'packed' | 'shipped' | 'delivered' | 'cancelled';

export interface MartOrderLine {
  product_id: number | null;
  variant_id: number | null;
  category: string | null;
  image: string | null;
  fulfilment: MartFulfilment;
  name: string;
  pack_size: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface MartOrderOut {
  id: number;
  status: string;
  payment_method: 'online' | 'cod';
  items: MartOrderLine[];
  /** What the farmer pays: items plus delivery. */
  total: number;
  delivery_fee: number;
  mrp_total: number;
  savings: number;
  delivery_address: MartAddress;
  payment: { provider: 'razorpay' | 'fake'; key_id: string; provider_order_id: string; amount_paise: number } | null;
  pay_by: string | null;
  paid_at: string | null;
  created_at: string;
}

// ---- News and success stories (GET /posts), written by Annadata's team ----

export type PostKind = 'news' | 'story';

/** A news item or success story on Home and in the lists, already in the app's language. */
export interface PostCardOut {
  id: string;
  kind: PostKind;
  title: string;
  summary: string;
  /** Relative to the server, e.g. /api/v1/media/catalog/…; null when there is no picture. */
  image_url: string | null;
  /** News: where it comes from ("Dept. of Agriculture, AP"). */
  source_name: string | null;
  crop: { code: string; name: string } | null;
  /** Story: the farmer's first name and village / district. */
  farmer_name: string | null;
  farmer_place: string | null;
  /** Made-up demo content: shown with a "Sample" label. */
  sample: boolean;
  published_at: string;
}

export interface PostOut extends PostCardOut {
  /** Plain text; paragraphs separated by a blank line. */
  body: string;
  source_url: string | null;
}

// ---- Crop guide (GET /farm/guide): every step from sowing to harvest ----

export type GuideStepState = 'done' | 'now' | 'next' | 'later';

export interface GuideStep {
  id: number;
  /** Days after sowing. */
  from_day: number;
  to_day: number;
  /** Calendar dates (YYYY-MM-DD) once the sowing date is known. */
  start_on: string | null;
  end_on: string | null;
  topic: 'fertilizer' | 'pest' | 'irrigation' | 'harvest' | 'general';
  title: string;
  body: string;
  /** next: starts within two weeks. */
  state: GuideStepState;
  /** Checked by Annadata's team. */
  reviewed: boolean;
}

export interface CropGuideOut {
  plan_id: number;
  field_id: number;
  field_name: string | null;
  crop: { code: string; name: string } | null;
  /** null: ask "When did you sow?" and record a sowing entry. */
  sowing_date: string | null;
  day: number | null;
  /** About when the crop is ready (days after sowing). */
  harvest_day: number | null;
  steps: GuideStep[];
}

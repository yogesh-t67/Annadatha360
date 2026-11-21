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

/** photo: a field photo the AI couldn't name (the farmer can relabel it). */
export type CropRecordKind = 'fertilizer' | 'disease' | 'photo';
export type CropRecordUnit = 'kg' | 'g' | 'bag' | 'litre' | 'ml' | 'packet';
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
  photos: CropPhotoOut[];
  created_at: string;
}

export interface CropRecordFields {
  kind?: CropRecordKind;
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

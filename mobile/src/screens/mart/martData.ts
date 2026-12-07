import type { LucideIcon } from 'lucide-react-native';
import { Bug, Droplets, Leaf, Package, Shapes, Sprout, Wheat, Wrench } from 'lucide-react-native';

import { SERVER_ORIGIN } from '../../api/config';
import type { MartProductOut, MartVariantOut } from '../../api/types';
import type { PackLook } from './PackShot';

/** What AgriMart screens share: categories, the "what do you need help with" tiles, and small helpers. */

export type Lang = 'en' | 'te';
export type CategoryId = 'seeds' | 'fertilizers' | 'pesticides' | 'organic' | 'tools' | 'irrigation' | 'feed' | 'all';
export type ProblemId = 'pests' | 'weak' | 'sowing' | 'water';

export interface MartCategory {
  id: CategoryId;
  name: string;
  icon: LucideIcon;
  /** The category code the API filters on (the backend calls animal feed "animal_feed"). */
  api: string;
}

export const CATEGORIES: MartCategory[] = [
  { id: 'seeds', name: 'Seeds', icon: Sprout, api: 'seeds' },
  { id: 'fertilizers', name: 'Fertilizers', icon: Package, api: 'fertilizers' },
  { id: 'pesticides', name: 'Pesticides', icon: Bug, api: 'pesticides' },
  { id: 'organic', name: 'Organic', icon: Leaf, api: 'organic' },
  { id: 'tools', name: 'Tools', icon: Wrench, api: 'tools' },
  { id: 'irrigation', name: 'Irrigation', icon: Droplets, api: 'irrigation' },
  { id: 'feed', name: 'Animal feed', icon: Wheat, api: 'animal_feed' },
  { id: 'all', name: 'See all', icon: Shapes, api: 'all' },
];

/**
 * The front page's "What do you need?" tiles: the six things farmers buy most, each with a real product photo so
 * the tile is understood without reading. Animal feed and the rest are one tap away on the products page.
 */
export const NEEDS: { id: Exclude<CategoryId, 'feed' | 'all'>; image: number }[] = [
  { id: 'seeds', image: require('../../../assets/mart/products/paddy-seed.png') },
  { id: 'fertilizers', image: require('../../../assets/mart/products/dap-fertilizer.png') },
  { id: 'pesticides', image: require('../../../assets/mart/products/insecticide.png') },
  { id: 'organic', image: require('../../../assets/mart/products/vermicompost.png') },
  { id: 'tools', image: require('../../../assets/mart/products/battery-sprayer.png') },
  { id: 'irrigation', image: require('../../../assets/mart/products/drip-pipe.png') },
];

/** Shopping by what the farmer sees in the field. `categories` are the product categories that help. */
export const PROBLEMS: { id: ProblemId; en: string; te: string; icon: LucideIcon; categories: string[] }[] = [
  { id: 'pests', en: 'Pests on my crop', te: 'పంటకు పురుగులు', icon: Bug, categories: ['pesticides'] },
  { id: 'weak', en: 'Yellow leaves, weak growth', te: 'ఆకులు పసుపు, ఎదుగుదల తక్కువ', icon: Leaf, categories: ['fertilizers'] },
  { id: 'sowing', en: 'Getting ready to sow', te: 'విత్తడానికి సిద్ధం', icon: Sprout, categories: ['seeds'] },
  { id: 'water', en: 'Water and spraying', te: 'నీరు, పిచికారీ', icon: Droplets, categories: ['irrigation', 'tools'] },
];

/** Crop codes are the backend's (crops table). */
export const CROPS: { id: string; en: string; te: string }[] = [
  { id: 'paddy', en: 'Paddy', te: 'వరి' },
  { id: 'cotton', en: 'Cotton', te: 'పత్తి' },
  { id: 'chilli', en: 'Chilli', te: 'మిరప' },
];

export type MartFilter = 'all' | 'under500' | 'inStock' | (string & {});

export const langOf = (language: string): Lang => (language === 'te' ? 'te' : 'en');
export const rupees = (n: number) => '₹' + n.toLocaleString('en-IN');
export const saving = (v: MartVariantOut) => Math.max(0, v.mrp - v.price);

export function cheapest(p: MartProductOut): MartVariantOut {
  return [...p.variants].filter((v) => v.in_stock).sort((a, b) => a.price - b.price)[0] ?? p.variants[0];
}
export const firstInStockIndex = (p: MartProductOut) => Math.max(0, p.variants.findIndex((v) => v.in_stock));

/** Absolute address of a picture the API returned as a path (/api/v1/media/catalog/…). */
export const imageUrl = (path: string) => `${SERVER_ORIGIN}${path}`;

/** Pack sizes in Telugu units (kg, ml, L…), as the farmer reads them on the shelf. */
export function packLabel(label: string, lang: Lang): string {
  if (lang === 'en') return label;
  return label
    .replace(/(\d)\s*kg bag/i, '$1 కిలోల బస్తా')
    .replace(/(\d)\s*kg/i, '$1 కిలోలు')
    .replace(/(\d)\s*ml/i, '$1 మి.లీ')
    .replace(/(\d)\s*L$/i, '$1 లీటర్లు')
    .replace(/(\d)\s*g$/, '$1 గ్రా')
    .replace(/(\d)\s*m roll/i, '$1 మీ రోల్');
}

export const cropName = (code: string, lang: Lang) => CROPS.find((c) => c.id === code)?.[lang] ?? code;

/** Weight is worked out in grams and volume in millilitres, so packs and doses in different units still compare. */
export type Measure = { kind: 'weight' | 'volume'; amount: number };

const UNIT_TO_BASE: Record<string, { kind: Measure['kind']; factor: number }> = {
  g: { kind: 'weight', factor: 1 },
  kg: { kind: 'weight', factor: 1000 },
  ml: { kind: 'volume', factor: 1 },
  l: { kind: 'volume', factor: 1000 },
  litre: { kind: 'volume', factor: 1000 },
  litres: { kind: 'volume', factor: 1000 },
};

/** "25 kg bag", "500 ml", "1 L", "475 g" → how much is in the pack. Packs with no weight or volume ("100 m roll") give null. */
export function parsePack(label: string): Measure | null {
  const m = /(\d+(?:\.\d+)?)\s*(kg|g|ml|litres?|l)\b/i.exec(label);
  if (!m) return null;
  const u = UNIT_TO_BASE[m[2].toLowerCase()];
  return { kind: u.kind, amount: parseFloat(m[1]) * u.factor };
}

/** Price per kilo or per litre of a pack, e.g. "₹92/kg", so a bigger pack's value is clear. Null when the pack has no weight or volume. */
export function perUnitPrice(v: MartVariantOut): { amount: number; unit: 'kg' | 'L' } | null {
  const pack = parsePack(v.label);
  if (!pack || pack.amount <= 0) return null;
  return { amount: Math.round((v.price / pack.amount) * 1000), unit: pack.kind === 'weight' ? 'kg' : 'L' };
}

/** "10 kg per acre" in a product's details → how much to use on one acre. Anything not given per acre gives null. */
export function parseDosePerAcre(text: string): Measure | null {
  const m = /(\d+(?:\.\d+)?)\s*(kg|g|ml|litres?|l)\s*(?:per|\/)\s*acre/i.exec(text);
  if (!m) return null;
  const u = UNIT_TO_BASE[m[2].toLowerCase()];
  return { kind: u.kind, amount: parseFloat(m[1]) * u.factor };
}

/** How much a farm needs and how many packs of this size that is, or null when the units can't be compared. */
export function packsForAcres(dose: Measure, pack: Measure, acres: number): { need: Measure; packs: number } | null {
  if (dose.kind !== pack.kind || pack.amount <= 0 || acres <= 0) return null;
  const need = dose.amount * acres;
  return { need: { kind: dose.kind, amount: need }, packs: Math.max(1, Math.ceil(need / pack.amount - 1e-9)) };
}

/** 20000 g → "20 kg", 750 ml → "750 ml": a measure the way a farmer reads it. */
export function formatMeasure(m: Measure, lang: Lang): string {
  const big = m.amount >= 1000;
  const n = Number((big ? m.amount / 1000 : m.amount).toFixed(1));
  const unit =
    m.kind === 'weight' ? (big ? (lang === 'te' ? 'కిలోలు' : 'kg') : lang === 'te' ? 'గ్రా' : 'g') : big ? (lang === 'te' ? 'లీటర్లు' : 'L') : lang === 'te' ? 'మి.లీ' : 'ml';
  return `${n} ${unit}`;
}

const PALETTE = [
  ['#2f8a4a', '#e8b923'],
  ['#2a62b8', '#f2c14e'],
  ['#c0482b', '#2b2b2b'],
  ['#7b4aa0', '#f0c75e'],
  ['#d9a400', '#14532d'],
  ['#7a5230', '#8bc34a'],
] as const;

/**
 * Studio pictures (design/agrimart/products.mjs) for products without a vendor photo. Each shows a specific
 * product, so it is used only when the product's name matches; otherwise the generated pack below is shown, so
 * a farmer never sees one product's pack on another product.
 */
const STOCK_IMAGES: { match: RegExp; image: number }[] = [
  { match: /bpt|5204|samba/i, image: require('../../../assets/mart/products/paddy-seed.png') },
  { match: /\bdap\b|18\s*:\s*46/i, image: require('../../../assets/mart/products/dap-fertilizer.png') },
  { match: /urea/i, image: require('../../../assets/mart/products/urea.png') },
  { match: /drone/i, image: require('../../../assets/mart/products/drone-spraying.png') },
  { match: /imidacloprid/i, image: require('../../../assets/mart/products/insecticide.png') },
  { match: /neem/i, image: require('../../../assets/mart/products/neem-oil.png') },
  { match: /sprayer/i, image: require('../../../assets/mart/products/battery-sprayer.png') },
  { match: /drip|lateral/i, image: require('../../../assets/mart/products/drip-pipe.png') },
  { match: /cotton/i, image: require('../../../assets/mart/products/cotton-seed.png') },
  { match: /vermi/i, image: require('../../../assets/mart/products/vermicompost.png') },
];

export const stockImage = (name: string | null | undefined): number | null =>
  (name && STOCK_IMAGES.find((s) => s.match.test(name))?.image) || null;

/** The generated pack picture used when a product has no photo: shape from the category, colours from the brand. */
export function packLook(category: string, organic: boolean, brand: string | null): PackLook {
  let h = 0;
  for (const ch of brand ?? category) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [color, accent] = organic ? (['#3d8f4f', '#8bc34a'] as const) : PALETTE[h % PALETTE.length];
  const kind =
    category === 'pesticides' || category === 'veterinary'
      ? 'bottle'
      : category === 'tools'
        ? 'sprayer'
        : category === 'irrigation'
          ? 'roll'
          : category === 'seeds'
            ? 'pouch'
            : 'bag';
  return { kind, color, accent };
}

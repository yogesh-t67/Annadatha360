import type { LucideIcon } from 'lucide-react-native';
import { Bug, Droplets, Leaf, Package, Shapes, Sprout, Wheat, Wrench } from 'lucide-react-native';

import type { PackLook } from './PackShot';

/**
 * AgriMart sample data: layout only. When the shop backend is connected, these come from the API
 * (products, pack sizes with stock, the proofs vendors upload). Telugu text is a draft for a native speaker to check.
 */

export type Lang = 'en' | 'te';
export type CategoryId = 'seeds' | 'fertilizers' | 'pesticides' | 'organic' | 'tools' | 'irrigation' | 'feed' | 'all';
export type ProblemId = 'pests' | 'weak' | 'sowing' | 'water';

export interface MartCategory {
  id: CategoryId;
  name: string;
  icon: LucideIcon;
}

export const CATEGORIES: MartCategory[] = [
  { id: 'seeds', name: 'Seeds', icon: Sprout },
  { id: 'fertilizers', name: 'Fertilizers', icon: Package },
  { id: 'pesticides', name: 'Pesticides', icon: Bug },
  { id: 'organic', name: 'Organic', icon: Leaf },
  { id: 'tools', name: 'Tools', icon: Wrench },
  { id: 'irrigation', name: 'Irrigation', icon: Droplets },
  { id: 'feed', name: 'Animal feed', icon: Wheat },
  { id: 'all', name: 'See all', icon: Shapes },
];

/** Shopping by what the farmer sees in the field, not by product type. */
export const PROBLEMS: { id: ProblemId; en: string; te: string; icon: LucideIcon }[] = [
  { id: 'pests', en: 'Pests on my crop', te: 'పంటకు పురుగులు', icon: Bug },
  { id: 'weak', en: 'Yellow leaves, weak growth', te: 'ఆకులు పసుపు, ఎదుగుదల తక్కువ', icon: Leaf },
  { id: 'sowing', en: 'Getting ready to sow', te: 'విత్తడానికి సిద్ధం', icon: Sprout },
  { id: 'water', en: 'Water and spraying', te: 'నీరు, పిచికారీ', icon: Droplets },
];

export const CROPS: { id: string; en: string; te: string }[] = [
  { id: 'Paddy', en: 'Paddy', te: 'వరి' },
  { id: 'Cotton', en: 'Cotton', te: 'పత్తి' },
  { id: 'Chilli', en: 'Chilli', te: 'మిరప' },
];

export interface PackSize {
  label: string;
  price: number;
  mrp: number;
  stock: number;
}

interface Localized {
  name: string;
  details: [string, string][];
  howToUse?: string;
  dose?: string;
}

export interface MartProduct {
  id: number;
  category: Exclude<CategoryId, 'organic' | 'all'>;
  brand: string;
  look: PackLook;
  crop: string;
  solves: ProblemId[];
  organic?: boolean;
  sizes: PackSize[];
  /** Licensed seeds, fertilizers and pesticides carry these; others don't. */
  licenceNumber?: string;
  approvalState?: 'AP' | 'TG';
  en: Localized;
  te: Localized;
}

export const PRODUCTS: MartProduct[] = [
  {
    id: 1, category: 'seeds', brand: 'Sri Lakshmi Seeds', look: { kind: 'bag', color: '#2f8a4a', accent: '#e8b923' },
    crop: 'Paddy', solves: ['sowing'],
    sizes: [
      { label: '5 kg', price: 520, mrp: 620, stock: 120 },
      { label: '25 kg', price: 2299, mrp: 2800, stock: 40 },
      { label: '50 kg', price: 4399, mrp: 5400, stock: 0 },
    ],
    licenceNumber: 'SL/AP/2291', approvalState: 'AP',
    en: {
      name: 'BPT 5204 Paddy Seed',
      details: [['Variety', 'BPT 5204 (Samba Mahsuri)'], ['Crop', 'Paddy'], ['Germination', '85% minimum'], ['Lot number', 'L-24-0917'], ['Season', 'Kharif, Rabi'], ['Maturity', '150 days']],
      howToUse: 'Treat the seed before sowing. About 10 kg per acre for transplanting.',
      dose: 'About 10 kg per acre',
    },
    te: {
      name: 'BPT 5204 వరి విత్తనం',
      details: [['రకం', 'BPT 5204 (సాంబ మసూరి)'], ['పంట', 'వరి'], ['మొలక శాతం', 'కనీసం 85%'], ['లాట్ నంబర్', 'L-24-0917'], ['కాలం', 'ఖరీఫ్, రబీ'], ['పంట కాలం', '150 రోజులు']],
      howToUse: 'విత్తే ముందు విత్తన శుద్ధి చేయండి. నాటు వేయడానికి ఎకరాకు సుమారు 10 కిలోలు.',
      dose: 'ఎకరాకు సుమారు 10 కిలోలు',
    },
  },
  {
    id: 2, category: 'fertilizers', brand: 'Coromandel', look: { kind: 'bag', color: '#2a62b8', accent: '#f2c14e' },
    crop: 'Paddy', solves: ['weak'],
    sizes: [{ label: '50 kg bag', price: 1350, mrp: 1350, stock: 300 }],
    licenceNumber: 'FCO/TG/7741', approvalState: 'AP',
    en: {
      name: 'DAP 18:46:0',
      details: [['Grade', 'NPK 18:46:0'], ['Type', 'Complex fertilizer'], ['Use', 'Basal dose at sowing'], ['Dose', '50 kg per acre (typical)']],
      howToUse: 'Apply as a basal dose at sowing or transplanting, then mix into the soil.',
      dose: 'About 50 kg per acre',
    },
    te: {
      name: 'డీఏపీ 18:46:0',
      details: [['గ్రేడ్', 'NPK 18:46:0'], ['రకం', 'సంక్లిష్ట ఎరువు'], ['వాడకం', 'విత్తేటప్పుడు ఆధార ఎరువుగా'], ['మోతాదు', 'ఎకరాకు 50 కిలోలు (సాధారణంగా)']],
      howToUse: 'విత్తేటప్పుడు లేదా నాటేటప్పుడు ఆధార ఎరువుగా వేసి మట్టిలో కలపండి.',
      dose: 'ఎకరాకు సుమారు 50 కిలోలు',
    },
  },
  {
    id: 3, category: 'pesticides', brand: 'Bayer', look: { kind: 'bottle', color: '#c0482b', accent: '#2b2b2b' },
    crop: 'Cotton', solves: ['pests'],
    sizes: [
      { label: '100 ml', price: 285, mrp: 330, stock: 4 },
      { label: '250 ml', price: 640, mrp: 760, stock: 22 },
    ],
    licenceNumber: 'CIB&RC 1129/2019', approvalState: 'AP',
    en: {
      name: 'Imidacloprid 17.8% SL',
      details: [['Technical name', 'Imidacloprid'], ['Formulation', '17.8% SL'], ['Target pests', 'Sucking pests, aphids, jassids'], ['Dose', '0.5 ml per litre of water'], ['Safety', 'Wear gloves and a mask. Keep away from children']],
      howToUse: 'Mix 0.5 ml in one litre of water and spray in the evening. Follow the label.',
      dose: '0.5 ml per litre of water',
    },
    te: {
      name: 'ఇమిడాక్లోప్రిడ్ 17.8% SL',
      details: [['సాంకేతిక పేరు', 'ఇమిడాక్లోప్రిడ్'], ['ఫార్ములేషన్', '17.8% SL'], ['నివారించే పురుగులు', 'రసం పీల్చే పురుగులు, పేనుబంక, పచ్చదోమ'], ['మోతాదు', 'లీటరు నీటికి 0.5 మి.లీ'], ['జాగ్రత్త', 'చేతి తొడుగులు, ముసుగు ధరించండి. పిల్లలకు దూరంగా ఉంచండి']],
      howToUse: 'లీటరు నీటిలో 0.5 మి.లీ కలిపి సాయంత్రం పిచికారీ చేయండి. లేబుల్ సూచనలు పాటించండి.',
      dose: 'లీటరు నీటికి 0.5 మి.లీ',
    },
  },
  {
    id: 4, category: 'pesticides', brand: 'Green Agro', look: { kind: 'bottle', color: '#3d8f4f', accent: '#8bc34a' },
    crop: 'Chilli', solves: ['pests'], organic: true,
    sizes: [
      { label: '500 ml', price: 240, mrp: 300, stock: 60 },
      { label: '1 L', price: 430, mrp: 540, stock: 35 },
    ],
    en: {
      name: 'Neem Oil 1500 ppm',
      details: [['Product type', 'Neem-based bio-pesticide'], ['Ingredients', 'Azadirachtin 1500 ppm'], ['Target pests', 'Aphids, whitefly, mites'], ['Maker', 'Green Agro Bio'], ['Shelf life', '2 years']],
      howToUse: '3 ml per litre of water. Spray in the evening.',
      dose: '3 ml per litre of water',
    },
    te: {
      name: 'వేప నూనె 1500 పీపీఎమ్',
      details: [['ఉత్పత్తి రకం', 'వేప ఆధారిత జీవ పురుగుమందు'], ['కావలసినవి', 'అజాడిరక్టిన్ 1500 పీపీఎమ్'], ['నివారించే పురుగులు', 'పేనుబంక, తెల్లదోమ, నల్లి'], ['తయారీదారు', 'గ్రీన్ ఆగ్రో బయో'], ['నిల్వ కాలం', '2 సంవత్సరాలు']],
      howToUse: 'లీటరు నీటికి 3 మి.లీ కలిపి సాయంత్రం పిచికారీ చేయండి.',
      dose: 'లీటరు నీటికి 3 మి.లీ',
    },
  },
  {
    id: 5, category: 'tools', brand: 'Neptune', look: { kind: 'sprayer', color: '#d9a400', accent: '#14532d' },
    crop: 'Any', solves: ['water'],
    sizes: [{ label: '16 L', price: 3499, mrp: 4200, stock: 18 }],
    en: {
      name: 'Battery Sprayer 16 L',
      details: [['Capacity', '16 litres'], ['Power', '12V 8Ah battery'], ['Warranty', '1 year']],
      howToUse: 'Charge fully before first use. Rinse the tank after every spray.',
    },
    te: {
      name: 'బ్యాటరీ స్ప్రేయర్ 16 లీ',
      details: [['సామర్థ్యం', '16 లీటర్లు'], ['శక్తి', '12V 8Ah బ్యాటరీ'], ['వారంటీ', '1 సంవత్సరం']],
      howToUse: 'మొదటిసారి వాడే ముందు పూర్తిగా ఛార్జ్ చేయండి. ప్రతి పిచికారీ తర్వాత ట్యాంక్ కడగండి.',
    },
  },
  {
    id: 6, category: 'irrigation', brand: 'Jain', look: { kind: 'roll', color: '#2f3a40', accent: '#1d7fd6' },
    crop: 'Any', solves: ['water'],
    sizes: [{ label: '100 m roll', price: 1450, mrp: 1700, stock: 25 }],
    en: {
      name: 'Drip Lateral Pipe 16 mm',
      details: [['Diameter', '16 mm'], ['Dripper spacing', '40 cm'], ['Length', '100 m']],
    },
    te: {
      name: 'డ్రిప్ లేటరల్ పైపు 16 మి.మీ',
      details: [['వ్యాసం', '16 మి.మీ'], ['డ్రిప్పర్ల దూరం', '40 సెం.మీ'], ['పొడవు', '100 మీటర్లు']],
    },
  },
  {
    id: 7, category: 'seeds', brand: 'Mahyco', look: { kind: 'pouch', color: '#7b4aa0', accent: '#f0c75e' },
    crop: 'Cotton', solves: ['sowing'],
    sizes: [{ label: '475 g', price: 864, mrp: 864, stock: 90 }],
    licenceNumber: 'SL/TG/1180', approvalState: 'TG',
    en: {
      name: 'Hybrid Cotton Seed',
      details: [['Variety', 'Bt hybrid'], ['Crop', 'Cotton'], ['Season', 'Kharif'], ['Spacing', '90 x 60 cm']],
      dose: 'One packet per acre',
    },
    te: {
      name: 'హైబ్రిడ్ పత్తి విత్తనం',
      details: [['రకం', 'బీటీ హైబ్రిడ్'], ['పంట', 'పత్తి'], ['కాలం', 'ఖరీఫ్'], ['మొక్కల దూరం', '90 x 60 సెం.మీ']],
      dose: 'ఎకరాకు ఒక ప్యాకెట్',
    },
  },
  {
    id: 8, category: 'fertilizers', brand: 'Green Agro', look: { kind: 'bag', color: '#7a5230', accent: '#8bc34a' },
    crop: 'Any', solves: ['weak'], organic: true,
    sizes: [{ label: '5 kg', price: 120, mrp: 150, stock: 80 }],
    en: {
      name: 'Vermicompost',
      details: [['Product type', 'Vermicompost'], ['Composition', 'N 1.5% P 1% K 1%'], ['Shelf life', '1 year']],
      howToUse: '2 kg per plant bed, mixed into the topsoil.',
      dose: '2 kg per plant bed',
    },
    te: {
      name: 'వర్మీ కంపోస్ట్',
      details: [['ఉత్పత్తి రకం', 'వర్మీ కంపోస్ట్'], ['కూర్పు', 'N 1.5% P 1% K 1%'], ['నిల్వ కాలం', '1 సంవత్సరం']],
      howToUse: 'మడికి 2 కిలోలు చొప్పున పై మట్టిలో కలపండి.',
      dose: 'మడికి 2 కిలోలు',
    },
  },
];

export const langOf = (language: string): Lang => (language === 'te' ? 'te' : 'en');
export const productById = (id: number) => PRODUCTS.find((p) => p.id === id)!;
export const text = (p: MartProduct, lang: Lang) => p[lang];
export const discountPercent = (s: PackSize) => (s.mrp > s.price ? Math.round(((s.mrp - s.price) * 100) / s.mrp) : 0);
export const saving = (s: PackSize) => Math.max(0, s.mrp - s.price);
export const cheapestInStock = (p: MartProduct) =>
  [...p.sizes].filter((s) => s.stock > 0).sort((a, b) => a.price - b.price)[0] ?? p.sizes[0];
export const firstInStockIndex = (p: MartProduct) => Math.max(0, p.sizes.findIndex((s) => s.stock > 0));
export const rupees = (n: number) => '₹' + n.toLocaleString('en-IN');

/** Pack sizes in Telugu units (kg, ml, L…), since farmers read the pack size on the shelf in their own language. */
export function packLabel(label: string, lang: Lang): string {
  if (lang === 'en') return label;
  return label
    .replace(/(\d)\s*kg bag/, '$1 కిలోల బస్తా')
    .replace(/(\d)\s*kg/, '$1 కిలోలు')
    .replace(/(\d)\s*ml/, '$1 మి.లీ')
    .replace(/(\d)\s*L$/, '$1 లీటర్లు')
    .replace(/(\d)\s*g$/, '$1 గ్రా')
    .replace(/(\d)\s*m roll/, '$1 మీ రోల్');
}

export const cropName = (crop: string, lang: Lang) => {
  const c = CROPS.find((x) => x.id === crop);
  if (c) return c[lang];
  return crop === 'Any' ? (lang === 'te' ? 'ఏ పంటకైనా' : 'Any crop') : crop;
};

export type MartFilter = 'all' | 'Paddy' | 'Cotton' | 'Chilli' | 'under500' | 'inStock';

export function productsFor(category: CategoryId | undefined, problem: ProblemId | undefined, filter: MartFilter): MartProduct[] {
  let items = PRODUCTS;
  if (problem) items = items.filter((p) => p.solves.includes(problem));
  else if (category && category !== 'all') items = items.filter((p) => (category === 'organic' ? p.organic : p.category === category));
  if (filter === 'Paddy' || filter === 'Cotton' || filter === 'Chilli') items = items.filter((p) => p.crop === filter || p.crop === 'Any');
  if (filter === 'under500') items = items.filter((p) => cheapestInStock(p).price < 500);
  if (filter === 'inStock') items = items.filter((p) => p.sizes.some((s) => s.stock > 0));
  return items;
}

export interface SampleOrder {
  id: string;
  placed: string;
  /** Status line key under mart.status.* */
  status: 'placed' | 'shipped' | 'delivered';
  step: 0 | 1 | 2 | 3;
  active: boolean;
  lines: { productId: number; size: number; qty: number }[];
  total: number;
}

export const SAMPLE_ORDERS: SampleOrder[] = [
  { id: 'AG-24-10482', placed: '6 Dec', status: 'placed', step: 0, active: true, lines: [{ productId: 2, size: 0, qty: 1 }, { productId: 3, size: 0, qty: 1 }], total: 1635 },
  { id: 'AG-24-10377', placed: '3 Dec', status: 'shipped', step: 2, active: true, lines: [{ productId: 4, size: 1, qty: 2 }], total: 860 },
  { id: 'AG-24-09980', placed: '18 Nov', status: 'delivered', step: 3, active: false, lines: [{ productId: 1, size: 1, qty: 1 }], total: 2299 },
];
